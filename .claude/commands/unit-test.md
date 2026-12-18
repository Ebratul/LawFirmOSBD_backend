---
description: Write unit tests for a file or function
argument-hint: <file or function>
---

Write unit tests for: $ARGUMENTS

1. Read the code, its callers and `.claude/rules/testing.md`.
2. List the behaviours to cover: normal result, boundaries, invalid input, and every error it can raise.
3. Write tests in `tests/unit/`, one behaviour per test, named by behaviour.
4. Mock only services we do not control. Do not test private details or TypeScript itself.
5. Run `npm run test:unit`.

If a test shows a bug in the product code, keep the failing test and report the bug. Do not change the expected value to match the bug. Finish with the real test output and what is still uncovered.
