import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import type { SmisSession } from '../session.service.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const SKIP_SESSION_HYDRATION_KEY = 'skipSessionHydration';
export const REQUIRED_ACTORS_KEY = 'requiredActors';
export const REQUIRED_PERMISSIONS_KEY = 'requiredPermissions';
export const REQUIRE_ACTIVE_APPOINTMENT_KEY = 'requireActiveAppointment';

/**
 * Public Route Decorator — Bypasses 5-layer AuthZ guard
 */
export const PublicRoute = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Opts a @PublicRoute() endpoint out of optional cookie session lookup so anonymous or
 * cookie-carrying calls (e.g. /auth/csrf, /auth/login, /auth/logout, /health) execute zero
 * redundant session DB queries.
 */
export const SkipSessionHydration = () => SetMetadata(SKIP_SESSION_HYDRATION_KEY, true);

/**
 * Require Actor Decorator — Restricts endpoint to specific institutional actors (ACT-01..16)
 */
export const RequireActor = (...actors: ActorCode[]) => SetMetadata(REQUIRED_ACTORS_KEY, actors);

/**
 * Require Permissions Decorator — Restricts endpoint to specific fine-grained permissions
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

/**
 * Require Active Appointment Decorator — Enforces Layer 4 temporal leadership appointment check
 */
export const RequireAppointment = (appointmentRole: string) =>
  SetMetadata(REQUIRE_ACTIVE_APPOINTMENT_KEY, appointmentRole);

/**
 * Current User Session Param Decorator
 */
export const CurrentSession = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): SmisSession => {
    const request = ctx.switchToHttp().getRequest();
    return request.userSession;
  },
);
