# Architecture

## Module layout

One folder per module in `src/modules/`. Example for `user`:

| File | Responsibility |
|---|---|
| `user.router.ts` | Paths and middleware order only |
| `user.controller.ts` | Read `res.locals.validated`, call the service, send the response |
| `user.service.ts` | Business rules and database access |
| `user.interface.ts` | Types for the module's inputs and results |
| `user.validation.ts` | Zod schemas |

Create only the files a module needs. Shared helpers go in `src/utils/`. Register its router in `src/modules/index.ts`.

## Layering

- Dependencies go one way: router → controller → service.
- Services never import Express types. They take plain arguments and throw `AppError`.
- A module calls another module through its service, never its tables.

## Middleware order on a business route

`authenticate` → `requirePermission(...)` → `requireFeature(...)` → `validateRequest({...})` → controller

- `authenticate` loads the session, the firm and the current role on every request.
- `requireFeature` arrives with plans in Phase 2.
- A router with its own rate limits is a factory (`createAuthRouter()`), so each app instance has its own counters.

## Shared engines

These appear in several modules of the product spec. Build each once:

- **Events:** hearings, appointments and meetings share one calendar source.
- **Notifications:** every reminder (hearing, fee, task, document expiry) goes through one scheduler and one delivery log.
- **Activity log:** one append-only table.
- **Entitlements:** plan defaults, then firm override, then expiry. One function answers "can this firm use X, and how much is left?"

Client invoices (lawyer bills client) and subscription invoices (we bill the firm) are different things. Keep them in separate modules and tables.

## AI layer

All AI calls go through `src/modules/ai/`. The order is: entitlement, quota, minimal context, provider call, usage record. No other module imports a provider SDK.
