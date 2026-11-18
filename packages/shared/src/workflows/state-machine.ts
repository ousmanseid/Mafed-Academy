/**
 * MAFED Academy SMIS — Generic Deterministic State Machine Engine
 * Governance Principle: PR-01 (Formal State Transition Engine), BR-028 (Deterministic transitions)
 * Rejects any illegal transition with ERR-05 (409 Conflict).
 */

import { Errors, SmisDomainError } from '../errors/index.js';

export interface StateTransition<TState extends string, TAction extends string, TRole extends string = string> {
  from: TState;
  action: TAction;
  to: TState;
  permittedRoles: readonly TRole[];
  description?: string;
}

export interface TransitionContext<TRole extends string = string> {
  callerRole: TRole;
  callerUserId?: string;
  metadata?: Record<string, unknown>;
}

export class FiniteStateMachine<TState extends string, TAction extends string, TRole extends string = string> {
  private readonly transitionsMap = new Map<string, StateTransition<TState, TAction, TRole>>();

  constructor(
    public readonly aggregateName: string,
    public readonly transitions: readonly StateTransition<TState, TAction, TRole>[],
  ) {
    for (const t of transitions) {
      const key = this.getKey(t.from, t.action);
      this.transitionsMap.set(key, t);
    }
  }

  private getKey(from: TState, action: TAction): string {
    return `${from}::${action}`;
  }

  public getTransition(from: TState, action: TAction): StateTransition<TState, TAction, TRole> | undefined {
    return this.transitionsMap.get(this.getKey(from, action));
  }

  public canTransition(from: TState, action: TAction, callerRole?: TRole): boolean {
    const transition = this.getTransition(from, action);
    if (!transition) {
      return false;
    }
    if (callerRole && !transition.permittedRoles.includes(callerRole)) {
      return false;
    }
    return true;
  }

  public transition(from: TState, action: TAction, context: TransitionContext<TRole>): TState {
    const transition = this.getTransition(from, action);
    if (!transition) {
      throw Errors.illegalState(
        `Illegal transition '${action}' for ${this.aggregateName} in state '${from}'.`,
        'ILLEGAL_STATE_TRANSITION',
      );
    }

    if (!transition.permittedRoles.includes(context.callerRole)) {
      throw Errors.forbidden(
        `Role '${context.callerRole}' is not permitted to perform action '${action}' on ${this.aggregateName} in state '${from}'.`,
        'UNAUTHORIZED_TRANSITION_ROLE',
      );
    }

    return transition.to;
  }
}
