---
description: Write integration tests for an endpoint or module
argument-hint: <endpoint or module>
---

Write integration tests for: $ARGUMENTS

1. Take the expected behaviour from `docs/api-contract.md`, not from the code.
2. Follow `.claude/skills/api-testing/SKILL.md`.
3. Send real HTTP requests through `createApp()` with a real test database. Each test creates its own data.
4. Cover success, 400, 401, 403 and another firm's record (404). Check the response body **and** the saved data.
5. Run `npm run test:integration` twice to catch tests that depend on order or leftover data.

Report contract mismatches as bugs. Finish with the real output and anything not tested.
