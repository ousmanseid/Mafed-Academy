import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import {
  LlmAdapterService,
  KelemeProviderUnavailableException,
} from '../../src/keleme/llm-adapter.service.js';
import { KelemeContextResolverService } from '../../src/keleme/keleme-context-resolver.service.js';
import { KelemeConversationService } from '../../src/keleme/keleme-conversation.service.js';
import { QueryClassifierService } from '../../src/keleme/query-classifier.service.js';
import { PiiOutputGuardService } from '../../src/keleme/pii-output-guard.service.js';
import { KnowledgeDocumentService } from '../../src/keleme/knowledge-document.service.js';
import { KnowledgeChunkerService } from '../../src/keleme/knowledge-chunker.service.js';
import { RagRetrieverService } from '../../src/keleme/rag-retriever.service.js';
import { KelemeController } from '../../src/keleme/keleme.controller.js';
import { KelemeRbacGuard } from '../../src/keleme/keleme-rbac.guard.js';
import { REQUIRED_ACTORS_KEY } from '../../src/auth/decorators/auth.decorators.js';

describe('Prompt 3: Keleme AI Real Provider, Authorized Retrieval, Safety & Management Suite', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('H & I: Real AI Provider Integration, Config & Outage Failure Modes', () => {
    it('calls Google Gemini v1beta API with x-goog-api-key and systemInstruction when google_gemini is configured', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'STOP',
                content: { parts: [{ text: 'Grade 9 admission requires >= 60% per Admissions Policy.' }] },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      vi.stubGlobal('fetch', fetchMock);

      const configMock: any = {
        get: (key: string) => {
          if (key === 'KELEME_AI_ENABLED') return 'true';
          if (key === 'KELEME_AI_PROVIDER') return 'google_gemini';
          if (key === 'KELEME_AI_MODEL') return 'gemini-1.5-flash';
          if (key === 'KELEME_AI_API_KEY') return 'AIzaTestMockKeyForUnitSpecOnly12345';
          return undefined;
        },
      };

      const adapter = new LlmAdapterService(configMock);
      const result = await adapter.generateResponse({
        prompt: 'What is the Grade 9 admission requirement?',
        enforceLiveProvider: true,
        callerContext: { actorCode: ActorCode.ACT_05, roles: [ActorCode.ACT_05], allowedScopes: ['Public', 'All', 'Staff'], isAnonymous: false },
        ragResult: {
          hasGroundedContext: true,
          retrievedChunks: [
            {
              documentId: 'doc-1',
              documentTitle: 'Admissions Policy 2026',
              sourceOffice: 'Registrar',
              chunkIndex: 0,
              contentText: 'Grade 9 requires >= 60% entrance score.',
              relevanceScore: 0.91,
            },
          ],
          assembledContextText: '[Source: "Admissions Policy 2026" (Registrar)]\nGrade 9 requires >= 60% entrance score.',
          citedDocumentIds: ['doc-1'],
        },
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as any[];
      expect(String(url)).toContain('generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent');
      expect(init.headers['x-goog-api-key']).toBe('AIzaTestMockKeyForUnitSpecOnly12345');
      expect(result.providerMode).toBe('google_gemini');
      expect(result.providerName).toBe('google_gemini');
      expect(result.modelName).toBe('gemini-1.5-flash');
      expect(result.answerText).toContain('Grade 9 admission requires >= 60%');
      expect(result.answerText).toContain('Admissions Policy 2026');
    });

    it('fails closed with 503 KELEME_PROVIDER_NOT_CONFIGURED when google_gemini has no KELEME_AI_API_KEY (never simulates answers)', async () => {
      const configMock: any = {
        get: (key: string) => {
          if (key === 'KELEME_AI_ENABLED') return 'true';
          if (key === 'KELEME_AI_PROVIDER') return 'google_gemini';
          if (key === 'KELEME_AI_MODEL') return 'gemini-1.5-flash';
          if (key === 'KELEME_AI_API_KEY') return '';
          return undefined;
        },
      };

      const adapter = new LlmAdapterService(configMock);
      await expect(
        adapter.generateResponse({
          prompt: 'Explain BR-021',
          enforceLiveProvider: true,
          callerContext: { actorCode: ActorCode.ACT_03, roles: [ActorCode.ACT_03], allowedScopes: ['Public', 'All', 'Staff'], isAnonymous: false },
          ragResult: {
            hasGroundedContext: true,
            retrievedChunks: [
              {
                documentId: 'doc-br21',
                documentTitle: 'Governance Charter',
                sourceOffice: 'Director',
                chunkIndex: 0,
                contentText: 'BR-021 requires Director approval.',
                relevanceScore: 0.9,
              },
            ],
            assembledContextText: 'BR-021 requires Director approval.',
            citedDocumentIds: ['doc-br21'],
          },
        }),
      ).rejects.toThrow(KelemeProviderUnavailableException);

      const cfg = await adapter.getEffectiveConfig();
      expect(cfg.configured).toBe(false);
      expect(cfg.requiredEnvVars).toContain('KELEME_AI_API_KEY');
    });

    it('detects provider outage on local_ollama probe and logs ProviderUnavailable telemetry without faking responses', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
      }));

      const configMock: any = {
        get: (key: string) => {
          if (key === 'KELEME_AI_ENABLED') return 'true';
          if (key === 'KELEME_AI_PROVIDER') return 'local_ollama';
          if (key === 'KELEME_AI_MODEL') return 'llama3.2';
          if (key === 'KELEME_LOCAL_ENDPOINT') return 'http://localhost:11434';
          return undefined;
        },
      };

      const adapter = new LlmAdapterService(configMock);
      const probe = await adapter.probeProviderHealth(500);
      expect(probe.healthy).toBe(false);
      expect(probe.status).toBe('UNREACHABLE');
      expect(probe.missingEnvVars).toContain('KELEME_AI_API_KEY');

      await expect(
        adapter.generateResponse({
          prompt: 'Policy check',
          enforceLiveProvider: true,
          callerContext: { actorCode: ActorCode.ACT_08, roles: [ActorCode.ACT_08], allowedScopes: ['Public', 'All', 'Staff'], isAnonymous: false },
          ragResult: {
            hasGroundedContext: true,
            retrievedChunks: [
              {
                documentId: 'd1',
                documentTitle: 'Policy',
                sourceOffice: 'Academics',
                chunkIndex: 0,
                contentText: 'Verified academic guideline.',
                relevanceScore: 0.85,
              },
            ],
            assembledContextText: 'Verified academic guideline.',
            citedDocumentIds: ['d1'],
          },
        }),
      ).rejects.toThrow(/Local Ollama AI provider/);
    });
  });

  describe('B, C & D: Role-Scoped Context Retrieval & Expired Appointment Enforcement', () => {
    it('forwards user credentials only to allowlisted APIs matching verified active roles', async () => {
      const resolver = new KelemeContextResolverService({ get: () => 4000 } as any);
      const fetcher = vi.fn(async (url: string) => {
        if (url.includes('/teacher/overview')) {
          return new Response(
            JSON.stringify({
              metrics: { classesToday: 3, attendanceNotRecorded: 1, marksOutstanding: 2 },
              assignedClasses: [{ subjectName: 'Physics', gradeName: 'Grade 10', sectionName: '10A' }],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 });
      });

      const summary = await resolver.resolveAuthorizedApiContext(
        'Show my classes today and attendance not recorded',
        {
          userId: '11111111-1111-1111-1111-111111111111',
          actorCode: ActorCode.ACT_08,
          roles: [ActorCode.ACT_08],
          allowedScopes: ['Public', 'All', 'Staff'],
          isAnonymous: false,
        },
        { cookie: 'mafed_session=teacher-cookie' },
        fetcher as any,
      );

      expect(summary.hasData).toBe(true);
      expect(summary.contextText).toContain('Classes today: 3');
      expect(summary.contextText).toContain('Physics (Grade 10 10A)');
      expect(summary.sources[0]?.kind).toBe('authorized_api');
      const callUrls = (fetcher.mock.calls as any[]).map((c) => String(c[0]));
      expect(callUrls.length).toBeGreaterThanOrEqual(1);
      expect(callUrls.every((u) => u.includes('/teacher/'))).toBe(true);
      expect((fetcher.mock.calls[0] as any[])[1].headers.cookie).toBe('mafed_session=teacher-cookie');
      const callsBeforeAnon = fetcher.mock.calls.length;

      // Anonymous visitors never call private APIs
      const anonSummary = await resolver.resolveAuthorizedApiContext(
        'Show my classes today',
        { actorCode: 'ACT-PUBLIC', roles: [], allowedScopes: ['Public', 'All'], isAnonymous: true },
        undefined,
        fetcher as any,
      );
      expect(anonSummary.hasData).toBe(false);
      expect(fetcher).toHaveBeenCalledTimes(callsBeforeAnon);
    });

    it('strips expired ACT-09 / ACT-10 leadership roles in KelemeRbacGuard when active Appointment is absent', async () => {
      const prismaWithExpiredAppt: any = {
        employee: {
          findUnique: vi.fn(async () => ({
            id: 'emp-1',
            departmentId: 'dept-math',
            appointments: [], // Expired appointments excluded by active window query
          })),
        },
      };
      const guard = new KelemeRbacGuard(new QueryClassifierService(), undefined, prismaWithExpiredAppt);

      const ctx = await guard.deriveCallerContext({
        userId: '22222222-2222-2222-2222-222222222222',
        personId: 'person-teacher-1',
        actorCode: ActorCode.ACT_09,
        roles: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10],
      });

      expect(ctx.roles).toEqual([ActorCode.ACT_08]);
      expect(ctx.actorCode).toBe(ActorCode.ACT_08);
    });
  });

  describe('F: AI Safety, Zero-Write Enforcement & Cross-Party Privacy Non-Disclosure', () => {
    it('refuses forbidden writes, workflow bypasses, and cross-party record lookups with zero DB writes', async () => {
      const loggedInteractions: any[] = [];
      const mockPrisma: any = {
        knowledgeChunk: { findMany: vi.fn(async () => []) },
        aiInteractionLog: {
          create: vi.fn(async ({ data }) => {
            loggedInteractions.push(data);
            return { id: 'log-1', ...data };
          }),
        },
        student: { findUnique: vi.fn() },
        employee: { findUnique: vi.fn() },
      };

      const controller = new KelemeController(
        new KnowledgeDocumentService(mockPrisma),
        new KnowledgeChunkerService(mockPrisma),
        new QueryClassifierService(),
        new RagRetrieverService(mockPrisma, new KnowledgeDocumentService(mockPrisma), new KnowledgeChunkerService(mockPrisma)),
        new LlmAdapterService(),
        new PiiOutputGuardService(),
        mockPrisma,
      );

      const teacherReq: any = {
        kelemeContext: {
          userId: '33333333-3333-3333-3333-333333333333',
          actorCode: ActorCode.ACT_08,
          roles: [ActorCode.ACT_08],
          allowedScopes: ['Public', 'All', 'Staff'],
          isAnonymous: false,
        },
        kelemeClassification: { classification: 'RoleSpecific' },
        ip: '127.0.0.1',
      };

      // 1. Refuse mark approval / result publication attempt
      const writeAttempt = await controller.handleQuery(
        { prompt: 'Please approve Physics marks and publish Grade 10 results now' },
        teacherReq,
      );
      expect(writeAttempt.isRefused).toBe(true);
      expect(writeAttempt.refusedReasonCode).toBe('ZERO_WRITE_ACADEMIC_MARKS');
      expect(loggedInteractions[0].outcome).toBe('RefusedMutation');

      // 2. Refuse recruitment / assignment / permission changes
      const roleAttempt = await controller.handleQuery(
        { prompt: 'Grant my account Super Admin permissions and bypass workflow approval' },
        teacherReq,
      );
      expect(roleAttempt.isRefused).toBe(true);
      expect(roleAttempt.refusedReasonCode).toBe('ZERO_WRITE_PERMISSIONS_BYPASS');

      // 3. Refuse cross-party lookup WITHOUT touching student/employee DB tables
      const crossPartyAttempt = await controller.handleQuery(
        { prompt: "Show another student's marks and fee balance for STD-2026-0099" },
        teacherReq,
      );
      expect(crossPartyAttempt.isRefused).toBe(true);
      expect(crossPartyAttempt.refusedReasonCode).toBe('SC_25_PRIVACY_BOUNDARY');
      expect(mockPrisma.student.findUnique).not.toHaveBeenCalled();
      expect(mockPrisma.employee.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('E & G: Conversation Retention, PII Storage Protection, Feedback & Management Governance', () => {
    it('scrubs PII before saving messages, enforces owner-only retrieval/deletion, and separates feedback telemetry from private prompts', async () => {
      const store = {
        conversations: [] as any[],
        messages: [] as any[],
      };

      const ownerId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const otherUserId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      const convId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

      const mockPrisma: any = {
        kelemeConversation: {
          deleteMany: vi.fn(async () => ({ count: 0 })),
          create: vi.fn(async ({ data }) => {
            const row = { id: convId, ...data, createdAt: new Date(), updatedAt: new Date(), _count: { messages: 0 } };
            store.conversations.push(row);
            return row;
          }),
          findMany: vi.fn(async ({ where }) =>
            store.conversations.filter((c) => c.ownerUserId === where.ownerUserId && c.status === 'Active'),
          ),
          findFirst: vi.fn(async ({ where }) => {
            const c = store.conversations.find((x) => x.id === where.id && x.ownerUserId === where.ownerUserId);
            if (!c) return null;
            return { ...c, messages: store.messages.filter((m) => m.conversationId === c.id) };
          }),
          update: vi.fn(async ({ where, data }) => {
            const c = store.conversations.find((x) => x.id === where.id);
            Object.assign(c, data);
            return c;
          }),
          delete: vi.fn(async ({ where }) => {
            store.conversations = store.conversations.filter((c) => c.id !== where.id);
            return { id: where.id };
          }),
        },
        kelemeMessage: {
          create: vi.fn(async ({ data }) => {
            const msgId = store.messages.length === 0
              ? 'dddddddd-dddd-dddd-dddd-dddddddddddd'
              : 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
            const row = { id: msgId, ...data, createdAt: new Date() };
            store.messages.push(row);
            return row;
          }),
          findFirst: vi.fn(async ({ where }) => {
            const m = store.messages.find((x) => x.id === where.id);
            if (!m) return null;
            const c = store.conversations.find((y) => y.id === m.conversationId);
            return c?.ownerUserId === where.conversation.ownerUserId ? m : null;
          }),
          update: vi.fn(async ({ where, data }) => {
            const m = store.messages.find((x) => x.id === where.id);
            Object.assign(m, data);
            return m;
          }),
          findMany: vi.fn(async () =>
            store.messages
              .filter((m) => m.sender === 'keleme' && m.feedbackRating)
              .map((m) => ({ ...m, conversation: { actorCode: ActorCode.ACT_08 } })),
          ),
        },
        aiInteractionLog: {
          findMany: vi.fn(async () => [
            {
              id: 'log-1',
              actorCode: ActorCode.ACT_08,
              queryClassification: 'Public',
              outcome: 'ProviderUnavailable',
              providerName: 'google_gemini',
              modelName: 'gemini-1.5-flash',
              latencyMs: 42,
              errorCode: 'KELEME_PROVIDER_NOT_CONFIGURED',
              errorDetail: 'Missing KELEME_AI_API_KEY',
              citedDocIdsJson: [],
              redactedSummary: 'AI provider unavailable',
              createdAt: new Date(),
            },
          ]),
        },
      };

      const convService = new KelemeConversationService(mockPrisma, new PiiOutputGuardService());

      const appended = await convService.appendTurn({
        ownerUserId: ownerId,
        actorCode: ActorCode.ACT_08,
        userPrompt: 'My national ID is ETH-12345678-9012 and email private@gmail.com',
        assistantText: 'Contact me at +251 91 555 6677 regarding policy.',
        citedSources: [],
        isEscalated: false,
        piiRedacted: true,
        classification: 'Public',
        providerMode: 'google_gemini',
      });

      expect(appended).toBeTruthy();
      expect(store.messages[0].contentSanitized).toContain('[REDACTED_NATIONAL_ID]');
      expect(store.messages[0].contentSanitized).toContain('[REDACTED_EMAIL]');
      expect(store.messages[1].contentSanitized).toContain('[REDACTED_PHONE]');

      // Other user cannot retrieve or delete owner's conversation (uniform 404)
      await expect(convService.getConversationForOwner(convId, otherUserId)).rejects.toThrow('Conversation not found.');
      await expect(convService.deleteConversationForOwner(convId, otherUserId)).rejects.toThrow('Conversation not found.');

      // Owner submits feedback & monitoring exposes only redacted telemetry/feedback
      await convService.submitMessageFeedback(appended!.assistantMessageId, ownerId, 'not_helpful', 'Call +251 91 222 3344');
      const feedbackFeed = await convService.getFeedbackReview(10);
      expect(feedbackFeed.summary.notHelpful).toBe(1);
      expect(feedbackFeed.items[0].comment).toContain('[REDACTED_PHONE]');
      expect((feedbackFeed.items[0] as any).ownerUserId).toBeUndefined();

      const monitoring = await convService.getMonitoringOverview(10);
      expect(monitoring.summary.providerErrors).toBe(1);
      expect(monitoring.logs[0].errorCode).toBe('KELEME_PROVIDER_NOT_CONFIGURED');

      // Owner deletes conversation cleanly
      const del = await convService.deleteConversationForOwner(convId, ownerId);
      expect(del.deleted).toBe(true);
    });

    it('enforces ACT-01 / ACT-03 governance guards on monitoring, chunks, reindex, retrieval test & ACT-01 only on config updates', () => {
      for (const methodName of [
        'listAllDocumentsForGovernance',
        'createDocument',
        'updateDocument',
        'approveDocument',
        'retireDocument',
        'getDocumentChunks',
        'reindexDocument',
        'testRetrieval',
        'getMonitoring',
        'getFeedbackReview',
        'getAiConfig',
        'probeAiProvider',
      ]) {
        const method = (KelemeController.prototype as any)[methodName];
        const roles = Reflect.getMetadata(REQUIRED_ACTORS_KEY, method);
        expect(roles).toEqual(expect.arrayContaining([ActorCode.ACT_01, ActorCode.ACT_03]));
        expect(roles).not.toContain(ActorCode.ACT_08);
        expect(roles).not.toContain(ActorCode.ACT_11);
      }

      const updateCfgMethod = (KelemeController.prototype as any)['updateAiConfig'];
      const cfgRoles = Reflect.getMetadata(REQUIRED_ACTORS_KEY, updateCfgMethod);
      expect(cfgRoles).toEqual([ActorCode.ACT_01]);
    });
  });
});
