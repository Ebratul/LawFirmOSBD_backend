---
name: api-testing
description: Test LawFirmOSBD endpoints against their contract, including tenant isolation and feature gates. Use after building an endpoint or when checking a reported bug.
---

# API testing

1. List the endpoint's promises from `docs/api-contract.md`.
2. Write Supertest cases in `tests/integration/<module>.test.ts` for the five required cases in `.claude/rules/testing.md`.
3. For tenant tests, create firm A and firm B. As A, try to read, update, delete and list B's records. Also put B's `firmId` in the body and query.
4. For gated features, test: in the plan, not in the plan, enabled by override, override expired, quota used up.
5. For money, test: zero, negative, partial, exact, overpayment, and the same request sent twice.
6. Run `npm test`. Break the code briefly to confirm that an important test can fail, then restore it.
7. Record the date, command, totals, failures and untested areas in `docs/test-report.md`.
