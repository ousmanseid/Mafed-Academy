import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';
import { RagRetrieverService, type RagRetrievalResult } from './rag-retriever.service.js';
import { KelemeToolRegistryService } from './keleme-tool-registry.service.js';
import { KelemeContextResolverService, type KelemeCredentials } from './keleme-context-resolver.service.js';
import {
  QueryClassifierService,
  type KelemeIntentAnalysis,
  type KelemeIntentCategory,
} from './query-classifier.service.js';
import {
  LlmAdapterService,
  KelemeProviderUnavailableException,
  type AuthorizedApiSource,
  type KelemeEffectiveConfig,
  type KelemeHistoryTurn,
  type LlmGenerationResponse,
} from './llm-adapter.service.js';
import type { KelemeRegisteredTool, KelemeToolExecutionResult } from './keleme-tools.types.js';
import { PROMOTION_POLICY_TEXT } from './mafed-knowledge-pack.js';

export interface KelemeAgentRequest {
  prompt: string;
  callerContext: KelemeCallerContext;
  credentials?: KelemeCredentials;
  conversationHistory?: KelemeHistoryTurn[];
  enforceLiveProvider?: boolean;
  /** Aborted when the caller disconnects or presses Stop: the provider request is cancelled too. */
  signal?: AbortSignal;
}

/** Carries the caller's abort signal to every provider fetch of one request without threading it through each helper. */
const requestAbort = new AsyncLocalStorage<AbortSignal | undefined>();

/** Provider timeout combined with the caller's abort signal (if any). */
function providerSignal(timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  const caller = requestAbort.getStore();
  return caller ? AbortSignal.any([timeout, caller]) : timeout;
}

/** True once the caller has gone away: no retry, no fallback, nothing more to stream. */
function callerAborted(): boolean {
  return Boolean(requestAbort.getStore()?.aborted);
}

export class KelemeRequestAbortedError extends Error {
  constructor() {
    super('The request was cancelled by the user.');
    this.name = 'KelemeRequestAbortedError';
  }
}

export interface KelemeAgentResponse extends LlmGenerationResponse {
  toolsUsed: Array<{
    toolName: string;
    ok: boolean;
    sourceLabel: string;
    office: string;
    scope: string;
    observedAt: string;
    latencyMs?: number;
    confirmationRequired?: boolean;
  }>;
  unresolvedNotices: string[];
  retrievalLatencyMs: number;
  toolLatencyMs: number;
  ragCacheHit: boolean;
  intentCategory?: KelemeIntentCategory;
}

export type KelemeStreamEvent =
  | { type: 'status'; stage: 'retrieving' | 'calling_tools' | 'generating'; detail: string }
  | { type: 'tool'; toolName: string; ok: boolean; scope: string; sourceLabel: string; observedAt: string }
  | { type: 'delta'; text: string }
  | { type: 'error'; code: string; message: string; missingEnvVars?: string[] };

const COLLECTION_ROUTING: Array<{ pattern: RegExp; collections: string[] }> = [
  {
    pattern: /\b(exam|mark|test|assignment|final|rank|result|letter\s*grade|publish|moderation)\b/i,
    collections: ['mafed_assessment_results', 'mafed_academic_structure'],
  },
  {
    pattern: /\b(fee|tariff|tuition|invoice|payment|chapa|telebirr|cbe|receipt|refund|owe)\b/i,
    collections: ['mafed_payments_chapa', 'mafed_finance_tariffs'],
  },
  {
    pattern: /\b(admi|apply|applicant|campaign|grade\s*8|ministry|transfer\s*student)\b/i,
    collections: ['mafed_admission_enrollment'],
  },
  {
    pattern: /\b(guardian|parent|child|ward|sibling|student\s*id|enroll)\b/i,
    collections: ['mafed_student_guardian'],
  },
  {
    pattern: /\b(hr|vacanc|recruit|contract|offer|onboard|interview|leave|teacher\s*account)\b/i,
    collections: ['mafed_hr_recruitment'],
  },
  {
    pattern: /\b(role|permission|security|password|audit|board|it\s*support|ticket|privacy)\b/i,
    collections: ['mafed_actor_roles_permissions', 'mafed_security_privacy', 'mafed_governance_it'],
  },
];

const EMPTY_RAG_RESULT: RagRetrievalResult = {
  hasGroundedContext: false,
  retrievedChunks: [],
  assembledContextText: '',
  citedDocumentIds: [],
  retrievalLatencyMs: 0,
  cacheHit: false,
};

/** Tools offered to the model per turn: above every actor's allowlist (the largest is ~20), within provider limits. */
const MAX_MODEL_TOOLS = 40;

/**
 * How long to wait before retrying a Gemini 429/5xx: the RetryInfo delay Gemini sends ("23s"), else 2 s for a
 * rate limit and 400 ms for a server error; never more than 10 s.
 */
export function geminiRetryDelayMs(status: number, body: string): number {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body || '');
  const asked = m ? Math.ceil(Number(m[1]) * 1000) : status === 429 ? 2000 : 400;
  return Math.min(Math.max(asked, 200), 10_000);
}

@Injectable()
export class KelemeAgentService {
  private readonly logger = new Logger(KelemeAgentService.name);
  private readonly fallbackClassifier = new QueryClassifierService();

  constructor(
    private readonly ragRetriever: RagRetrieverService,
    private readonly toolRegistry: KelemeToolRegistryService,
    private readonly contextResolver: KelemeContextResolverService,
    private readonly llmAdapter: LlmAdapterService,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly queryClassifier?: QueryClassifierService,
  ) {}

  private getApiKey(): string {
    const val = this.config?.get<string>('KELEME_AI_API_KEY') ?? process.env.KELEME_AI_API_KEY ?? '';
    return String(val).trim();
  }

  private isTestMode(): boolean {
    const nodeEnv = String(this.config?.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development').toLowerCase();
    return nodeEnv === 'test' || Boolean(process.env.VITEST);
  }

  private getClassifier(): QueryClassifierService {
    return this.queryClassifier ?? this.fallbackClassifier;
  }

  /**
   * Hybrid intelligent execution pipeline:
   *   1) Classify caller intent automatically (General Conversation / Knowledge / Code / Math vs MAFED RAG vs Live SMIS Data vs Follow-up)
   *   2) Fetch ONLY the context required for that intent (skip school RAG on greetings, coding, math, writing, or general concepts)
   *   3) Run real multi-turn conversational LLM with progressive token streaming, generous output limits, and automatic tool calling
   *   4) Preserve strict Mafed Academy rules & RBAC while delivering natural ChatGPT-style responses
   */
  async orchestrate(req: KelemeAgentRequest, onStream?: (ev: KelemeStreamEvent) => void): Promise<KelemeAgentResponse> {
    return requestAbort.run(req.signal, () => this.orchestrateInner(req, onStream));
  }

  private async orchestrateInner(req: KelemeAgentRequest, onStream?: (ev: KelemeStreamEvent) => void): Promise<KelemeAgentResponse> {
    const { prompt, callerContext, conversationHistory = [], enforceLiveProvider } = req;
    const liveMode = Boolean(enforceLiveProvider) || !this.isTestMode();
    const cfg = await this.llmAdapter.getEffectiveConfig();

    if (liveMode && !cfg.enabled) {
      throw new KelemeProviderUnavailableException(
        'KELEME_DISABLED',
        cfg.provider,
        cfg.model,
        ['KELEME_AI_ENABLED'],
        'Keleme AI assistant is currently paused by administration. Enable `KELEME_AI_ENABLED=true` to resume.',
      );
    }

    const intent = this.getClassifier().analyzeIntent(prompt, callerContext, conversationHistory);

    if (intent.shouldSearchMafedRag) {
      onStream?.({ type: 'status', stage: 'retrieving', detail: 'Checking Mafed Academy policies...' });
    } else if (intent.shouldCallLiveTools) {
      onStream?.({ type: 'status', stage: 'calling_tools', detail: 'Checking your live school records...' });
    } else {
      onStream?.({ type: 'status', stage: 'generating', detail: 'Thinking...' });
    }

    const preferredCollections = intent.shouldSearchMafedRag ? this.inferPreferredCollections(prompt) : [];
    const candidateTools = intent.shouldCallLiveTools
      ? this.toolRegistry.selectRelevantToolsForPrompt(prompt, callerContext, 3)
      : [];

    if (candidateTools.length > 0 && intent.shouldSearchMafedRag) {
      onStream?.({ type: 'status', stage: 'calling_tools', detail: 'Retrieving authorized school records...' });
    }

    const toolStart = Date.now();
    const [ragResult, prefetchedTools] = await Promise.all([
      intent.shouldSearchMafedRag
        ? this.ragRetriever.retrieveGroundedContext(prompt, callerContext, 5, 0.16, {
            preferredCollections,
            allowLiveEmbeddings: liveMode,
          })
        : Promise.resolve(EMPTY_RAG_RESULT),
      candidateTools.length > 0
        ? this.toolRegistry.executeToolCalls(
            candidateTools.map((c) => ({ name: c.tool.name, args: c.args })),
            callerContext,
          )
        : Promise.resolve([] as KelemeToolExecutionResult[]),
    ]);
    const retrievalLatencyMs = ragResult.retrievalLatencyMs ?? 0;

    for (const tr of prefetchedTools) {
      onStream?.({ type: 'tool', toolName: tr.toolName, ok: tr.ok, scope: tr.scope, sourceLabel: tr.sourceLabel, observedAt: tr.observedAt });
    }

    const navigationContext = intent.shouldIncludeNavigation
      ? this.contextResolver.getPermittedNavigationGuide(prompt, callerContext)
      : '';

    // The model always gets every tool this caller is allowed to use and decides itself when live records are
    // needed. The keyword classifier above only prefetches likely tools: when it was also the gate, any question
    // phrased without its keywords ("have my results come out?") reached the model with no tools at all, and the
    // model could only guess or refuse. Permissions are unchanged: the list is the caller's allowlist and every
    // call is checked again by the registry when it runs.
    const permittedTools = this.toolRegistry.listPermittedTools(callerContext);

    const hasDocs = ragResult.hasGroundedContext && ragResult.retrievedChunks.length > 0;
    const executedToolResults = [...prefetchedTools];
    const hasAnySuccessTool = executedToolResults.some((t) => t.ok);
    const hasLiveTools = executedToolResults.some((t) => t.ok || Boolean(t.deniedReason) || Boolean(t.confirmationRequired));
    const hasNav = Boolean(navigationContext.trim());

    let answerText = '';
    let modelLatencyMs = 0;
    let resolvedProviderMode: LlmGenerationResponse['providerMode'] =
      liveMode
        ? intent.shouldSearchMafedRag || intent.shouldCallLiveTools
          ? 'hybrid_rag_tools'
          : 'conversational_general'
        : 'extractive_rag';

    if (liveMode) {
      if (enforceLiveProvider && !cfg.configured) {
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_NOT_CONFIGURED',
          cfg.provider,
          cfg.model,
          cfg.missingRequirements.length > 0 ? cfg.requiredEnvVars : ['KELEME_AI_API_KEY'],
          `Keleme AI provider '${cfg.provider}' is not configured (${cfg.missingRequirements.join(' ') || 'missing credentials'}). Required env vars: ${cfg.requiredEnvVars.join(', ')}.`,
        );
      }

      if (!cfg.configured) {
        const directFallback = this.buildGracefulLocalAssistantResponse({
          prompt,
          callerContext,
          intent,
          ragResult,
          toolResults: executedToolResults,
          navigationContext,
          history: conversationHistory,
          providerLabel: cfg.provider,
        });
        if (directFallback) {
          resolvedProviderMode = directFallback.mode;
          answerText = directFallback.text;
          onStream?.({ type: 'delta', text: answerText });
        } else {
          throw new KelemeProviderUnavailableException(
            'KELEME_PROVIDER_NOT_CONFIGURED',
            cfg.provider,
            cfg.model,
            cfg.missingRequirements.length > 0 ? cfg.requiredEnvVars : ['KELEME_AI_API_KEY'],
            `To unlock full open-ended AI responses, configure KELEME_AI_PROVIDER=google_gemini (recommended model: gemini-2.5-flash) with KELEME_AI_API_KEY, or run a local Ollama model.`,
          );
        }
      } else {
        onStream?.({ type: 'status', stage: 'generating', detail: 'Writing response...' });
        const llmStart = Date.now();
        try {
          answerText = await this.runLiveProviderWithToolLoop({
            prompt,
            callerContext,
            cfg,
            intent,
            ragResult,
            prefetchedTools,
            permittedTools,
            navigationContext,
            history: conversationHistory,
            executedToolResults,
            onStream,
          });
          modelLatencyMs = Date.now() - llmStart;
        } catch (err: any) {
          modelLatencyMs = Date.now() - llmStart;
          if (callerAborted()) throw new KelemeRequestAbortedError();
          const isProviderErr = err instanceof KelemeProviderUnavailableException;
          if (!isProviderErr || enforceLiveProvider) {
            throw err;
          }

          const graceful = this.buildGracefulLocalAssistantResponse({
            prompt,
            callerContext,
            intent,
            ragResult,
            toolResults: executedToolResults,
            navigationContext,
            history: conversationHistory,
            providerLabel: cfg.provider,
            outageMessage: err.message,
          });
          if (graceful) {
            this.logger.warn(
              `External LLM (${cfg.provider}) unavailable (${err.message}); using ${graceful.mode} cleanly.`,
            );
            resolvedProviderMode = graceful.mode;
            answerText = graceful.text;
            onStream?.({ type: 'delta', text: answerText });
          } else {
            throw err;
          }
        }
      }
    } else {
      // Offline / unit-test deterministic execution
      if (hasDocs || hasLiveTools || hasNav) {
        answerText = this.buildOfflineGroundedSynthesis(ragResult, executedToolResults, navigationContext);
        onStream?.({ type: 'delta', text: answerText });
      } else {
        const localGeneral = this.tryBuildConversationalOrMathReply(prompt, callerContext, intent, conversationHistory);
        if (localGeneral) {
          resolvedProviderMode = 'conversational_general';
          answerText = localGeneral;
          onStream?.({ type: 'delta', text: answerText });
        } else {
          const esc = this.llmAdapter.buildEscalationResponse(prompt);
          onStream?.({ type: 'delta', text: esc.answerText });
          return {
            ...esc,
            toolsUsed: this.summarizeToolsUsed(executedToolResults),
            unresolvedNotices: [],
            retrievalLatencyMs,
            toolLatencyMs: Date.now() - toolStart,
            ragCacheHit: Boolean(ragResult.cacheHit),
            intentCategory: intent.primaryIntent,
          };
        }
      }
    }

    const totalToolLatencyMs = executedToolResults.reduce((s, t) => s + (t.latencyMs ?? 0), 0);
    const { citedSources, citedDocumentIds, unresolvedNotices } =
      hasDocs || executedToolResults.some((t) => t.ok)
        ? this.assembleSourcesAndNotices(ragResult, executedToolResults)
        : { citedSources: [], citedDocumentIds: [], unresolvedNotices: [] };

    const primaryConfidence = executedToolResults.some((t) => t.ok)
      ? Math.max(0.92, ragResult.retrievedChunks[0]?.relevanceScore ?? 0)
      : hasDocs
        ? (ragResult.retrievedChunks[0]?.relevanceScore ?? 0.85)
        : 0.9;

    return {
      answerText,
      isEscalatedToOffice: false,
      citedDocumentIds,
      citedSources,
      confidenceScore: primaryConfidence,
      providerMode: resolvedProviderMode,
      providerName: cfg.provider,
      modelName: cfg.model,
      latencyMs: modelLatencyMs || Date.now() - toolStart,
      toolsUsed: this.summarizeToolsUsed(executedToolResults),
      unresolvedNotices,
      retrievalLatencyMs,
      toolLatencyMs: totalToolLatencyMs,
      ragCacheHit: Boolean(ragResult.cacheHit),
      intentCategory: intent.primaryIntent,
    };
  }

  private buildGracefulLocalAssistantResponse(params: {
    prompt: string;
    callerContext: KelemeCallerContext;
    intent: KelemeIntentAnalysis;
    ragResult: RagRetrievalResult;
    toolResults: KelemeToolExecutionResult[];
    navigationContext: string;
    history: KelemeHistoryTurn[];
    providerLabel: string;
    outageMessage?: string;
  }): { mode: LlmGenerationResponse['providerMode']; text: string } | null {
    const { prompt, callerContext, intent, ragResult, toolResults, navigationContext, history, providerLabel } = params;
    const hasDocs = ragResult.hasGroundedContext && ragResult.retrievedChunks.length > 0;
    const hasTool = toolResults.some((t) => t.ok || Boolean(t.deniedReason) || Boolean(t.confirmationRequired));
    const hasNav = Boolean(navigationContext.trim());

    if (hasDocs || hasTool || hasNav) {
      return {
        mode: 'grounded_smis_fallback',
        text: this.buildOfflineGroundedSynthesis(ragResult, toolResults, navigationContext, {
          fallbackReason: `Formatted directly from Mafed Academy's live records and official policies (external AI model ${providerLabel} is currently offline).`,
        }),
      };
    }

    // No canned "AI" replies: without a working model a general question gets an honest
    // "Keleme AI is offline" error the user can retry, never a scripted answer.
    void prompt;
    void callerContext;
    void intent;
    void history;
    return null;
  }

  private tryBuildConversationalOrMathReply(
    prompt: string,
    caller: KelemeCallerContext,
    intent: KelemeIntentAnalysis,
    history: KelemeHistoryTurn[],
  ): string | null {
    const lower = prompt.toLowerCase().trim();

    if (intent.primaryIntent === 'general_conversation') {
      if (/\b(thank(?:s|\s+you)|appreciate)\b/i.test(lower)) {
        return `You're welcome! Let me know anytime if you need help with school information, study questions, writing, coding, or math.`;
      }
      if (/\b(bye|goodbye)\b/i.test(lower)) {
        return `Goodbye! Feel free to come back whenever you need a hand.`;
      }
      if (/\b(who\s+are\s+you|what\s+can\s+you|how\s+can\s+you\s+help|introduce\s+yourself)\b/i.test(lower)) {
        const portalScope = caller.isAnonymous
          ? 'public admissions details, fee policies, campus location, application tracking'
          : 'your own Mafed Academy records, results, schedules, fees, attendance, and school procedures';
        return [
          `Hello! 👋 I'm **Keleme**, Mafed Academy's AI assistant.`,
          ``,
          `I can help you with both everyday tasks and Mafed Academy workflows:`,
          `- **General Q&A & Explanations:** Science, technology, study concepts, step-by-step math, and exam prep`,
          `- **Writing & Communication:** Drafting professional emails, essays, summaries, and translations`,
          `- **Programming Help:** Explaining JavaScript, Python, SQL, debugging code, and writing clean examples`,
          `- **Mafed Academy Assistance:** Answering questions about ${portalScope}`,
          ``,
          `What would you like to explore or work on today?`,
        ].join('\n');
      }
      if (/\bhow\s+are\s+you\b/i.test(lower)) {
        return `I'm doing great and ready to help! 😊 What can I assist you with today — a general question, homework/coding help, writing something, or Mafed Academy information?`;
      }
      return `Hello! 👋 How can I help you today? Feel free to ask anything — from Mafed Academy questions and your school records to writing emails, math, coding, or general topics.`;
    }

    if (intent.primaryIntent === 'mathematical_reasoning') {
      const evaluated = this.evaluateSafeArithmetic(prompt);
      if (evaluated !== null) {
        return `**${evaluated.expression}** = **${evaluated.formatted}**`;
      }
    }

    if (intent.primaryIntent === 'follow_up_conversation' && history.length > 0) {
      const lastAssistant = [...history].reverse().find((t) => t.sender === 'keleme')?.content;
      if (lastAssistant && /\bsummar[iy]/i.test(lower)) {
        const sentences = lastAssistant
          .replace(/[#*_`]/g, '')
          .split(/(?<=[.!?])\s+/)
          .filter((s) => s.trim().length > 10)
          .slice(0, 4);
        if (sentences.length > 0) {
          return `**Summary of my previous response:**\n\n${sentences.map((s) => `- ${s.trim()}`).join('\n')}`;
        }
      }
    }

    return null;
  }

  /**
   * Safe recursive-descent arithmetic evaluator (never uses eval or Function) for direct deterministic math queries.
   */
  private evaluateSafeArithmetic(prompt: string): { expression: string; formatted: string } | null {
    const normalized = prompt
      .toLowerCase()
      .replace(/^(what\s+is|calculate|compute|solve|evaluate)\s+/i, '')
      .replace(/\bmultiplied\s+by\b|\btimes\b|×/g, '*')
      .replace(/\bdivided\s+by\b|\bover\b|÷/g, '/')
      .replace(/\bplus\b/g, '+')
      .replace(/\bminus\b/g, '-')
      .replace(/\bto\s+the\s+power\s+of\b/g, '^')
      .replace(/[?!.,]+$/g, '')
      .trim();

    if (!/^[\d\s+\-*/^().]+$/.test(normalized) || !/\d/.test(normalized)) {
      return null;
    }

    const tokens = normalized.match(/\d+(?:\.\d+)?|[+\-*/^()]/g);
    if (!tokens || tokens.length === 0) return null;

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parsePrimary = (): number => {
      const tok = peek();
      if (tok === '(') {
        consume();
        const val = parseExpr();
        if (peek() !== ')') throw new Error('Unmatched paren');
        consume();
        return val;
      }
      if (tok === '-') {
        consume();
        return -parsePrimary();
      }
      if (tok && /^\d+(?:\.\d+)?$/.test(tok)) {
        consume();
        return Number(tok);
      }
      throw new Error('Unexpected token');
    };

    const parsePow = (): number => {
      const base = parsePrimary();
      if (peek() === '^') {
        consume();
        return Math.pow(base, parsePow());
      }
      return base;
    };

    const parseTerm = (): number => {
      let left = parsePow();
      while (peek() === '*' || peek() === '/') {
        const op = consume();
        const right = parsePow();
        if (op === '/' && right === 0) throw new Error('Div zero');
        left = op === '*' ? left * right : left / right;
      }
      return left;
    };

    const parseExpr = (): number => {
      let left = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = consume();
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    try {
      const value = parseExpr();
      if (pos !== tokens.length || !Number.isFinite(value)) return null;
      const formatted = Number.isInteger(value)
        ? value.toLocaleString('en-US')
        : Number(value.toFixed(6)).toString();
      return { expression: normalized, formatted };
    } catch {
      return null;
    }
  }

  private async runLiveProviderWithToolLoop(params: {
    prompt: string;
    callerContext: KelemeCallerContext;
    cfg: KelemeEffectiveConfig;
    intent: KelemeIntentAnalysis;
    ragResult: RagRetrievalResult;
    prefetchedTools: KelemeToolExecutionResult[];
    permittedTools: KelemeRegisteredTool<any>[];
    navigationContext: string;
    history?: KelemeHistoryTurn[];
    executedToolResults: KelemeToolExecutionResult[];
    onStream?: (ev: KelemeStreamEvent) => void;
  }): Promise<string> {
    const { cfg, prompt, callerContext, intent, ragResult, prefetchedTools, permittedTools, navigationContext, history, executedToolResults, onStream } = params;

    const systemInstruction = this.buildAgentSystemPrompt(callerContext, intent);
    const currentTurnPrompt = this.buildAgentUserPrompt({
      prompt,
      intent,
      ragText: ragResult.assembledContextText,
      prefetchedTools,
      navigationContext,
    });
    const cleanHistory = (history ?? []).slice(-14).filter((t) => Boolean(t?.content?.trim()));
    const temperature = intent.shouldCallLiveTools || intent.shouldSearchMafedRag ? 0.2 : 0.5;

    if (cfg.provider === 'google_gemini') {
      return this.executeGeminiToolLoop({
        systemInstruction,
        history: cleanHistory,
        currentUserPrompt: currentTurnPrompt,
        permittedTools,
        caller: callerContext,
        cfg,
        temperature,
        executedToolResults,
        onStream,
      });
    }
    if (cfg.provider === 'openai_compatible') {
      return this.executeOpenAiToolLoop({
        systemPrompt: systemInstruction,
        history: cleanHistory,
        currentUserPrompt: currentTurnPrompt,
        permittedTools,
        caller: callerContext,
        cfg,
        temperature,
        executedToolResults,
        onStream,
      });
    }
    return this.executeOllamaToolLoop({
      systemPrompt: systemInstruction,
      history: cleanHistory,
      currentUserPrompt: currentTurnPrompt,
      permittedTools,
      caller: callerContext,
      cfg,
      temperature,
      executedToolResults,
      onStream,
    });
  }

  private async executeGeminiToolLoop(params: {
    systemInstruction: string;
    history: KelemeHistoryTurn[];
    currentUserPrompt: string;
    permittedTools: KelemeRegisteredTool<any>[];
    caller: KelemeCallerContext;
    cfg: KelemeEffectiveConfig;
    temperature: number;
    executedToolResults: KelemeToolExecutionResult[];
    onStream?: (ev: KelemeStreamEvent) => void;
  }): Promise<string> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_NOT_CONFIGURED',
        'google_gemini',
        params.cfg.model,
        ['KELEME_AI_API_KEY'],
        'Missing KELEME_AI_API_KEY.',
      );
    }

    const { cfg, systemInstruction, history, currentUserPrompt, permittedTools, caller, temperature, executedToolResults, onStream } = params;
    const baseModelUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}`;
    const contents: any[] = [
      ...history.map((h) => ({
        role: h.sender === 'user' ? 'user' : 'model',
        parts: [{ text: h.content }],
      })),
      { role: 'user', parts: [{ text: currentUserPrompt }] },
    ];
    const functionDeclarations = permittedTools.slice(0, MAX_MODEL_TOOLS).map((t) => ({
      name: t.name,
      description: t.description.slice(0, 220),
      parameters: t.jsonSchema,
    }));

    for (let round = 0; round < 3; round++) {
      const canOfferTools = functionDeclarations.length > 0 && round < 2;
      const shouldStreamDirectly = Boolean(onStream);
      const endpoint = shouldStreamDirectly
        ? `${baseModelUrl}:streamGenerateContent?alt=sse`
        : `${baseModelUrl}:generateContent`;

      const payload: any = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature, maxOutputTokens: 8192 },
      };
      if (canOfferTools) {
        payload.tools = [{ functionDeclarations }];
      }

      const data = await this.fetchGeminiWithOptionalStream(
        endpoint,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(payload),
        },
        cfg.model,
        onStream,
      );

      const candidateParts = data.parts ?? [];
      const fnCalls = candidateParts.filter((p: any) => p?.functionCall?.name);

      if (fnCalls.length === 0 && data.streamedText) {
        let fullText = data.streamedText;
        if (data.finishReason === 'MAX_TOKENS') {
          const cont = await this.continueGeminiResponse(baseModelUrl, apiKey, systemInstruction, contents, fullText, temperature, cfg.model, onStream);
          if (cont) fullText += cont;
        }
        return fullText.trim();
      }

      if (fnCalls.length === 0) {
        let text = candidateParts.map((p: any) => p?.text || '').join('\n').trim();
        if (!text) {
          throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'google_gemini', cfg.model, [], 'Gemini returned no content.');
        }
        onStream?.({ type: 'delta', text });
        if (data.finishReason === 'MAX_TOKENS') {
          const cont = await this.continueGeminiResponse(baseModelUrl, apiKey, systemInstruction, contents, text, temperature, cfg.model, onStream);
          if (cont) text += cont;
        }
        return text.trim();
      }

      contents.push({ role: 'model', parts: candidateParts });
      onStream?.({ type: 'status', stage: 'calling_tools', detail: `Looking up ${fnCalls.length} school record(s)...` });

      const results = await this.toolRegistry.executeToolCalls(
        fnCalls.map((p: any) => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} })),
        caller,
      );
      for (const r of results) {
        executedToolResults.push(r);
        onStream?.({ type: 'tool', toolName: r.toolName, ok: r.ok, scope: r.scope, sourceLabel: r.sourceLabel, observedAt: r.observedAt });
      }

      contents.push({
        role: 'user',
        parts: results.map((r) => ({
          functionResponse: {
            name: r.toolName,
            response: { result: r },
          },
        })),
      });
    }

    throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'google_gemini', cfg.model, [], 'AI processing exceeded maximum tool rounds.');
  }

  private async continueGeminiResponse(
    baseModelUrl: string,
    apiKey: string,
    systemInstruction: string,
    contents: any[],
    partialText: string,
    temperature: number,
    model: string,
    onStream?: (ev: KelemeStreamEvent) => void,
  ): Promise<string> {
    try {
      const nextContents = [
        ...contents,
        { role: 'model', parts: [{ text: partialText }] },
        { role: 'user', parts: [{ text: 'Continue seamlessly from where you stopped without repeating previous lines.' }] },
      ];
      const data = await this.fetchGeminiWithOptionalStream(
        onStream ? `${baseModelUrl}:streamGenerateContent?alt=sse` : `${baseModelUrl}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: nextContents,
            generationConfig: { temperature, maxOutputTokens: 4096 },
          }),
        },
        model,
        onStream,
      );
      if (data.streamedText) return `\n${data.streamedText}`;
      const extra = (data.parts ?? []).map((p: any) => p?.text || '').join('\n');
      if (extra) {
        onStream?.({ type: 'delta', text: `\n${extra}` });
        return `\n${extra}`;
      }
      return '';
    } catch {
      return '';
    }
  }

  private async fetchGeminiWithOptionalStream(
    url: string,
    init: RequestInit,
    model: string,
    onStream?: (ev: KelemeStreamEvent) => void,
  ): Promise<{ streamedText?: string; parts?: any[]; finishReason?: string }> {
    let lastStatus = 0;
    let lastBody = '';
    let streamedAny = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { ...init, signal: providerSignal(75000) });
        if (!res.ok) {
          lastStatus = res.status;
          lastBody = await res.text().catch(() => '');
          if ((res.status === 429 || res.status >= 500) && attempt === 0) {
            // Rate limits are per minute: wait as long as Gemini asks (RetryInfo), capped so the chat never hangs.
            const waitMs = geminiRetryDelayMs(res.status, lastBody);
            if (res.status === 429) onStream?.({ type: 'status', stage: 'generating', detail: 'The AI service is busy, retrying...' });
            await new Promise((r) => setTimeout(r, waitMs));
            if (callerAborted()) throw new KelemeRequestAbortedError();
            continue;
          }
          break;
        }

        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/event-stream') && res.body) {
          let accumulated = '';
          let finishReason: string | undefined;
          const collectedParts: any[] = [];
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';
            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const raw = line.slice(5).trim();
              if (!raw || raw === '[DONE]') continue;
              try {
                const parsed = JSON.parse(raw);
                const cand = parsed?.candidates?.[0];
                if (cand?.finishReason) finishReason = cand.finishReason;
                const frameParts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
                for (const p of frameParts) {
                  collectedParts.push(p);
                  if (typeof p?.text === 'string' && p.text.length > 0) {
                    accumulated += p.text;
                    streamedAny = true;
                    onStream?.({ type: 'delta', text: p.text });
                  }
                }
              } catch {
                // Skip partial frame
              }
            }
          }
          return { streamedText: accumulated, parts: collectedParts, finishReason };
        }

        const data = (await res.json()) as any;
        const cand = data?.candidates?.[0];
        return {
          parts: cand?.content?.parts ?? [],
          finishReason: cand?.finishReason,
        };
      } catch (err: any) {
        if (callerAborted()) throw new KelemeRequestAbortedError();
        if (attempt === 0 && !streamedAny) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'google_gemini',
          model,
          [],
          `google_gemini API request failed: ${err?.message || 'network timeout'}.`,
        );
      }
    }

    throw new KelemeProviderUnavailableException(
      'KELEME_PROVIDER_UNAVAILABLE',
      'google_gemini',
      model,
      lastStatus === 401 || lastStatus === 403 ? ['KELEME_AI_API_KEY'] : [],
      `google_gemini API returned HTTP ${lastStatus} for model '${model}'${lastBody ? `: ${lastBody.slice(0, 180)}` : ''}.`,
    );
  }

  private async executeOpenAiToolLoop(params: {
    systemPrompt: string;
    history: KelemeHistoryTurn[];
    currentUserPrompt: string;
    permittedTools: KelemeRegisteredTool<any>[];
    caller: KelemeCallerContext;
    cfg: KelemeEffectiveConfig;
    temperature: number;
    executedToolResults: KelemeToolExecutionResult[];
    onStream?: (ev: KelemeStreamEvent) => void;
  }): Promise<string> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_NOT_CONFIGURED',
        'openai_compatible',
        params.cfg.model,
        ['KELEME_AI_API_KEY'],
        'Missing KELEME_AI_API_KEY.',
      );
    }

    const { cfg, systemPrompt, history, currentUserPrompt, permittedTools, caller, temperature, executedToolResults, onStream } = params;
    const base = cfg.openaiBaseUrl.replace(/\/$/, '');
    const messages: any[] = [
      { role: 'system', content: systemPrompt },
      ...history.map((h) => ({
        role: h.sender === 'user' ? 'user' : 'assistant',
        content: h.content,
      })),
      { role: 'user', content: currentUserPrompt },
    ];
    const tools = permittedTools.slice(0, MAX_MODEL_TOOLS).map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description.slice(0, 220), parameters: t.jsonSchema },
    }));

    for (let round = 0; round < 3; round++) {
      const canOfferTools = tools.length > 0 && round < 2;
      // Stream every round, also when tools are offered: text deltas go straight to the caller
      // while tool-call fragments are assembled and run once the round ends.
      const shouldStream = Boolean(onStream);
      const res = await this.fetchRawWithRetry(
        `${base}/chat/completions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: cfg.model,
            temperature,
            max_tokens: 8192,
            stream: shouldStream,
            messages,
            ...(canOfferTools ? { tools, tool_choice: 'auto' } : {}),
          }),
        },
        'openai_compatible',
        cfg.model,
      );

      let choiceMsg: any;
      let toolCalls: any[] = [];
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/event-stream') && res.body) {
        let fullText = '';
        const partialCalls = new Map<number, { id?: string; name: string; arguments: string }>();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === '[DONE]') continue;
            let chunk: any;
            try {
              chunk = JSON.parse(raw);
            } catch {
              continue; // partial frame
            }
            const delta = chunk?.choices?.[0]?.delta ?? {};
            if (typeof delta.content === 'string' && delta.content.length > 0) {
              fullText += delta.content;
              onStream?.({ type: 'delta', text: delta.content });
            }
            for (const tc of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
              const idx = Number.isInteger(tc?.index) ? tc.index : partialCalls.size;
              const cur = partialCalls.get(idx) ?? { name: '', arguments: '' };
              if (tc?.id) cur.id = tc.id;
              if (tc?.function?.name) cur.name += tc.function.name;
              if (tc?.function?.arguments) cur.arguments += tc.function.arguments;
              partialCalls.set(idx, cur);
            }
          }
        }
        if (partialCalls.size === 0) {
          if (!fullText.trim()) {
            throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'openai_compatible', cfg.model, [], 'OpenAI-compatible provider returned empty text.');
          }
          return fullText.trim();
        }
        toolCalls = [...partialCalls.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([i, c]) => ({ id: c.id || `call_${round}_${i}`, type: 'function', function: { name: c.name, arguments: c.arguments || '{}' } }));
        choiceMsg = { role: 'assistant', content: fullText || null, tool_calls: toolCalls };
      } else {
        const data = (await res.json()) as any;
        choiceMsg = data?.choices?.[0]?.message;
        toolCalls = Array.isArray(choiceMsg?.tool_calls) ? choiceMsg.tool_calls : [];
        if (toolCalls.length === 0) {
          const text = String(choiceMsg?.content || '').trim();
          if (!text) {
            throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'openai_compatible', cfg.model, [], 'OpenAI-compatible provider returned empty text.');
          }
          onStream?.({ type: 'delta', text });
          return text;
        }
      }

      messages.push(choiceMsg);
      onStream?.({ type: 'status', stage: 'calling_tools', detail: `Checking ${toolCalls.length} school record(s)...` });

      const calls = toolCalls.map((tc: any) => {
        let parsedArgs: any = {};
        try {
          parsedArgs = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments || '{}') : tc.function?.arguments || {};
        } catch {
          parsedArgs = {};
        }
        return { name: String(tc.function?.name || ''), args: parsedArgs, id: tc.id };
      });

      const results = await this.toolRegistry.executeToolCalls(
        calls.map((c: any) => ({ name: c.name, args: c.args })),
        caller,
      );

      for (let i = 0; i < results.length; i++) {
        const r = results[i]!;
        executedToolResults.push(r);
        onStream?.({ type: 'tool', toolName: r.toolName, ok: r.ok, scope: r.scope, sourceLabel: r.sourceLabel, observedAt: r.observedAt });
        messages.push({
          role: 'tool',
          tool_call_id: calls[i]?.id || `${r.toolName}-${i}`,
          content: JSON.stringify(r),
        });
      }
    }

    throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'openai_compatible', cfg.model, [], 'AI processing exceeded maximum tool rounds.');
  }

  private async executeOllamaToolLoop(params: {
    systemPrompt: string;
    history: KelemeHistoryTurn[];
    currentUserPrompt: string;
    permittedTools: KelemeRegisteredTool<any>[];
    caller: KelemeCallerContext;
    cfg: KelemeEffectiveConfig;
    temperature: number;
    executedToolResults: KelemeToolExecutionResult[];
    onStream?: (ev: KelemeStreamEvent) => void;
  }): Promise<string> {
    const { cfg, systemPrompt, history, currentUserPrompt, permittedTools, caller, temperature, executedToolResults, onStream } = params;
    const endpoint = cfg.localEndpoint.replace(/\/$/, '');
    const messages: any[] = [
      { role: 'system', content: systemPrompt },
      ...history.map((h) => ({
        role: h.sender === 'user' ? 'user' : 'assistant',
        content: h.content,
      })),
      { role: 'user', content: currentUserPrompt },
    ];
    const tools = permittedTools.slice(0, MAX_MODEL_TOOLS).map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description.slice(0, 220), parameters: t.jsonSchema },
    }));

    const callOllama = async (withTools: boolean, stream: boolean) =>
      fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: providerSignal(75000),
        body: JSON.stringify({
          model: cfg.model,
          stream,
          options: { temperature, num_predict: 4096 },
          messages,
          ...(withTools && tools.length > 0 ? { tools } : {}),
        }),
      });

    try {
      for (let round = 0; round < 2; round++) {
        const useTools = round === 0 && executedToolResults.length === 0 && tools.length > 0;
        const streamMode = Boolean(onStream);
        let res = await callOllama(useTools, streamMode);
        if (res.status === 400 && useTools) {
          res = await callOllama(false, Boolean(onStream));
        }
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          throw new KelemeProviderUnavailableException(
            'KELEME_PROVIDER_UNAVAILABLE',
            'local_ollama',
            cfg.model,
            ['KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_LOCAL_ENDPOINT'],
            `Local Ollama at ${endpoint} returned HTTP ${res.status}${body ? `: ${body.slice(0, 180)}` : ''}.`,
          );
        }

        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        let streamedToolCalls: any[] = [];
        let streamedText = '';
        if ((ct.includes('ndjson') || ct.includes('text/event-stream')) && res.body) {
          let fullText = '';
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split(/\r?\n/);
            buf = lines.pop() ?? '';
            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const chunk = JSON.parse(line);
                if (Array.isArray(chunk?.message?.tool_calls)) streamedToolCalls.push(...chunk.message.tool_calls);
                const tok = chunk?.message?.content ?? chunk?.response;
                if (typeof tok === 'string' && tok.length > 0) {
                  fullText += tok;
                  onStream?.({ type: 'delta', text: tok });
                }
              } catch {
                // Ignore partial line
              }
            }
          }
          if (streamedToolCalls.length === 0) {
            if (!fullText.trim()) {
              throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'local_ollama', cfg.model, [], 'Local Ollama returned empty completion.');
            }
            return fullText.trim();
          }
          streamedText = fullText;
        }

        const data: { message?: { role?: string; content?: string; tool_calls?: any[] }; response?: string } =
          streamedToolCalls.length > 0
            ? { message: { role: 'assistant', content: streamedText, tool_calls: streamedToolCalls } }
            : ((await res.json()) as any);
        const toolCalls = Array.isArray(data?.message?.tool_calls) ? data.message!.tool_calls : [];

        if (toolCalls.length === 0) {
          const text = data?.message?.content?.trim() || data?.response?.trim() || '';
          if (!text) {
            throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'local_ollama', cfg.model, [], 'Local Ollama returned empty completion.');
          }
          onStream?.({ type: 'delta', text });
          return text;
        }

        messages.push(data.message);
        const results = await this.toolRegistry.executeToolCalls(
          toolCalls.map((tc: any) => ({ name: String(tc.function?.name || ''), args: tc.function?.arguments ?? {} })),
          caller,
        );
        for (const r of results) {
          executedToolResults.push(r);
          onStream?.({ type: 'tool', toolName: r.toolName, ok: r.ok, scope: r.scope, sourceLabel: r.sourceLabel, observedAt: r.observedAt });
          messages.push({ role: 'tool', content: JSON.stringify(r) });
        }
      }
      throw new KelemeProviderUnavailableException('KELEME_PROVIDER_UNAVAILABLE', 'local_ollama', cfg.model, [], 'Ollama tool loop exhausted.');
    } catch (err: any) {
      if (err instanceof KelemeProviderUnavailableException) throw err;
      if (callerAborted()) throw new KelemeRequestAbortedError();
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_UNAVAILABLE',
        'local_ollama',
        cfg.model,
        ['KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_LOCAL_ENDPOINT', 'KELEME_AI_API_KEY'],
        `Local Ollama AI provider at ${endpoint} is unreachable (${err?.message || 'connection refused'}).`,
      );
    }
  }

  private async fetchRawWithRetry(url: string, init: RequestInit, provider: string, model: string): Promise<Response> {
    let lastStatus = 0;
    let lastBody = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { ...init, signal: providerSignal(75000) });
        if (res.ok) return res;
        lastStatus = res.status;
        lastBody = await res.text().catch(() => '');
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        break;
      } catch (err: any) {
        if (callerAborted()) throw new KelemeRequestAbortedError();
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          provider,
          model,
          [],
          `${provider} API request failed: ${err?.message || 'network timeout'}.`,
        );
      }
    }

    throw new KelemeProviderUnavailableException(
      'KELEME_PROVIDER_UNAVAILABLE',
      provider,
      model,
      lastStatus === 401 || lastStatus === 403 ? ['KELEME_AI_API_KEY'] : [],
      `${provider} API returned HTTP ${lastStatus} for model '${model}'${lastBody ? `: ${lastBody.slice(0, 180)}` : ''}.`,
    );
  }

  private inferPreferredCollections(prompt: string): string[] {
    const out = new Set<string>();
    for (const rule of COLLECTION_ROUTING) {
      if (rule.pattern.test(prompt)) {
        for (const c of rule.collections) out.add(c);
      }
    }
    return Array.from(out);
  }

  private buildAgentSystemPrompt(caller: KelemeCallerContext, intent: KelemeIntentAnalysis): string {
    const activeRoles = caller.roles?.length ? caller.roles.join(', ') : caller.actorCode;
    return [
      `You are Keleme, a capable, intelligent, conversational AI assistant for Mafed Academy (Bole Bulbula Campus, Addis Ababa, Ethiopia; email: mafedacademyteam@gmail.com).`,
      `Current session scope: primary=${caller.actorCode}, activeRoles=[${activeRoles}], signedIn=${!caller.isAnonymous}.`,
      `Detected conversational mode: ${intent.primaryIntent}.`,
      `COMMUNICATION STYLE:`,
      `- Talk naturally, clearly, and helpfully — just like ChatGPT/Gemini/Claude.`,
      `- Answer ordinary greetings, general knowledge, coding, mathematics, writing, brainstorming, and follow-ups ("that", "it", "explain more", "summarize") directly using your full knowledge without forcing school content into unrelated topics.`,
      `- Format clearly with clean Markdown: headings, bullet lists, comparison tables, code blocks with language tags (for programming questions), math expressions, and natural emojis when helpful.`,
      `- Match length to what the user asks for — brief and warm for greetings, detailed and thorough for complex technical, writing, analytical, or academic topics. Ask brief clarifying questions when genuinely helpful.`,
      `- NEVER start answers with robotic formulas like "According to the Mafed Academy knowledge base", and NEVER expose internal engineering jargon ("Read-Only RAG", "embedding retrieval", "vector search", "agent orchestration", "internal tool execution", "database query", "API routing") unless the user specifically asks how Keleme works under the hood.`,
      `MAFED ACADEMY ACCURACY & SAFETY:`,
      `- When answering Mafed Academy questions or inspecting user records, ground institutional rules in supplied policy excerpts and use authorized live system results for real-time statuses/balances/grades.`,
      `- You have tools that read this user's authorized live Mafed Academy records. Whenever a question depends on current data (grades, courses, results, fees, payments, applications, students, staff, approvals, timetables), call the relevant tool first instead of answering from memory; call more than one if needed. If no tool covers the question or a tool returns an error or no data, say so plainly — never fill the gap with invented numbers, names or statuses, and never say an action succeeded unless the tool result confirms it.`,
      `- Assessment policy: Mafed Academy uses ONLY Test, Assignment, and Final Examination (/60) — no mid-examination, no letter grades (A/B/C), and no subject ranks. Show semester overall rank only from published Registrar results.`,
      `- Promotion policy (state it exactly when asked how students pass, are promoted or repeat): ${PROMOTION_POLICY_TEXT}`,
      `- Finance policy: Application/registration fees apply ONLY to new applicants. Flag any registration-fee invoice on an already enrolled student for Finance review.`,
      `- Security: Never invent personal student, fee, or staff records; never access or confirm another person's private data; never disclose passwords, OTPs, activation tokens, API keys, or DB credentials; never execute unauthorized approvals or mark changes; confirm consequential utility actions first.`,
    ].join('\n');
  }

  private buildAgentUserPrompt(params: {
    prompt: string;
    intent: KelemeIntentAnalysis;
    ragText: string;
    prefetchedTools: KelemeToolExecutionResult[];
    navigationContext: string;
  }): string {
    if (!params.ragText.trim() && params.prefetchedTools.length === 0 && !params.navigationContext.trim()) {
      return params.prompt.trim();
    }

    const sections: string[] = [];
    if (params.ragText.trim()) {
      sections.push(`Mafed Academy Reference Context:\n${params.ragText.trim()}`);
    }
    if (params.prefetchedTools.length > 0) {
      const formattedTools = params.prefetchedTools
        .map((t) => `[Account Record · ${t.sourceLabel} | Scope: ${t.scope} | As of: ${t.observedAt}]\n${JSON.stringify(t)}`)
        .join('\n\n');
      sections.push(`Authorized Account & School System Records:\n${formattedTools}`);
    }
    if (params.navigationContext.trim()) {
      sections.push(`Relevant School Portal Links & Campus Info:\n${params.navigationContext.trim()}`);
    }
    sections.push(`User Message:\n${params.prompt.trim()}`);
    return sections.join('\n\n');
  }

  private buildOfflineGroundedSynthesis(
    ragResult: RagRetrievalResult,
    toolResults: KelemeToolExecutionResult[],
    navigationContext: string,
    options: { fallbackReason?: string } = {},
  ): string {
    const sections: string[] = [];
    const okTools = toolResults.filter((t) => t.ok);
    const deniedOrErrorTools = toolResults.filter((t) => !t.ok);

    if (okTools.length > 0) {
      sections.push(
        okTools
          .map((t) => {
            const note = t.unresolved ? `\n  *Note:* ${t.unresolved}` : '';
            return `- **${t.sourceLabel}** (${t.scope}): ${t.summary}${note}`;
          })
          .join('\n'),
      );
    }

    if (ragResult.hasGroundedContext && ragResult.retrievedChunks.length > 0) {
      sections.push(
        ragResult.retrievedChunks
          .map((chunk) => {
            const heading = chunk.sectionHeading || chunk.documentTitle;
            return `### ${heading}\n${chunk.contentText}`;
          })
          .join('\n\n'),
      );
    }

    if (deniedOrErrorTools.length > 0) {
      sections.push(deniedOrErrorTools.map((t) => `- ${t.summary}`).join('\n'));
    }

    if (navigationContext.trim()) {
      sections.push(`### School Links & Campus Contact\n${navigationContext.trim()}`);
    }

    if (options.fallbackReason) {
      sections.push(`_${options.fallbackReason}_`);
    }

    return sections.join('\n\n').trim();
  }

  private summarizeToolsUsed(toolResults: KelemeToolExecutionResult[]) {
    return toolResults.map((t) => ({
      toolName: t.toolName,
      ok: t.ok,
      sourceLabel: t.sourceLabel,
      office: t.office,
      scope: t.scope,
      observedAt: t.observedAt,
      latencyMs: t.latencyMs,
      confirmationRequired: t.confirmationRequired,
    }));
  }

  private assembleSourcesAndNotices(
    ragResult: RagRetrievalResult,
    toolResults: KelemeToolExecutionResult[],
  ): { citedSources: AuthorizedApiSource[]; citedDocumentIds: string[]; unresolvedNotices: string[] } {
    const citedSources: AuthorizedApiSource[] = [
      ...ragResult.retrievedChunks.map((c) => ({
        documentId: c.documentId,
        documentTitle: `${c.documentTitle}${c.sectionHeading ? ` — ${c.sectionHeading}` : ''}`,
        sourceOffice: c.sourceOffice,
        chunkIndex: c.chunkIndex,
        relevanceScore: c.relevanceScore,
        kind: 'knowledge_document' as const,
      })),
      ...toolResults
        .filter((t) => t.ok)
        .map((t) => ({
          documentId: `api:${t.toolName}`,
          documentTitle: `${t.sourceLabel} (${t.observedAt.slice(0, 19).replace('T', ' ')}Z)`,
          sourceOffice: t.office,
          kind: 'authorized_api' as const,
        })),
    ];

    const unresolvedSet = new Set<string>();
    for (const c of ragResult.retrievedChunks) {
      if (c.conflictFlag || c.unresolvedDecisionId) {
        unresolvedSet.add(`Policy item flagged unresolved (${c.unresolvedDecisionId || c.documentTitle}); verify with ${c.sourceOffice} Office.`);
      }
    }
    for (const t of toolResults) {
      if (t.unresolved) unresolvedSet.add(t.unresolved);
    }

    return {
      citedSources,
      citedDocumentIds: ragResult.citedDocumentIds,
      unresolvedNotices: Array.from(unresolvedSet),
    };
  }
}
