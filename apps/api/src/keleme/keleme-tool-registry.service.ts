import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { StudentAcademicResultsService } from '../portals/student-academic-results.service.js';
import { TeacherOpsService } from '../academic-ops/teacher-ops.service.js';
import { LeadershipOpsService } from '../academic-ops/leadership-ops.service.js';
import { InstitutionalMetricsService } from '../reports/institutional-metrics.service.js';
import { SystemHealthService } from '../health/system-health.service.js';
import { InstitutionalRequestService } from '../communications/institutional-request.service.js';
import { KelemeContextResolverService } from './keleme-context-resolver.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';
import type { KelemeRegisteredTool, KelemeToolExecutionResult } from './keleme-tools.types.js';
import { buildAcademicStudentTools } from './tools/academic-student-tools.js';
import { buildOperationsFinanceHrTools } from './tools/operations-finance-hr-tools.js';
import { buildRegistrarTools } from './tools/registrar-tools.js';

@Injectable()
export class KelemeToolRegistryService {
  private readonly logger = new Logger(KelemeToolRegistryService.name);
  private readonly tools = new Map<string, KelemeRegisteredTool<any>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly contextResolver: KelemeContextResolverService,
    @Optional() private readonly studentResults?: StudentAcademicResultsService,
    @Optional() private readonly teacherOps?: TeacherOpsService,
    @Optional() private readonly leadershipOps?: LeadershipOpsService,
    @Optional() private readonly metricsService?: InstitutionalMetricsService,
    @Optional() private readonly systemHealth?: SystemHealthService,
    @Optional() private readonly requestService?: InstitutionalRequestService,
    @Optional() private readonly cache?: KelemeCacheService,
  ) {
    const allTools = [
      ...buildAcademicStudentTools({
        prisma: this.prisma,
        studentResults: this.studentResults,
        teacherOps: this.teacherOps,
        leadershipOps: this.leadershipOps,
        contextResolver: this.contextResolver,
      }),
      ...buildOperationsFinanceHrTools({
        prisma: this.prisma,
        metricsService: this.metricsService,
        systemHealth: this.systemHealth,
        requestService: this.requestService,
        cache: this.cache,
      }),
      ...buildRegistrarTools({ prisma: this.prisma }),
    ];

    for (const tool of allTools) {
      this.tools.set(tool.name, tool);
    }
  }

  /**
   * Return strictly the allowlisted tools authorized for this verified caller session.
   */
  listPermittedTools(caller: KelemeCallerContext): KelemeRegisteredTool<any>[] {
    const roleSet = new Set<string>([String(caller.actorCode), ...(caller.roles ?? [])].filter(Boolean));
    const isAnon = Boolean(caller.isAnonymous && caller.actorCode === 'ACT-PUBLIC');

    return Array.from(this.tools.values()).filter((tool) => {
      if (tool.allowedActors === 'PUBLIC_AND_ALL') return true;
      if (isAnon || !caller.userId) return false;
      if (tool.allowedActors === 'ALL_AUTHENTICATED') return true;
      return tool.allowedActors.some((actor) => roleSet.has(actor));
    });
  }

  isToolPermittedForCaller(toolName: string, caller: KelemeCallerContext): boolean {
    return this.listPermittedTools(caller).some((t) => t.name === toolName);
  }

  /**
   * Deterministically select relevant read-only tools for fallback orchestration or keyword pre-hydration.
   */
  selectRelevantToolsForPrompt(
    prompt: string,
    caller: KelemeCallerContext,
    maxTools = 3,
  ): Array<{ tool: KelemeRegisteredTool<any>; args: Record<string, unknown> }> {
    const clean = String(prompt || '').toLowerCase();
    const permitted = this.listPermittedTools(caller);

    const scored: Array<{ tool: KelemeRegisteredTool<any>; score: number }> = [];
    for (const tool of permitted) {
      // Only select write tools automatically when explicitly triggered by clear command phrase (still confirmation-gated)
      let hits = 0;
      for (const kw of tool.triggerKeywords) {
        if (clean.includes(kw.toLowerCase())) {
          hits += kw.split(/\s+/).length >= 2 ? 2 : 1;
        }
      }
      if (hits > 0) {
        scored.push({ tool, score: hits + (tool.mode === 'read' ? 0.5 : 0) });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const chosen = scored.slice(0, maxTools);

    return chosen.map(({ tool }) => ({
      tool,
      args: this.extractSafeArgsFromPrompt(prompt, tool.name),
    }));
  }

  /**
   * Execute a single allowlisted tool with server-side RBAC, Zod validation, and timeout protection.
   */
  async executeTool(
    toolName: string,
    rawArgs: unknown,
    caller: KelemeCallerContext,
  ): Promise<KelemeToolExecutionResult> {
    const start = Date.now();
    const tool = this.tools.get(toolName);
    if (!tool) {
      return {
        toolName,
        ok: false,
        sourceLabel: 'Server Tool Allowlist',
        office: 'MAFED AI Security',
        observedAt: new Date().toISOString(),
        scope: 'Rejected',
        summary: `Unknown or unpermitted tool '${toolName}' is not in the server allowlist.`,
        deniedReason: 'TOOL_NOT_ALLOWLISTED',
        latencyMs: Date.now() - start,
      };
    }

    if (!this.isToolPermittedForCaller(toolName, caller)) {
      this.logger.warn(`RBAC blocked tool '${toolName}' for actor=${caller.actorCode} user=${caller.userId || 'anon'}`);
      return {
        toolName,
        ok: false,
        sourceLabel: 'RBAC Tool Guard',
        office: 'MAFED AI Security',
        observedAt: new Date().toISOString(),
        scope: 'Forbidden',
        summary: `Your role (${caller.actorCode}) is not authorized to invoke '${toolName}'.`,
        deniedReason: 'RBAC_TOOL_FORBIDDEN',
        latencyMs: Date.now() - start,
      };
    }

    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return {
        toolName,
        ok: false,
        sourceLabel: 'Tool Input Validator',
        office: 'MAFED AI Validation',
        observedAt: new Date().toISOString(),
        scope: 'InvalidArguments',
        summary: `Invalid tool parameters: ${parsed.error.issues.map((i: { message: string }) => i.message).join('; ')}`,
        error: 'INVALID_TOOL_ARGUMENTS',
        latencyMs: Date.now() - start,
      };
    }

    try {
      const execPromise = tool.execute(parsed.data, caller);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Tool execution timed out')), 4500),
      );
      const res = await Promise.race([execPromise, timeoutPromise]);
      return {
        toolName,
        ...res,
        latencyMs: Date.now() - start,
      };
    } catch (err: any) {
      this.logger.warn(`Tool '${toolName}' failed: ${err?.message || err}`);
      return {
        toolName,
        ok: false,
        sourceLabel: tool.name,
        office: 'MAFED Backend API',
        observedAt: new Date().toISOString(),
        scope: 'ToolError',
        summary: `Unable to retrieve live data from ${tool.name}: ${err?.message || 'database or service error'}.`,
        error: 'TOOL_EXECUTION_ERROR',
        latencyMs: Date.now() - start,
      };
    }
  }

  /**
   * Execute multiple tool calls concurrently, with read tools safely parallelized.
   */
  async executeToolCalls(
    calls: Array<{ name: string; args: unknown }>,
    caller: KelemeCallerContext,
  ): Promise<KelemeToolExecutionResult[]> {
    const bounded = calls.slice(0, 4);
    return Promise.all(bounded.map((c) => this.executeTool(c.name, c.args, caller)));
  }

  private extractSafeArgsFromPrompt(prompt: string, toolName: string): Record<string, unknown> {
    const clean = String(prompt || '');
    if (toolName === 'get_published_semester_results') {
      if (/\bsemester\s*1\b|\bfirst\s+semester\b|\bs1\b/i.test(clean)) return { semester: '1' };
      if (/\bsemester\s*2\b|\bsecond\s+semester\b|\bs2\b/i.test(clean)) return { semester: '2' };
    }
    if (toolName === 'track_my_admission_application') {
      const appMatch = clean.match(/\b(APP-[A-Z0-9-]{4,30})\b/i);
      if (appMatch) return { applicationNumber: appMatch[1]!.toUpperCase() };
    }
    if (toolName === 'mark_notifications_read') {
      const explicitConfirm = /\b(confirm|yes|please\s+mark|mark\s+my\s+notifications\s+read)\b/i.test(clean);
      return { confirmed: explicitConfirm };
    }
    return {};
  }
}
