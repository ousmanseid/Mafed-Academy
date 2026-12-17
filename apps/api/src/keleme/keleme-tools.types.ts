import { ActorCode } from '@mafed/shared';
import { z } from 'zod';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';

export type KelemeToolMode = 'read' | 'write';

export interface KelemeJsonSchema {
  type: 'object';
  properties: Record<string, { type: string; description: string; enum?: string[] }>;
  required?: string[];
}

export interface KelemeToolExecutionResult {
  toolName: string;
  ok: boolean;
  sourceLabel: string;
  office: string;
  observedAt: string;
  scope: string;
  summary: string;
  data?: unknown;
  unresolved?: string;
  error?: string;
  deniedReason?: string;
  confirmationRequired?: boolean;
  latencyMs?: number;
}

export interface KelemeRegisteredTool<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  category:
    | 'identity'
    | 'admissions'
    | 'student'
    | 'guardian'
    | 'academics'
    | 'results'
    | 'finance'
    | 'hr'
    | 'administration'
    | 'analytics'
    | 'system';
  mode: KelemeToolMode;
  requiresConfirmation?: boolean;
  allowedActors: ReadonlyArray<string> | 'ALL_AUTHENTICATED' | 'PUBLIC_AND_ALL';
  inputSchema: TSchema;
  jsonSchema: KelemeJsonSchema;
  /** Keywords aiding deterministic routing when an LLM lacks native function calling */
  triggerKeywords: string[];
  execute: (
    args: z.infer<TSchema>,
    caller: KelemeCallerContext,
  ) => Promise<Omit<KelemeToolExecutionResult, 'toolName' | 'latencyMs'>>;
}

export const STAFF_LEADERSHIP_ACTORS: ReadonlyArray<string> = [
  ActorCode.ACT_01,
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
  ActorCode.ACT_08,
  ActorCode.ACT_09,
  ActorCode.ACT_10,
  ActorCode.ACT_14,
  ActorCode.ACT_15,
  ActorCode.ACT_16,
];

export const ALL_STAFF_WITH_EMPLOYEES: ReadonlyArray<string> = [
  ActorCode.ACT_01,
  ActorCode.ACT_02,
  ActorCode.ACT_03,
  ActorCode.ACT_04,
  ActorCode.ACT_05,
  ActorCode.ACT_06,
  ActorCode.ACT_07,
  ActorCode.ACT_08,
  ActorCode.ACT_09,
  ActorCode.ACT_10,
  ActorCode.ACT_14,
];
