import { createHash } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';

/**
 * Logical snapshot of the `public` schema over an ordinary database connection: no pg_dump, so it works the same on a
 * Windows computer, in the container and against a hosted database of any PostgreSQL version.
 *
 * Rows travel as PostgreSQL's own text form of the whole row and are read back by the same type functions, so every
 * column type keeps its exact value. The structure (tables, defaults, constraints, indexes, functions, triggers, views,
 * sequences, enum types) is taken from the catalog with PostgreSQL's own definition functions. Anything this file does
 * not know how to save stops the snapshot with a clear reason instead of being left out silently.
 */

export interface SnapshotSchema {
  extensions: Array<{ name: string; schema: string }>;
  enums: Array<{ name: string; labels: string[] }>;
  sequences: Array<{ name: string; definition: string; ownedBy: string | null }>;
  tables: Array<{
    name: string;
    options: string;
    comment: string | null;
    columns: Array<{ name: string; type: string; notNull: boolean; default: string | null; collation: string | null; comment: string | null }>;
  }>;
  functions: Array<{ signature: string; definition: string }>;
  constraints: Array<{ table: string; name: string; type: string; definition: string }>;
  indexes: Array<{ name: string; definition: string }>;
  statistics: Array<{ name: string; definition: string }>;
  views: Array<{ name: string; definition: string }>;
  triggers: Array<{ table: string; name: string; definition: string; enabled: string }>;
}

export interface SequenceValue {
  name: string;
  lastValue: string;
  isCalled: boolean;
}

export interface TableTotal {
  rows: number;
  /** Order-independent digest of every row of the table. */
  digest: string;
}

export interface SnapshotManifest {
  tables: Record<string, TableTotal>;
  sequences: SequenceValue[];
  tableCount: number;
  rowCount: number;
}

type SnapshotLine =
  | { k: 'schema'; schema: SnapshotSchema; server: string }
  | { k: 'rows'; t: string; r: string[] }
  | { k: 'end'; manifest: SnapshotManifest };

/** Something in the database or the archive makes a complete copy impossible. The message is safe to show. */
export class SnapshotError extends Error {}

type Tx = Prisma.TransactionClient;

/** Extensions that only collect statistics: a recovery server without them still holds every record. */
const OPTIONAL_EXTENSIONS = new Set(['pg_stat_statements']);
const LONG_TRANSACTION = { maxWait: 30_000, timeout: 3 * 60 * 60 * 1000 };
const TARGET_BATCH_BYTES = 4 * 1024 * 1024;
const MAX_BATCH_ROWS = 2000;

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;
const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** One connection of its own, so a long copy never takes connections away from the application. */
export function openSnapshotClient(url: string): PrismaClient {
  const parsed = new URL(url);
  parsed.searchParams.set('connection_limit', '1');
  if (parsed.hostname.includes('-pooler.')) parsed.searchParams.set('pgbouncer', 'true');
  return new PrismaClient({ datasources: { db: { url: parsed.toString() } }, log: [] });
}

/** Text forms must not depend on the settings of either server. The empty search_path makes every name qualified. */
async function fixSession(tx: Tx): Promise<void> {
  for (const setting of [
    `search_path = ''`,
    `datestyle = 'ISO, YMD'`,
    `intervalstyle = 'postgres'`,
    `timezone = 'UTC'`,
    `extra_float_digits = 3`,
    `bytea_output = 'hex'`,
    `statement_timeout = 0`,
    `idle_in_transaction_session_timeout = 0`,
  ]) {
    await tx.$executeRawUnsafe(`SET LOCAL ${setting}`);
  }
}

const NOT_FROM_EXTENSION = (oid: string, catalog: string) =>
  `NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend x WHERE x.objid = ${oid} AND x.classid = 'pg_catalog.${catalog}'::pg_catalog.regclass AND x.deptype = 'e')`;
const PUBLIC = `'public'::pg_catalog.regnamespace`;

async function assertFullySupported(tx: Tx): Promise<void> {
  const found = await tx.$queryRawUnsafe<Array<{ what: string; name: string }>>(`
    SELECT CASE c.relkind WHEN 'p' THEN 'partitioned table' WHEN 'f' THEN 'foreign table' WHEN 'm' THEN 'materialized view' ELSE 'composite type' END AS what, c.relname::text AS name
      FROM pg_catalog.pg_class c WHERE c.relnamespace = ${PUBLIC} AND c.relkind IN ('p','f','m','c') AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')}
    UNION ALL SELECT 'inherited table', c.relname::text FROM pg_catalog.pg_inherits i JOIN pg_catalog.pg_class c ON c.oid = i.inhrelid WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r'
    UNION ALL SELECT 'generated or identity column', c.relname::text || '.' || a.attname::text FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
      WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r' AND NOT a.attisdropped AND (a.attgenerated <> '' OR a.attidentity <> '')
    UNION ALL SELECT 'domain or range type', t.typname::text FROM pg_catalog.pg_type t WHERE t.typnamespace = ${PUBLIC} AND t.typtype IN ('d','r') AND ${NOT_FROM_EXTENSION('t.oid', 'pg_type')}
    UNION ALL SELECT 'aggregate function', p.proname::text FROM pg_catalog.pg_proc p WHERE p.pronamespace = ${PUBLIC} AND p.prokind NOT IN ('f','p') AND ${NOT_FROM_EXTENSION('p.oid', 'pg_proc')}
    UNION ALL SELECT 'row security policy', p.polname::text FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid WHERE c.relnamespace = ${PUBLIC}
    UNION ALL SELECT 'rewrite rule', r.rulename::text FROM pg_catalog.pg_rewrite r JOIN pg_catalog.pg_class c ON c.oid = r.ev_class WHERE c.relnamespace = ${PUBLIC} AND r.rulename <> '_RETURN'
    LIMIT 5`);
  if (found.length > 0) {
    throw new SnapshotError(
      `The database contains something this snapshot cannot save completely: ${found.map((f) => `${f.what} "${f.name}"`).join(', ')}. No snapshot was made.`,
    );
  }
}

export async function readSchema(tx: Tx): Promise<SnapshotSchema> {
  const rows = <T>(sql: string) => tx.$queryRawUnsafe<T[]>(sql);

  const extensions = await rows<{ name: string; schema: string }>(`
    SELECT e.extname::text AS name, n.nspname::text AS schema FROM pg_catalog.pg_extension e
      JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace WHERE e.extname <> 'plpgsql' ORDER BY 1`);
  const enums = await rows<{ name: string; labels: string[] }>(`
    SELECT t.typname::text AS name, pg_catalog.array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels
      FROM pg_catalog.pg_type t JOIN pg_catalog.pg_enum e ON e.enumtypid = t.oid
     WHERE t.typnamespace = ${PUBLIC} AND ${NOT_FROM_EXTENSION('t.oid', 'pg_type')} GROUP BY t.typname ORDER BY 1`);
  const sequences = await rows<SnapshotSchema['sequences'][number]>(`
    SELECT c.relname::text AS name,
           pg_catalog.format('AS %s INCREMENT BY %s MINVALUE %s MAXVALUE %s START WITH %s CACHE %s %s', pg_catalog.format_type(s.seqtypid, NULL),
             s.seqincrement, s.seqmin, s.seqmax, s.seqstart, s.seqcache, CASE WHEN s.seqcycle THEN 'CYCLE' ELSE 'NO CYCLE' END) AS definition,
           (SELECT pg_catalog.format('%I.%I', o.relname, a.attname) FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_class o ON o.oid = d.refobjid
              JOIN pg_catalog.pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
             WHERE d.objid = c.oid AND d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass AND d.deptype = 'a' LIMIT 1) AS "ownedBy"
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_sequence s ON s.seqrelid = c.oid
     WHERE c.relnamespace = ${PUBLIC} AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')} ORDER BY 1`);
  const tables = await rows<Omit<SnapshotSchema['tables'][number], 'columns'>>(`
    SELECT c.relname::text AS name, coalesce(pg_catalog.array_to_string(c.reloptions, ', '), '') AS options,
           pg_catalog.obj_description(c.oid, 'pg_class') AS comment
      FROM pg_catalog.pg_class c WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r' AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')}
     ORDER BY 1`);
  const columns = await rows<{ table: string } & SnapshotSchema['tables'][number]['columns'][number]>(`
    SELECT c.relname::text AS "table", a.attname::text AS name, pg_catalog.format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS "notNull",
           pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS "default",
           CASE WHEN a.attcollation <> t.typcollation THEN (SELECT pg_catalog.format('%I.%I', n.nspname, k.collname) FROM pg_catalog.pg_collation k JOIN pg_catalog.pg_namespace n ON n.oid = k.collnamespace WHERE k.oid = a.attcollation) END AS collation,
           pg_catalog.col_description(c.oid, a.attnum) AS comment
      FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
      LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')}
     ORDER BY 1, a.attnum`);
  const functions = await rows<{ signature: string; definition: string }>(`
    SELECT p.oid::pg_catalog.regprocedure::text AS signature, pg_catalog.pg_get_functiondef(p.oid) AS definition
      FROM pg_catalog.pg_proc p WHERE p.pronamespace = ${PUBLIC} AND p.prokind IN ('f','p') AND ${NOT_FROM_EXTENSION('p.oid', 'pg_proc')} ORDER BY 1`);
  // PostgreSQL 18 also lists NOT NULL as constraints ('n'); the columns above already carry it.
  const constraints = await rows<SnapshotSchema['constraints'][number]>(`
    SELECT c.relname::text AS "table", k.conname::text AS name, k.contype::text AS type, pg_catalog.pg_get_constraintdef(k.oid) AS definition
      FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
     WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r' AND k.contype IN ('p','u','x','c','f') AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')} ORDER BY 1, 2`);
  const indexes = await rows<{ name: string; definition: string }>(`
    SELECT ic.relname::text AS name, pg_catalog.pg_get_indexdef(i.indexrelid) AS definition
      FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
     WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'r' AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')}
       AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k WHERE k.conindid = i.indexrelid AND k.contype IN ('p','u','x')) ORDER BY 1`);
  const statistics = await rows<{ name: string; definition: string }>(`
    SELECT s.stxname::text AS name, pg_catalog.pg_get_statisticsobjdef(s.oid) AS definition FROM pg_catalog.pg_statistic_ext s WHERE s.stxnamespace = ${PUBLIC} ORDER BY 1`);
  // Creation order: a view can only use views made before it.
  const views = await rows<{ name: string; definition: string }>(`
    SELECT c.relname::text AS name, pg_catalog.pg_get_viewdef(c.oid) AS definition
      FROM pg_catalog.pg_class c WHERE c.relnamespace = ${PUBLIC} AND c.relkind = 'v' AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')} ORDER BY c.oid`);
  const triggers = await rows<SnapshotSchema['triggers'][number]>(`
    SELECT c.relname::text AS "table", t.tgname::text AS name, pg_catalog.pg_get_triggerdef(t.oid) AS definition, t.tgenabled::text AS enabled
      FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
     WHERE c.relnamespace = ${PUBLIC} AND NOT t.tgisinternal ORDER BY 1, 2`);

  const columnsOf = new Map<string, SnapshotSchema['tables'][number]['columns']>();
  for (const { table, ...column } of columns) {
    const list = columnsOf.get(table);
    if (list) list.push(column);
    else columnsOf.set(table, [column]);
  }
  return {
    extensions,
    enums,
    sequences,
    tables: tables.map((t) => ({ ...t, columns: columnsOf.get(t.name) ?? [] })),
    functions,
    constraints,
    indexes,
    statistics,
    views,
    triggers,
  };
}

async function readSequenceValues(tx: Tx, schema: SnapshotSchema): Promise<SequenceValue[]> {
  const values: SequenceValue[] = [];
  for (const { name } of schema.sequences) {
    const [row] = await tx.$queryRawUnsafe<Array<{ last: string; called: boolean }>>(
      `SELECT last_value::text AS last, is_called AS called FROM public.${ident(name)}`,
    );
    values.push({ name, lastValue: row!.last, isCalled: row!.called });
  }
  return values;
}

/** Adds up 128 bits of each row's SHA-256, so two tables match whatever order their rows are read in. */
class RowDigest {
  rows = 0;
  private high = 0n;
  private low = 0n;

  add(row: string): void {
    const hash = createHash('sha256').update(row).digest();
    this.high = BigInt.asUintN(64, this.high + hash.readBigUInt64BE(0));
    this.low = BigInt.asUintN(64, this.low + hash.readBigUInt64BE(8));
    this.rows += 1;
  }

  total(): TableTotal {
    return { rows: this.rows, digest: this.high.toString(16).padStart(16, '0') + this.low.toString(16).padStart(16, '0') };
  }
}

/** Every row of a table in its text form, in batches, through a server-side cursor. */
async function* readRows(tx: Tx, table: string): AsyncGenerator<string[]> {
  const [size] = await tx.$queryRawUnsafe<Array<{ bytes: number }>>(
    `SELECT (pg_catalog.pg_table_size(c.oid) / greatest(c.reltuples, 1))::float8 AS bytes FROM pg_catalog.pg_class c WHERE c.relnamespace = ${PUBLIC} AND c.relname = ${literal(table)}`,
  );
  const batch = Math.max(1, Math.min(MAX_BATCH_ROWS, Math.floor(TARGET_BATCH_BYTES / Math.max(size?.bytes ?? 1, 1))));
  await tx.$executeRawUnsafe(
    `DECLARE mafed_snapshot_rows NO SCROLL CURSOR FOR SELECT mafed_snapshot_row::text AS r FROM public.${ident(table)} AS mafed_snapshot_row`,
  );
  for (;;) {
    const rows = await tx.$queryRawUnsafe<Array<{ r: string }>>(`FETCH ${batch} FROM mafed_snapshot_rows`);
    if (rows.length > 0) yield rows.map((row) => row.r);
    if (rows.length < batch) break;
  }
  await tx.$executeRawUnsafe('CLOSE mafed_snapshot_rows');
}

export interface SnapshotSource {
  /** Id of a backup_record row that must be visible: proves this connection reaches the application's own database. */
  mustContainBackupId?: string;
  onProgress?: (tablesDone: number, tablesTotal: number) => void;
}

export interface SnapshotResult {
  manifest: SnapshotManifest;
  /** Schemas with tables of their own that are not part of the snapshot. */
  otherSchemas: string[];
}

/**
 * Reads the whole database in one read-only transaction, so every table is saved as it was at the same moment while
 * people keep working. `consume` receives the lines and must read them to the end.
 */
export async function takeSnapshot<T>(
  client: PrismaClient,
  source: SnapshotSource,
  consume: (lines: AsyncIterable<string>) => Promise<T>,
): Promise<SnapshotResult & { written: T }> {
  return client.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      await fixSession(tx);
      if (source.mustContainBackupId) {
        const seen = await tx.$queryRawUnsafe<unknown[]>(
          `SELECT 1 AS ok FROM public.backup_record WHERE id = ${literal(source.mustContainBackupId)}::uuid`,
        );
        if (seen.length === 0) {
          throw new SnapshotError('The database address set for snapshots is not the database the application uses. No snapshot was made.');
        }
      }
      await assertFullySupported(tx);
      const schema = await readSchema(tx);
      const [server] = await tx.$queryRawUnsafe<Array<{ v: string }>>(`SELECT pg_catalog.current_setting('server_version') AS v`);
      const other = await tx.$queryRawUnsafe<Array<{ name: string }>>(`
        SELECT DISTINCT n.nspname::text AS name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('public','information_schema') AND n.nspname NOT LIKE 'pg\\_%' ORDER BY 1`);

      let manifest: SnapshotManifest | null = null;
      async function* lines(): AsyncGenerator<string> {
        const line = (value: SnapshotLine) => `${JSON.stringify(value)}\n`;
        yield line({ k: 'schema', schema, server: server?.v ?? '' });
        const totals: Record<string, TableTotal> = {};
        let done = 0;
        for (const { name } of schema.tables) {
          const digest = new RowDigest();
          for await (const rows of readRows(tx, name)) {
            for (const row of rows) digest.add(row);
            yield line({ k: 'rows', t: name, r: rows });
          }
          totals[name] = digest.total();
          source.onProgress?.(++done, schema.tables.length);
        }
        manifest = {
          tables: totals,
          sequences: await readSequenceValues(tx, schema),
          tableCount: schema.tables.length,
          rowCount: Object.values(totals).reduce((sum, t) => sum + t.rows, 0),
        };
        yield line({ k: 'end', manifest });
      }

      const written = await consume(lines());
      if (!manifest) throw new SnapshotError('The snapshot was not written to the end.');
      return { manifest, otherSchemas: other.map((s) => s.name), written };
    },
    { ...LONG_TRANSACTION, isolationLevel: 'RepeatableRead' },
  );
}

/** Reads an archive to its end and checks that the rows in it are the rows its own summary lists. */
export async function checkSnapshotLines(lines: AsyncIterable<string>): Promise<SnapshotManifest> {
  const digests = new Map<string, RowDigest>();
  let manifest: SnapshotManifest | null = null;
  for await (const text of lines) {
    const line = JSON.parse(text) as SnapshotLine;
    if (line.k === 'schema') for (const t of line.schema.tables) digests.set(t.name, new RowDigest());
    else if (line.k === 'rows') for (const row of line.r) digests.get(line.t)!.add(row);
    else manifest = line.manifest;
  }
  if (!manifest) throw new SnapshotError('The snapshot is incomplete.');
  const difference = firstDifference(manifest.tables, digests);
  if (difference || digests.size !== manifest.tableCount) {
    throw new SnapshotError(`The snapshot does not match its own summary${difference ? ` (${difference})` : ''}.`);
  }
  return manifest;
}

function firstDifference(expected: Record<string, TableTotal>, actual: Map<string, RowDigest>): string | null {
  for (const [name, want] of Object.entries(expected)) {
    const got = actual.get(name)?.total();
    if (!got || got.rows !== want.rows) return `${name}: ${got?.rows ?? 0} rows instead of ${want.rows}`;
    if (got.digest !== want.digest) return `${name}: the content of the rows differs`;
  }
  return null;
}

/** Marks a database that may be wiped for rehearsals. It lives outside `public`, so snapshots never contain it. */
const MARKER_SCHEMA = 'mafed_restore_rehearsal';

async function hasRehearsalMarker(tx: Tx): Promise<boolean> {
  const [row] = await tx.$queryRawUnsafe<Array<{ present: boolean }>>(
    `SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = ${literal(MARKER_SCHEMA)}) AS present`,
  );
  return row?.present === true;
}

async function isEmpty(tx: Tx): Promise<boolean> {
  const [row] = await tx.$queryRawUnsafe<Array<{ n: number }>>(`
    SELECT count(*)::int AS n FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r','p','m','S') AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%' AND ${NOT_FROM_EXTENSION('c.oid', 'pg_class')}`);
  return row?.n === 0;
}

export async function isRehearsalDatabase(client: PrismaClient): Promise<boolean> {
  return client.$transaction((tx) => hasRehearsalMarker(tx));
}

export interface RestoreResult {
  manifest: SnapshotManifest;
  notes: string[];
}

/**
 * Restores an archive and compares the result with it: structure, sequences, and every row of every table. All of it is
 * one transaction, so a damaged file or any difference leaves the target exactly as it was.
 *
 * The target must be empty. With `rehearsal` it may also be a database an earlier rehearsal has marked, which is
 * cleared first. A database holding anything else is refused, whatever address was configured: this function cannot
 * overwrite the live database.
 */
export async function restoreSnapshot(
  target: PrismaClient,
  lines: AsyncIterable<string>,
  options: { rehearsal: boolean },
): Promise<RestoreResult> {
  return target.$transaction(async (tx) => {
    await fixSession(tx);
    await tx.$executeRawUnsafe('SET LOCAL check_function_bodies = off');
    const marked = await hasRehearsalMarker(tx);
    if (!(options.rehearsal && marked) && !(await isEmpty(tx))) {
      throw new SnapshotError('The recovery database is not empty. Nothing was changed. Use a new, empty database.');
    }
    if (options.rehearsal && !marked) await tx.$executeRawUnsafe(`CREATE SCHEMA ${MARKER_SCHEMA}`);
    await clearPublic(tx);

    let schema: SnapshotSchema | null = null;
    let manifest: SnapshotManifest | null = null;
    const notes: string[] = [];
    for await (const text of lines) {
      const line = JSON.parse(text) as SnapshotLine;
      if (line.k === 'schema') {
        schema = line.schema;
        notes.push(...(await createTables(tx, schema)));
      } else if (line.k === 'rows') {
        const table = `public.${ident(line.t)}`;
        // OFFSET 0 keeps the row value from being parsed again for every column.
        await tx.$executeRawUnsafe(
          `INSERT INTO ${table} SELECT (parsed.value).* FROM (SELECT line::${table} AS value FROM pg_catalog.unnest($1::pg_catalog.text[]) AS line OFFSET 0) AS parsed`,
          line.r,
        );
      } else manifest = line.manifest;
    }
    // Reaching this point means the archive's authentication tag was accepted.
    if (!schema || !manifest) throw new SnapshotError('The snapshot is incomplete.');
    await createRest(tx, schema, manifest);

    const restored = await readSchema(tx);
    const kind = differentPart(schema, restored);
    if (kind) throw new SnapshotError(`The restored database differs from the snapshot (${kind}).`);
    if (JSON.stringify(await readSequenceValues(tx, restored)) !== JSON.stringify(manifest.sequences)) {
      throw new SnapshotError('The restored database differs from the snapshot (number sequences).');
    }
    const digests = new Map<string, RowDigest>();
    for (const { name } of restored.tables) {
      const digest = new RowDigest();
      for await (const rows of readRows(tx, name)) for (const row of rows) digest.add(row);
      digests.set(name, digest);
    }
    const difference = firstDifference(manifest.tables, digests);
    if (difference) throw new SnapshotError(`The restored database differs from the snapshot (${difference}).`);
    return { manifest, notes };
  }, LONG_TRANSACTION);
}

/** Removes the restored copy after a rehearsal: school records must not stay behind in a second database. */
export async function clearRehearsalDatabase(target: PrismaClient): Promise<void> {
  await target.$transaction(async (tx) => {
    if (!(await hasRehearsalMarker(tx))) throw new SnapshotError('This database was not prepared for rehearsals. Nothing was changed.');
    await clearPublic(tx);
  }, LONG_TRANSACTION);
}

async function clearPublic(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await tx.$executeRawUnsafe('CREATE SCHEMA public');
}

async function createTables(tx: Tx, schema: SnapshotSchema): Promise<string[]> {
  const run = (sql: string) => tx.$executeRawUnsafe(sql);
  const notes: string[] = [];
  for (const ext of schema.extensions) {
    await run('SAVEPOINT mafed_extension');
    try {
      if (ext.schema !== 'public') await run(`CREATE SCHEMA IF NOT EXISTS ${ident(ext.schema)}`);
      await run(`CREATE EXTENSION IF NOT EXISTS ${ident(ext.name)} WITH SCHEMA ${ident(ext.schema)}`);
      await run('RELEASE SAVEPOINT mafed_extension');
    } catch {
      await run('ROLLBACK TO SAVEPOINT mafed_extension');
      if (!OPTIONAL_EXTENSIONS.has(ext.name)) {
        throw new SnapshotError(`The recovery database server does not offer the PostgreSQL extension "${ext.name}", which the snapshot needs.`);
      }
      notes.push(`The optional extension "${ext.name}" is not available on the recovery server.`);
    }
  }
  for (const e of schema.enums) await run(`CREATE TYPE public.${ident(e.name)} AS ENUM (${e.labels.map(literal).join(', ')})`);
  for (const s of schema.sequences) await run(`CREATE SEQUENCE public.${ident(s.name)} ${s.definition}`);
  for (const t of schema.tables) {
    const columns = t.columns.map(
      (c) => `${ident(c.name)} ${c.type}${c.collation ? ` COLLATE ${c.collation}` : ''}${c.notNull ? ' NOT NULL' : ''}`,
    );
    await run(`CREATE TABLE public.${ident(t.name)} (${columns.join(', ')})${t.options ? ` WITH (${t.options})` : ''}`);
  }
  return notes;
}

/** Everything that is faster, or only possible, once the rows are in place. Triggers come last, so none of them fires. */
async function createRest(tx: Tx, schema: SnapshotSchema, manifest: SnapshotManifest): Promise<void> {
  const run = (sql: string) => tx.$executeRawUnsafe(sql);
  for (const f of schema.functions) await run(f.definition);
  for (const t of schema.tables) {
    const table = `public.${ident(t.name)}`;
    if (t.comment) await run(`COMMENT ON TABLE ${table} IS ${literal(t.comment)}`);
    for (const c of t.columns) {
      if (c.default !== null) await run(`ALTER TABLE ${table} ALTER COLUMN ${ident(c.name)} SET DEFAULT ${c.default}`);
      if (c.comment) await run(`COMMENT ON COLUMN ${table}.${ident(c.name)} IS ${literal(c.comment)}`);
    }
  }
  const addConstraints = async (types: string) => {
    for (const k of schema.constraints) {
      if (types.includes(k.type)) await run(`ALTER TABLE public.${ident(k.table)} ADD CONSTRAINT ${ident(k.name)} ${k.definition}`);
    }
  };
  await addConstraints('pux');
  for (const i of schema.indexes) await run(i.definition);
  await addConstraints('c');
  await addConstraints('f'); // a foreign key may rely on a unique index made above
  for (const s of schema.statistics) await run(s.definition);
  for (const s of schema.sequences) if (s.ownedBy) await run(`ALTER SEQUENCE public.${ident(s.name)} OWNED BY public.${s.ownedBy}`);
  for (const v of manifest.sequences) {
    await tx.$queryRawUnsafe(`SELECT pg_catalog.setval(${literal(`public.${ident(v.name)}`)}, ${BigInt(v.lastValue)}, ${v.isCalled === true})::text`);
  }
  for (const v of schema.views) await run(`CREATE VIEW public.${ident(v.name)} AS ${v.definition}`);
  for (const t of schema.triggers) {
    await run(t.definition);
    const state = { D: 'DISABLE TRIGGER', A: 'ENABLE ALWAYS TRIGGER', R: 'ENABLE REPLICA TRIGGER' }[t.enabled];
    if (state) await run(`ALTER TABLE public.${ident(t.table)} ${state} ${ident(t.name)}`);
  }
}

/**
 * PostgreSQL rewrites an expression when it is stored again: ('a'::varchar)::text and 'a'::text mean the same but print
 * differently. Definitions are therefore compared without casts, brackets and spaces; quoted values stay as they are.
 */
function comparable(definition: string): string {
  return definition
    .split(/('(?:[^']|'')*')/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/::(?:character varying|double precision|(?:timestamp|time) with(?:out)? time zone|[\w."]+)(?:\(\d+(?:,\d+)?\))?(?:\[\])*/g, '')
            .replace(/[\s()]/g, ''),
    )
    .join('');
}

function differentPart(expected: SnapshotSchema, actual: SnapshotSchema): string | null {
  const required = (s: SnapshotSchema): SnapshotSchema => ({
    ...s,
    extensions: s.extensions.filter((e) => !OPTIONAL_EXTENSIONS.has(e.name)),
    constraints: s.constraints.map((c) => ({ ...c, definition: comparable(c.definition) })),
    indexes: s.indexes.map((i) => ({ ...i, definition: comparable(i.definition) })),
    views: s.views.map((v) => ({ ...v, definition: comparable(v.definition) })),
  });
  const want = required(expected);
  const got = required(actual);
  for (const part of Object.keys(want) as Array<keyof SnapshotSchema>) {
    // Views are listed in creation order, which is the order they were restored in.
    if (JSON.stringify(want[part]) !== JSON.stringify(got[part])) return part;
  }
  return null;
}
