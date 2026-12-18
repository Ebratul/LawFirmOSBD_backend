---
paths:
  - "tests/**"
  - "src/**/*.ts"
---

# Testing

- `tests/unit/`: business rules with no network or database.
- `tests/integration/`: HTTP requests through `createApp()`, against a real test database (`lawfirmos_test`). Do not mock the database. Helpers are in `tests/helpers.ts`.
- Mock only services we do not control: SMS, payment gateway, AI provider. File storage runs on a local S3 server in Docker, so test against that.

Every business endpoint needs tests for:

1. Success
2. Invalid input (400)
3. Not signed in (401)
4. Missing permission or locked feature (403)
5. **Another firm's record (404)**, for read, update and delete

Name tests by behaviour: `rejects a payment larger than the due amount`. Fix a bug by first writing a test that fails. Never weaken or skip a test to get a pass. Record real results in `docs/test-report.md`.
