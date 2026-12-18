# LawFirmOSBD backend

Express API for LawFirmOSBD, a multi-tenant SaaS for Bangladeshi lawyers, chambers and small law firms. Sold by monthly subscription. The Next.js interface is in the separate `LawFirmOSBD_frontend` repository.

## Status

Phase 1 is built: firms, sign-up, login, password reset, invitations, roles, activity log. Case, client, billing and AI modules are not built. The order of work is in `docs/implementation-plan.md`.

## Stack

Node 24, Express 5, TypeScript (strict, ESM), Zod 4, PostgreSQL 17, Prisma 7, Vitest and Supertest.

## Commands

| Task | Command |
|---|---|
| Start the local database | `npm run db:up` |
| Apply migrations locally | `npm run db:migrate` |
| Generate the Prisma client | `npm run db:generate` |
| Run the API in watch mode | `npm run dev` |
| Type check | `npm run typecheck` |
| All tests (needs the database) | `npm test` |
| One test file | `npx vitest run tests/unit/env.test.ts` |

## Rules that must never break

1. **Tenant isolation.** Every query on firm data runs inside `withFirm(firmId, ...)` **and** filters by `firmId`. The `firmId` comes from `getAuth(res)`, never from the request.
2. **`withSystem` is only for steps before the firm is known:** sign-up, login, session lookup, accepting an invitation.
3. **Every new firm-owned table gets Row-Level Security** in its migration, as in the first migration.
4. **Access is enforced on the server.** Use `requirePermission(...)` on every private route.
5. **Client data is privileged.** Never log request bodies, document text, codes, tokens or AI prompts.
6. **Money is integer poisha**, never a float.
7. **Validate every input with Zod** before a controller runs.

## Where things are

- Module layout and layering: `.claude/rules/architecture.md`
- API format and endpoints: `docs/api-contract.md`
- Build order: `docs/implementation-plan.md`
- `docs/problem-analysis.md` holds business analysis. It exists only on the owner's computer; do not commit it.

## Definition of done

Typecheck passes, tests pass, a cross-tenant test exists for every new business endpoint, and `docs/api-contract.md` matches the code.
