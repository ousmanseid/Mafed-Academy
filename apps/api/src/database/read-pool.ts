import pg from 'pg';

/**
 * The database is far away (about 200 ms per question) and the line to it loses packets, so one lost packet can hold
 * an answer back for seconds. Two measures, for reads outside transactions only:
 *
 *  1. Unchanged data is not fetched again. An answer is reused only while none of the tables it was read from has
 *     changed. Every write of this process goes through these connections and is noticed when it is sent and again
 *     when it is committed. Writes made elsewhere (SQL console, migrations) are noticed by comparing PostgreSQL's own
 *     change counters: an answer is reused only if that comparison is recent (see VALID_MS).
 *  2. A read that takes clearly longer than usual is asked a second time on another connection; the first answer wins.
 *
 * Sessions, one-time codes and everything the worker writes are always read from the database.
 *
 * With the database on this computer (`local`) a read takes a few milliseconds, so waiting would cost more than it
 * saves: a slow read there is a busy one, and asking it again would only add to the load; and after a quiet period
 * the data is read straight away while the comparison runs beside it.
 *
 * Exact for ONE running API process, which is how this system is started. With several API processes set
 * DATABASE_READ_CACHE=off, because a process would see the writes of another only after some seconds.
 */

/** Always read live: access checks, one-time secrets, and the tables the worker process writes all the time. */
const NEVER_REUSED = new Set([
  'session', 'activation_token',
  'outbox_event', 'notification', 'notification_delivery', 'sms_message',
  'appointment',
  'offer', 'seat_reservation', 'seat_capacity', 'audit_log',
]);
/** Settings rows that change by themselves every few seconds; they are read live and do not count as a change. */
const VOLATILE_SETTINGS = ['email.worker.heartbeat', 'email.imap_sync.state'];
/** Triggers that write a second table. */
const ALSO_WRITES: Record<string, string[]> = {
  annual_academic_decision: ['academic_result_register'],
  student_enrollment: ['academic_result_register'],
  examination: ['academic_result_register'],
};

/**
 * Every sign-in writes these columns of user_account. They are followed as a table of their own: otherwise each
 * sign-in would make every list that shows a person's account look changed.
 */
const SIGN_INS = 'user_account:sign_ins';
const SIGN_IN_COLUMNS = ['last_login_at', 'failed_login_count', 'locked_until', 'updated_at'];

const ACCOUNT_COUNTER = 'user_account:counter';
/** Compared by content instead of by counter, because rows in them change by themselves all the time. */
const COMPARED_BY_CONTENT = ['system_config', 'user_account'];

const CHECK_EVERY_MS = 8_000;
const VALID_MS = 20_000;
const WAIT_FOR_CHECK_MS = 1_500;
const MAX_AGE_MS = 30 * 60_000;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_ENTRY_BYTES = 4 * 1024 * 1024;

const FIRST_REPEAT_MIN_MS = 150;
const FIRST_REPEAT_MAX_MS = 900;
const MAX_REPEATS_AT_ONCE = 6;
/** Opening a connection normally takes about a second to a distant database; after this another one is opened beside it. */
const OPEN_AGAIN_AFTER_MS = 1_500;
const MAX_OPEN_TRIES = 3;

const WRITES = /\b(insert\s+into|update|delete\s+from|merge\s+into|truncate|alter|create|drop|copy|call|do|grant|revoke|refresh)\b/i;
const HAS_EFFECTS =
  /\b(insert|update|delete|merge|truncate|alter|create|drop|copy|call|do|grant|revoke|refresh|lock|listen|notify|nextval|setval|set_config|pg_notify|pg_sleep|pg_cancel_backend|pg_terminate_backend|dblink)\b|\bpg_(try_)?advisory|\bfor\s+(no\s+key\s+|key\s+)?(update|share)\b/i;
const DEPENDS_ON_TIME =
  /\b(now|random|gen_random_uuid|uuid_generate_v4|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(|\b(current_date|current_time|current_timestamp|localtime|localtimestamp|current_setting|current_user|information_schema)\b|\bpg_/i;
const TARGETS = /\b(?:insert\s+into|update(?:\s+only)?|delete\s+from(?:\s+only)?|merge\s+into)\s+(?:"?public"?\.)?"?([a-z_][a-z0-9_]*)"?/gi;

interface Plan {
  read: boolean;
  /** Tables the answer depends on; null when it may not be reused. */
  tables: string[] | null;
}

interface Entry {
  result: pg.QueryResult;
  version: string;
  storedAt: number;
  bytes: number;
}

/** Which tables changed, as far as this process knows. Shared by all connections of one pool. */
export class TableVersions {
  private readonly versions = new Map<string, number>();
  private all = 0;
  private known: Set<string> | null = null;
  private functions = new Set<string>();

  /** Tables and views/functions of the database. Until they are known nothing is reused. */
  learn(tables: string[], opaque: string[]): void {
    this.known = new Set(tables);
    this.functions = new Set(opaque);
  }

  get ready(): boolean {
    return this.known !== null;
  }

  bump(table: string): void {
    if (table === 'user_account') this.bump(SIGN_INS);
    this.versions.set(table, (this.versions.get(table) ?? 0) + 1);
  }

  bumpAll(): void {
    this.all += 1;
  }

  of(tables: string[]): string {
    return `${this.all}:${tables.map((t) => this.versions.get(t) ?? 0).join(',')}`;
  }

  /** The tables a statement reads; null when that cannot be told for certain. */
  readBy(text: string): string[] | null {
    if (!this.known) return null;
    const found = new Set<string>();
    for (const word of text.toLowerCase().match(/[a-z_][a-z0-9_]*/g) ?? []) {
      if (this.functions.has(word)) return null;
      if (this.known.has(word)) found.add(word);
    }
    if (found.has('user_account') && showsSignIns(text)) found.add(SIGN_INS);
    return found.size > 0 ? [...found].sort() : null;
  }

  /** The tables a statement writes; 'all' when it cannot be told or rows of other tables go with it. Null: a read. */
  writtenBy(text: string, values?: unknown[]): string[] | 'all' | null {
    const bare = withoutLiterals(text);
    if (!WRITES.test(bare)) return null;
    if (/\b(delete\s+from|truncate|alter|drop|merge\s+into|call|do|copy)\b/i.test(bare) && !isOnlyUpsert(bare)) return 'all';
    if (isSignInNote(text)) return [SIGN_INS];
    const found = new Set<string>();
    for (const m of text.matchAll(TARGETS)) {
      const table = m[1]!.toLowerCase();
      if (this.known ? !this.known.has(table) : table === 'set') continue;
      found.add(table);
      for (const other of ALSO_WRITES[table] ?? []) found.add(other);
    }
    // SELECT ... FOR UPDATE only locks.
    if (found.size === 0) return /^\s*select\b/i.test(text) && !/\binsert\s+into\b/i.test(text) ? null : 'all';
    if (found.size === 1 && found.has('system_config') && mentions(values, VOLATILE_SETTINGS)) return null;
    return [...found];
  }

  noteWrite(written: string[] | 'all'): void {
    if (written === 'all') this.bumpAll();
    else written.forEach((t) => this.bump(t));
  }
}

const isOnlyUpsert = (text: string) => /\bon\s+conflict\b[\s\S]*\bdo\s+(update|nothing)\b/i.test(text) && !/\b(delete\s+from|truncate|alter|drop|merge\s+into|call|copy)\b/i.test(text);

/** Whether an answer can contain the sign-in columns: by name, or because whole account rows are read. */
function showsSignIns(text: string): boolean {
  if (/\b(last_login_at|failed_login_count|locked_until)\b/i.test(text)) return true;
  if (/\bselect\s+\*\s+from\s+[^()]*\buser_account\b/i.test(text)) return true;
  const names = [...text.matchAll(/\buser_account"?(?:\s+(?:as\s+)?"?([a-z_][a-z0-9_]*))?/gi)].map((m) => m[1]?.toLowerCase());
  return ['user_account', ...names].some(
    (n) => n && new RegExp(`\\b${n}"?\\s*\\.\\s*(\\*|"?updated_at\\b)|\\b(to_jsonb?|row_to_json|json_agg|jsonb_agg)\\s*\\(\\s*"?${n}"?\\s*\\)`, 'i').test(text),
  );
}

/** A plain UPDATE of user_account that sets nothing but the sign-in columns. */
function isSignInNote(text: string): boolean {
  const set = /^\s*update\s+(?:"?public"?\.)?"?user_account"?\s+set\s+([\s\S]*?)\s+where\b/i.exec(text)?.[1];
  if (!set || /[()]/.test(set)) return false;
  return set.split(',').every((part) => SIGN_IN_COLUMNS.includes(/^\s*"?([a-z_]+)"?\s*=/i.exec(part)?.[1]?.toLowerCase() ?? ''));
}

function mentions(values: unknown, keys: string[]): boolean {
  if (!Array.isArray(values)) return false;
  return values.some((v) => (Array.isArray(v) ? mentions(v, keys) : typeof v === 'string' && keys.includes(v)));
}

function sizeOf(value: unknown): number {
  if (value === null || value === undefined) return 4;
  if (typeof value === 'string') return value.length * 2 + 16;
  if (Buffer.isBuffer(value)) return value.length + 32;
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + sizeOf(v), 24);
  return 24;
}

/** One line per read, only for measuring (DATABASE_READ_TRACE=true). Statements without their values. */
const trace = process.env.DATABASE_READ_TRACE === 'true';

export class ReadPool extends pg.Pool {
  readonly versions: TableVersions;
  private readonly reuse: boolean;
  private readonly repeat: boolean;
  private readonly local: boolean;

  private readonly plans = new Map<string, Plan>();
  private readonly entries = new Map<string, Entry>();
  private readonly running = new Map<string, { version: string; answer: Promise<pg.QueryResult> }>();
  private bytes = 0;

  private counters = new Map<string, string>();
  private fingerprint: string | null = null;
  private checkedAt = 0;
  private readonly ownWritesAtCheck = new Map<string, string>();
  private signInsAtCheck = '';
  private checking: Promise<void> | null = null;

  /** Usual duration per statement, so that a big answer is not mistaken for a stuck one. */
  private readonly usual = new Map<string, number>();
  private roundTrip = 250;
  private repeating = 0;

  readonly stats = { reused: 0, shared: 0, fetched: 0, repeated: 0, repeatWon: 0 };

  constructor(config: pg.PoolConfig, versions: TableVersions, options: { reuse: boolean; repeat: boolean; local?: boolean }) {
    super(config);
    this.versions = versions;
    this.reuse = options.reuse;
    this.repeat = options.repeat;
    this.local = options.local ?? false;
  }

  /**
   * Opens another connection beside one that does not get through, and takes whichever is ready first. Nothing has been
   * sent on them yet, so this is safe for saves too. Without it one lost packet could hold a request for 20 seconds.
   */
  override connect(...args: any[]): any {
    const open = (pg.Pool.prototype.connect as (...a: unknown[]) => any).bind(this);
    if (!this.repeat) return open(...args);
    type Done = (err: Error | undefined, client?: pg.PoolClient, release?: (err?: Error | boolean) => void) => void;
    const race = (done: Done) => {
      let settled = false;
      let waiting = 0;
      let tries = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const attempt = () => {
        tries += 1;
        waiting += 1;
        open((err: Error | undefined, client: pg.PoolClient, release: (err?: Error | boolean) => void) => {
          waiting -= 1;
          if (settled) {
            if (client) release(); // the other one was faster: this one is kept for the next request
            return;
          }
          if (err && waiting > 0) return;
          settled = true;
          clearTimeout(timer);
          done(err, client, release);
        });
        if (settled || tries >= MAX_OPEN_TRIES) return;
        timer = setTimeout(() => {
          if (!settled && this.totalCount < (this.options.max ?? 10)) attempt();
        }, OPEN_AGAIN_AFTER_MS);
      };
      attempt();
    };
    if (typeof args[0] === 'function') return race(args[0] as Done);
    return new Promise((resolve, reject) => race((err, client) => (err ? reject(err) : resolve(client))));
  }

  /**
   * Asks every free connection for a sign of life and replaces the silent ones, so that a request never meets a
   * connection the network has dropped without telling. Connections in use are not touched.
   */
  async replaceDeadConnections(count: number, limitMs: number): Promise<number> {
    let replaced = 0;
    await Promise.all(
      Array.from({ length: count }, async () => {
        const client: pg.PoolClient = await this.connect();
        const ignore = () => undefined;
        client.on('error', ignore);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const silent = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('no answer')), limitMs);
        });
        const answer = client.query('SELECT 1');
        answer.catch(ignore);
        try {
          await Promise.race([answer, silent]);
          client.release();
        } catch {
          replaced += 1;
          client.release(true);
        } finally {
          clearTimeout(timer);
          // A closed connection may still report its end; without a listener that would stop the process.
          if (client.listenerCount('error') > 1) client.removeListener('error', ignore);
        }
      }),
    );
    if (replaced > 0) {
      const fresh = await Promise.allSettled(Array.from({ length: replaced }, () => this.connect() as Promise<pg.PoolClient>));
      for (const f of fresh) if (f.status === 'fulfilled') f.value.release();
    }
    return replaced;
  }

  // Prisma's adapter uses the promise form; anything else is passed on untouched.
  override query(...args: any[]): any {
    const direct = () => (pg.Pool.prototype.query as (...a: unknown[]) => any).apply(this, args);
    const text: unknown = typeof args[0] === 'string' ? args[0] : args[0]?.text;
    if (typeof text !== 'string' || args.some((a) => typeof a === 'function')) return direct();
    const plan = this.planOf(text);
    if (!plan.read) return direct();

    const values = (args[1] ?? args[0]?.values ?? []) as unknown[];
    if (!this.reuse || !plan.tables || (plan.tables.includes('system_config') && !settingsAreStable(text, values))) {
      return this.fetch(text, direct);
    }
    let key: string;
    try {
      key = `${text}\u0000${JSON.stringify(values)}`;
    } catch {
      return this.fetch(text, direct);
    }
    return this.reused(key, text, plan.tables, direct);
  }

  private planOf(text: string): Plan {
    const known = this.plans.get(text);
    if (known) return known;
    const read = /^\s*(select|with)\b/i.test(text) && !HAS_EFFECTS.test(withoutLiterals(text));
    const tables = read && !DEPENDS_ON_TIME.test(text) ? this.versions.readBy(text) : null;
    const plan = { read, tables: tables && !tables.some((t) => NEVER_REUSED.has(t)) ? tables : null };
    // Before the tables are known the answer would be "cannot tell" for ever.
    if (this.versions.ready || !read) {
      if (this.plans.size > 5_000) this.plans.clear();
      this.plans.set(text, plan);
    }
    return plan;
  }

  private async reused(key: string, text: string, tables: string[], direct: () => Promise<pg.QueryResult>): Promise<pg.QueryResult> {
    if (this.entries.has(key) && !this.isChecked()) {
      if (this.local) void this.check();
      else await this.waitForCheck();
    }
    const version = this.versions.of(tables);
    const entry = this.entries.get(key);
    if (entry) {
      if (entry.version === version && Date.now() - entry.storedAt < MAX_AGE_MS && this.isChecked()) {
        this.entries.delete(key);
        this.entries.set(key, entry); // most recently used last
        this.stats.reused += 1;
        return copyOf(entry.result);
      }
      if (entry.version !== version || this.local) this.forget(key);
    }

    const same = this.running.get(key);
    if (same && same.version === version) {
      this.stats.shared += 1;
      return same.answer.then(copyOf);
    }
    const answer = this.fetch(text, direct);
    const run = { version, answer };
    this.running.set(key, run);
    try {
      const result = await answer;
      // Changed while the answer was under way: it may be the old state, so it is not kept.
      if (this.versions.of(tables) === version) this.keep(key, result, version);
      return copyOf(result);
    } finally {
      if (this.running.get(key) === run) this.running.delete(key);
    }
  }

  private keep(key: string, result: pg.QueryResult, version: string): void {
    this.forget(key);
    const bytes = key.length * 2 + sizeOf(result.rows) + 400;
    if (bytes > MAX_ENTRY_BYTES) return;
    this.entries.set(key, { result, version, storedAt: Date.now(), bytes });
    this.bytes += bytes;
    for (const oldest of this.entries.keys()) {
      if (this.bytes <= MAX_BYTES) break;
      this.forget(oldest);
    }
  }

  private forget(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= entry.bytes;
    this.entries.delete(key);
  }

  // ---- changes made outside this process ----

  private isChecked(): boolean {
    return Date.now() - this.checkedAt < VALID_MS;
  }

  private async waitForCheck(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((done) => {
      timer = setTimeout(done, WAIT_FOR_CHECK_MS);
    });
    await Promise.race([this.check(), limit]);
    clearTimeout(timer);
  }

  /** Called for every API request. Compares the change counters when the last comparison is a few seconds old. */
  noteRequest(): void {
    if (this.reuse && Date.now() - this.checkedAt >= CHECK_EVERY_MS) void this.check();
  }

  private check(): Promise<void> {
    this.checking ??= this.compareCounters()
      .catch(() => undefined) // not comparable now: reads go to the database until it is
      .finally(() => {
        this.checking = null;
      });
    return this.checking;
  }

  private async compareCounters(): Promise<void> {
    const startedAt = Date.now();
    const ownBefore = new Map(COMPARED_BY_CONTENT.map((t) => [t, this.versions.of([t])]));
    const ask = async (sql: string, values: unknown[]) =>
      (await this.fetch(sql, () => (pg.Pool.prototype.query as any).call(this, sql, values))).rows as Array<Record<string, string>>;

    if (!this.versions.ready) {
      const rows = await ask(
        `SELECT c.relname AS name, c.relkind IN ('r', 'p') AS is_table FROM pg_class c
          WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         UNION ALL SELECT p.proname, false FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace`,
        [],
      );
      const isTable = (r: Record<string, unknown>) => r.is_table === true;
      this.versions.learn(rows.filter(isTable).map((r) => r.name!), rows.filter((r) => !isTable(r)).map((r) => r.name!));
      this.plans.clear();
    }

    const settings = `(SELECT md5(COALESCE(string_agg(key || ':' || value_json::text || ':' || updated_at::text, ',' ORDER BY key), '')) FROM system_config WHERE key <> ALL($1::text[]))`;
    const others = SIGN_IN_COLUMNS.map((c) => `- '${c}'`).join(' ');
    const accounts = `(SELECT md5(COALESCE(string_agg(md5((to_jsonb(u) ${others})::text), ',' ORDER BY id), '')) FROM user_account u)`;
    const signIns = `(SELECT md5(COALESCE(string_agg(concat_ws(':', id, last_login_at, failed_login_count, locked_until), ',' ORDER BY id), '')) FROM user_account)`;
    // The account counter also moves with sign-ins, so it has a name of its own (see below).
    const counters = `SELECT CASE relname WHEN 'user_account' THEN '${ACCOUNT_COUNTER}' ELSE relname::text END AS name, (n_tup_ins + n_tup_upd + n_tup_del)::text AS n FROM pg_stat_user_tables
                       WHERE schemaname = 'public' AND relname <> ALL($2::text[])`;
    const values = [VOLATILE_SETTINGS, ['system_config', ...NEVER_REUSED]];
    const [now] = await ask(
      `SELECT md5(COALESCE(string_agg(c.name || ':' || c.n, ',' ORDER BY c.name), '')) || ${settings} || ${accounts} || ${signIns} AS fingerprint FROM (${counters}) c`,
      values,
    );
    if (now!.fingerprint !== this.fingerprint) {
      const rows = await ask(`${counters} UNION ALL SELECT 'system_config', ${settings} UNION ALL SELECT 'user_account', ${accounts} UNION ALL SELECT '${SIGN_INS}', ${signIns}`, values);
      const next = new Map(rows.map((r) => [r.name!, r.n!]));
      if (this.fingerprint !== null) {
        const changed = [...next].filter(([table, n]) => this.counters.get(table) !== n).map(([table]) => table);
        for (const table of changed) if (table !== ACCOUNT_COUNTER) this.versions.bump(table);
        // Accounts were written but not by this process: refresh them even if they look the same (changed and undone).
        if (changed.includes(ACCOUNT_COUNTER) && this.versions.of([SIGN_INS]) === this.signInsAtCheck) this.versions.bump('user_account');
      } else {
        this.versions.bumpAll();
      }
      this.counters = next;
      this.fingerprint = now!.fingerprint!;
    }
    for (const table of COMPARED_BY_CONTENT) {
      // Written here since the last comparison: a later change back to the old content would look like no change.
      if (this.ownWritesAtCheck.get(table) !== undefined && this.ownWritesAtCheck.get(table) !== ownBefore.get(table)) this.versions.bump(table);
      this.ownWritesAtCheck.set(table, this.versions.of([table]));
    }
    this.signInsAtCheck = this.versions.of([SIGN_INS]);
    this.checkedAt = startedAt;
  }

  // ---- slow answers ----

  private fetch(text: string, send: () => Promise<pg.QueryResult>): Promise<pg.QueryResult> {
    this.stats.fetched += 1;
    if (!this.repeat) return send();
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      let waiting = 0;
      let settled = false;
      let sent = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const attempt = () => {
        const nr = (sent += 1);
        const from = Date.now();
        waiting += 1;
        if (nr > 1) this.repeating += 1;
        send().then(
          (result) => {
            finish(nr);
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            this.learnDuration(text, Date.now() - from);
            if (nr > 1) this.stats.repeatWon += 1;
            if (trace) console.log(`[read] ${Date.now() - startedAt}ms try${nr} ${sizeOf(result.rows)}b ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
            resolve(result);
          },
          (error) => {
            finish(nr);
            // Another try is still under way: its answer counts, unless the statement itself is refused.
            if (settled || (waiting > 0 && !(error as { severity?: string }).severity)) return;
            settled = true;
            clearTimeout(timer);
            reject(error);
          },
        );
      };
      const finish = (nr: number) => {
        waiting -= 1;
        if (nr > 1) this.repeating -= 1;
      };
      const planRepeat = (afterMs: number) => {
        timer = setTimeout(() => {
          if (settled) return;
          // On a connection that is open and free. A new one only when the wait is already longer than opening it.
          const canOpen = Date.now() - startedAt > OPEN_AGAIN_AFTER_MS && this.totalCount < (this.options.max ?? 10);
          if ((this.idleCount > 0 || canOpen) && this.waitingCount === 0 && this.repeating < MAX_REPEATS_AT_ONCE) {
            this.stats.repeated += 1;
            attempt();
          }
          if (sent < 4) planRepeat(afterMs * 1.5);
        }, afterMs);
      };
      attempt();
      planRepeat(this.patience(text));
    });
  }

  private patience(text: string): number {
    const usual = Math.max(this.usual.get(text) ?? 0, this.roundTrip);
    return Math.min(Math.max(usual * 1.7, FIRST_REPEAT_MIN_MS), Math.max(FIRST_REPEAT_MAX_MS, (this.usual.get(text) ?? 0) * 1.7));
  }

  private learnDuration(text: string, ms: number): void {
    const before = this.usual.get(text);
    if (this.usual.size > 5_000) this.usual.clear();
    // Falls quickly to the good case and rises slowly, so a bad spell does not make every read patient.
    const next = before === undefined ? ms : ms < before ? before * 0.4 + ms * 0.6 : before * 0.9 + ms * 0.1;
    this.usual.set(text, next);
    this.roundTrip = ms < this.roundTrip ? this.roundTrip * 0.8 + ms * 0.2 : this.roundTrip * 0.98 + Math.min(ms, 1_000) * 0.02;
  }
}

/** A read of settings may be reused unless it can contain the rows that change by themselves. */
function settingsAreStable(text: string, values: unknown[]): boolean {
  return (
    /\bwhere\b/i.test(text) &&
    values.length > 0 &&
    !mentions(values, [...VOLATILE_SETTINGS, 'EmailSync']) &&
    !VOLATILE_SETTINGS.some((k) => text.includes(k)) &&
    !values.some((v) => typeof v === 'string' && v.includes('%') && 'email.'.startsWith(v.replace(/%.*$/, '').slice(0, 6)))
  );
}

const withoutLiterals = (text: string) => text.replace(/'(?:[^']|'')*'/g, "''").replace(/"[^"]*"/g, '"x"');

/** The adapter reads rows by position and changes nothing, but callers must never share one array. */
const copyOf = (result: pg.QueryResult): pg.QueryResult => ({ ...result, rows: (result.rows as unknown[]).map((r) => (Array.isArray(r) ? r.slice() : r)) }) as pg.QueryResult;
