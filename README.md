# LawFirmOSBD_backend

The API of LawFirmOSBD, practice management for Bangladeshi lawyers, chambers and small law firms. Built with Express 5, TypeScript, Zod, PostgreSQL and Prisma.

**Working now:** firm accounts, sign-up with an SMS code, login with a code by SMS on a new device, a list of signed-in devices, password reset, team invitations, roles, an activity log, subscription plans, features that can be switched per firm, usage limits, the Super Admin API, clients, cases with Bangladeshi court details, a case diary with hearing dates, tasks, appointments and a calendar, documents, fees with receipts, an SMS to the client the day before a hearing or by hand from a template, notes of calls and meetings, and monthly reports. Each firm's data is kept apart twice: in the code and by PostgreSQL Row-Level Security.

## Run

Needs Node 24 or later, and Docker for the local database.

```bash
npm install
cp .env.example .env
npm run db:up         # PostgreSQL on port 5446, file storage on port 5447
npm run db:generate
npm run db:deploy     # create the tables
npm run storage:setup # create the bucket and check it
npm run dev           # http://localhost:5000/api/v1/health
```

To use the Super Admin panel, create your admin account (the password is hidden while you type):

```bash
npm run admin:create
```

New firms start on the 14-day Trial plan. Solo, Professional and Chamber exist but are inactive until you set their prices in the panel.

In development no real SMS is sent. Codes and invitation links are printed in the terminal as `[DEV SMS]`. The interface is in [LawFirmOSBD_frontend](https://github.com/Ebratul/LawFirmOSBD_frontend).

The passwords in `.env.example` and `docker-compose.yml` are for the local database only.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | API with reload |
| `npm run typecheck` | Type check |
| `npm test` | All tests; the database and the file storage must be running |
| `npm run db:migrate` | Create and apply a migration |
| `npm run storage:setup` | Create the bucket, allow uploads from the website, and check that files are protected |
| `npm run admin:create` | Create a Super Admin, or set a new password for one |
| `npm run build`, `npm start` | Production build and run |

## Putting it on a server

`docs/deployment.md` has every step, the backups, and how to restore one. GitHub tests the whole package after every push.

## File storage in production

Files go to a private Cloudflare R2 bucket.

1. In the Cloudflare dashboard, open R2 and create two API tokens: one with "Admin Read & Write" for the setup, and one with "Object Read & Write", limited to the bucket, for the API.
2. Set `STORAGE_ENDPOINT=https://<account id>.r2.cloudflarestorage.com`, `STORAGE_BUCKET`, and the first token's `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY`. `CORS_ORIGINS` must be the real website.
3. Run `npm run storage:setup`. All 8 checks must say `ok`.
4. Give the API the second token, and delete the first one.

Keep public access to the bucket switched off, and do not connect a custom domain: either one would open the files without a check.

## Structure

```
src/
├── app.ts, server.ts
├── config/        environment, database, permissions, features, logger
├── middlewares/   authenticate, requirePermission, requireFeature, validateRequest, rate limits
├── modules/       activity, admin, appointment, auth, calendar, case, client, document, entitlement, export, fee, firm, health, hearing, invitation, member, subscription, task, user
│   └── member/    member.router.ts, .controller.ts, .service.ts, .interface.ts, .validation.ts
└── utils/
prisma/            schema and migrations
tests/             unit and integration
docs/              API contract, plan, test report
.claude/           rules, agents, skills, commands and hooks for Claude Code
```

## Claude Code

Open Claude Code in this folder so that `.claude/` is loaded. Commands: `/unit-test`, `/integration-test`, `/tdd`, `/security-break`.
