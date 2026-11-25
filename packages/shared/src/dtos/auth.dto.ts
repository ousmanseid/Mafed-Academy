import { z } from 'zod';
import { ActorCode } from '../enums/actors.enum.js';

// Password policy (TC-081, D-52): Min 12 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character
export const PasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

export const BootstrapAdminSchema = z
  .object({
    fullName: z.string().trim().min(3, 'Full name is required').max(120),
    username: z
      .string()
      .trim()
      .min(3)
      .max(60)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Alphanumeric and ._- characters only'),
    email: z.string().trim().email('Valid email address is required'),
    phone: z.string().trim().min(7).max(30).optional(),
    password: PasswordSchema,
    confirmPassword: z.string(),
    bootstrapToken: z.string().trim().min(16, 'Valid bootstrap setup token is required'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type BootstrapAdminDto = z.infer<typeof BootstrapAdminSchema>;

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ChangePasswordDto = z.infer<typeof ChangePasswordSchema>;

export const CreateStaffActorSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  username: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Alphanumeric and ._- characters only')
    .optional(),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().max(30).optional(),
  roleCode: z.nativeEnum(ActorCode),
  department: z.string().trim().max(100).optional(),
  title: z.string().trim().max(120).optional(),
  sendInviteEmail: z.boolean().default(true),
});
export type CreateStaffActorDto = z.infer<typeof CreateStaffActorSchema>;

export const LoginSchema = z.object({
  identifier: z.string().trim().min(3, 'Username, email or phone is required'),
  password: z.string().min(1, 'Password is required'),
  mfaCode: z.string().length(6, 'MFA code must be exactly 6 digits').optional(),
});
export type LoginDto = z.infer<typeof LoginSchema>;

export const ActivateAccountSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid or expired activation token'),
    password: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ActivateAccountDto = z.infer<typeof ActivateAccountSchema>;

export const RecoverPasswordRequestSchema = z.object({
  identifier: z.string().trim().min(3, 'Username, email or phone is required'),
});
export type RecoverPasswordRequestDto = z.infer<typeof RecoverPasswordRequestSchema>;

export const ResetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid or expired recovery token'),
    newPassword: PasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ResetPasswordDto = z.infer<typeof ResetPasswordSchema>;

export const VerifyMfaSchema = z.object({
  code: z.string().trim().length(6, 'TOTP code must be 6 digits'),
  sessionChallengeToken: z.string().min(1),
});
export type VerifyMfaDto = z.infer<typeof VerifyMfaSchema>;

export const CreateUserAccountSchema = z.object({
  personId: z.string().uuid(),
  username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/, 'Alphanumeric and ._- characters only'),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  roleCode: z.nativeEnum(ActorCode),
});
export type CreateUserAccountDto = z.infer<typeof CreateUserAccountSchema>;

export const SuspendUserAccountSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().min(5, 'Mandatory audit reason required for account suspension (TC-057)'),
});
export type SuspendUserAccountDto = z.infer<typeof SuspendUserAccountSchema>;
