import { Body, Controller, Get, Header, Param, Put, UseGuards } from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { AuditLogService } from '../audit/audit-log.service.js';
import { CurrentSession, PublicRoute, RequireActor, SkipSessionHydration } from '../auth/decorators/auth.decorators.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import type { SmisSession } from '../auth/session.service.js';
import { PrismaService } from '../database/prisma.service.js';

/** Languages besides English. The web app holds their word files (apps/web/src/lib/languages). */
const LANGUAGES = ['am', 'om'];
const MAX_ENGLISH = 1000;
const MAX_TEXT = 2000;

/** The values a page fills in: {0}, {1}. "{0#}" in an English pattern is the same value. */
const holes = (text: string) => [...new Set(text.replace(/#\}/g, '}').match(/\{\d\}/g) ?? [])].sort();

/**
 * Words the school corrected itself. One system_config row per language, English text → corrected text; only the
 * corrections are kept here, and they win over the word file of the web app.
 */
@Controller('translations')
@UseGuards(SmisAuthzGuard)
export class TranslationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /** Public: the sign-in page is translated too. */
  @PublicRoute()
  @SkipSessionHydration()
  @Get(':language')
  @Header('Cache-Control', 'no-cache')
  async corrections(@Param('language') language: string): Promise<{ language: string; corrections: Record<string, string> }> {
    return { language, corrections: await this.read(this.keyOf(language)) };
  }

  /** Saves one corrected text. An empty text brings back the original. */
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_02)
  @Put(':language')
  async correct(
    @Param('language') language: string,
    @Body() body: { english?: unknown; text?: unknown },
    @CurrentSession() session: SmisSession,
  ): Promise<{ english: string; text: string | null }> {
    const key = this.keyOf(language);
    const english = typeof body?.english === 'string' ? body.english : '';
    const text = typeof body?.text === 'string' ? body.text : '';
    if (!english.trim() || english.length > MAX_ENGLISH) throw Errors.validation('Choose the English text to translate.');
    if (text.length > MAX_TEXT) throw Errors.validation(`The translation is longer than ${MAX_TEXT} letters.`);
    const keep = text.trim() !== '';
    if (keep) {
      const known = holes(english);
      const used = holes(text);
      // The page fills these in: an unknown one would stay visible, a missing one would hide a name or an amount.
      // An English plural "s" ("lesson{1}") has no counterpart in other languages.
      const needed = known.filter((hole) => !new RegExp(`[a-z]\\${hole}`).test(english));
      const wrong = used.find((hole) => !known.includes(hole)) ?? needed.find((hole) => !used.includes(hole));
      if (wrong) throw Errors.validation(known.length ? `Keep ${needed.join(', ')} in the translation: Mafed fills in a name or a number there.` : `Remove ${wrong} from the translation.`);
    }

    const before = (await this.read(key))[english] ?? null;
    // One statement each, so two people correcting at the same time do not undo each other.
    if (keep) {
      await this.prisma.$executeRaw`
        INSERT INTO system_config (key, value_json, category, updated_by_user_id, updated_at)
        VALUES (${key}, jsonb_build_object(${english}::text, ${text}::text), 'Translations', ${session.userId}::uuid, now())
        ON CONFLICT (key) DO UPDATE SET value_json = system_config.value_json || EXCLUDED.value_json,
          updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = now()`;
    } else {
      await this.prisma.$executeRaw`
        UPDATE system_config SET value_json = value_json - ${english}::text, updated_by_user_id = ${session.userId}::uuid, updated_at = now()
        WHERE key = ${key}`;
    }
    await this.audit.log({
      entityType: 'Translation',
      entityId: key,
      action: 'UPDATE',
      actorCode: session.actorCode,
      actorUserId: session.userId,
      beforeState: { english, text: before },
      afterState: { english, text: keep ? text : null },
    });
    return { english, text: keep ? text : null };
  }

  private keyOf(language: string): string {
    if (!LANGUAGES.includes(language)) throw Errors.notFound('This language is not available.');
    return `translations.${language}`;
  }

  private async read(key: string): Promise<Record<string, string>> {
    const row = await this.prisma.systemConfig.findUnique({ where: { key }, select: { valueJson: true } });
    return (row?.valueJson ?? {}) as Record<string, string>;
  }
}
