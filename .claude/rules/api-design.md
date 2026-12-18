---
paths:
  - "src/**/*.ts"
  - "docs/api-contract.md"
---

# API design

- Base path `/api/v1`. Plural kebab-case nouns: `/cases/:caseId/hearings`.
- Use verbs only for actions that are not CRUD: `POST /cases/:caseId/close`.
- Success and error envelopes are defined in `docs/api-contract.md`. Use `sendResponse` and `AppError`; never build the JSON by hand.
- Status codes: 200 read/update, 201 create, 204 delete, 400 validation, 401 not signed in, 403 no permission or feature locked, 404 missing **or belongs to another firm**, 409 conflict, 429 rate or quota limit.
- Lists are always paginated: `page`, `limit` (default 20, maximum 100), `sort`, plus named filters.
- Body schemas use `z.strictObject`, so unknown fields are rejected.
- Timestamps are ISO 8601 UTC. A hearing date is a plain `YYYY-MM-DD` in Asia/Dhaka, not a timestamp.
- Money is an integer in poisha, with the field name ending in `Poisha`.
- Payment and webhook endpoints are idempotent.
- Update `docs/api-contract.md` in the same change as the endpoint.
