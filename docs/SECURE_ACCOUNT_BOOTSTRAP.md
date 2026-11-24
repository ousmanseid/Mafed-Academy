# MAFED SMIS — Secure Account Bootstrap & Credential Policy

## Zero-mock-data credential rule

The system no longer ships demo accounts, universal passwords, quick-fill credentials, or synthetic student/parent/staff personas. Every login must resolve to a real person, employee, student, or guardian record in the centralized database and must be verified against an Argon2id password hash.

## First administrator bootstrap

The database seed creates reference data only. To create the first super administrator, set these environment variables before running `pnpm db:seed`:

```bash
BOOTSTRAP_ADMIN_USERNAME=institutional_admin
BOOTSTRAP_ADMIN_PASSWORD=<minimum 12-character high-entropy password>
BOOTSTRAP_ADMIN_EMAIL=admin@your-institution.edu.et
BOOTSTRAP_ADMIN_FIRST_NAME=<official first name>
BOOTSTRAP_ADMIN_LAST_NAME=<official last name>
```

Rules:

- Supply credentials through a secret manager or a protected shell environment, never through committed files.
- `BOOTSTRAP_ADMIN_PASSWORD` must be at least 12 characters and must be rotated on first login.
- If the variables are absent, no administrator is created. Do not bypass this guard.
- The bootstrap account is `ACT-01` only for initial system configuration. Day-to-day approvals remain separated by actor role (`BR-030`).

## Creating all other accounts

All staff and student accounts are created through their real institutional workflows:

| Account type | Authoritative workflow |
| :-- | :-- |
| Teaching and non-teaching staff | HR onboarding → contract/appointment → account activation |
| Students | Application → admission → Finance verification → Registrar enrollment → account minted |
| Parents/guardians | Registrar link verification → guardian portal access |
| Applicants | Public application submission → applicant portal access |

## Password and recovery policy

- Passwords are stored as Argon2id hashes. Universal, master, and deterministic name-based passwords are prohibited.
- Registrar-minted student accounts receive a cryptographically random temporary credential (`MfAa1!` + base64url) and an activation link. The student activates the account with a personal password via `workflowEngine.activateStudentAccount(token, newPassword)`; this clears `mustChangePassword` and persists the hash.
- `resendStudentCredentials` rotates the temporary credential rather than regenerating a predictable one, and re-arms the first-login password change.
- Password recovery is performed only through the registered email address or by authorized Registrar/IT Support staff after identity verification.
- Never send or store passwords in chat, tickets, documentation, or source code.

## Integrity verification

`apps/api/test/security/zero-mock-integrity.spec.ts` and `apps/web/test/zero-mock-integrity.spec.ts` assert that no universal-password path, deterministic credential, demo runtime store, or mock provider selection remains in product/runtime source and that fail-closed environment guards reject insecure production configuration.

## Production guardrails

`validateEnv()` fails startup when `NODE_ENV=production` and any mock provider, development secret, localhost CORS origin, or missing payment gateway key is detected. See `apps/api/src/config/env.config.ts`.
