# LawFirmOSBD_backend

The API of LawFirmOSBD, practice management for Bangladeshi lawyers, chambers and small law firms. Built with Express 5, TypeScript, Zod, PostgreSQL and Prisma.

**Working now:** firm accounts, sign-up with an SMS code, login, password reset, team invitations, roles and an activity log. Each firm's data is kept apart twice: in the code and by PostgreSQL Row-Level Security.

## Run

Needs Node 24 or later, and Docker for the local database.

```bash
npm install
cp .env.example .env
npm run db:up         # PostgreSQL on port 5446
npm run db:generate
npm run db:deploy     # create the tables
npm run dev           # http://localhost:5000/api/v1/health
```

In development no real SMS is sent. Codes and invitation links are printed in the terminal as `[DEV SMS]`. The interface is in [LawFirmOSBD_frontend](https://github.com/Ebratul/LawFirmOSBD_frontend).

The passwords in `.env.example` and `docker-compose.yml` are for the local database only.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | API with reload |
| `npm run typecheck` | Type check |
| `npm test` | All tests; the database must be running |
| `npm run db:migrate` | Create and apply a migration |
| `npm run build`, `npm start` | Production build and run |

## Structure

```
src/
├── app.ts, server.ts
├── config/        environment, database, permissions, logger
├── middlewares/   authenticate, requirePermission, validateRequest, rate limits
├── modules/       activity, auth, firm, health, invitation, member, user
│   └── member/    member.router.ts, .controller.ts, .service.ts, .interface.ts, .validation.ts
└── utils/
prisma/            schema and migrations
tests/             unit and integration
docs/              API contract, plan, test report
.claude/           rules, agents, skills, commands and hooks for Claude Code
```

## Claude Code

Open Claude Code in this folder so that `.claude/` is loaded. Commands: `/unit-test`, `/integration-test`, `/tdd`, `/security-break`.
