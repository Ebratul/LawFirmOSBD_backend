---
description: Build a feature with test-driven development
argument-hint: <feature>
---

Build with test-driven development: $ARGUMENTS

First list the behaviours in order, from simplest to hardest. Then repeat for each:

1. **Red:** write one test. Run it and confirm it fails for the expected reason.
2. **Green:** write the least code that makes it pass. Run the full suite.
3. **Refactor:** clean up while the tests stay green.

Do not write product code before a failing test. Do not write all the tests at once. Include the cross-tenant test for firm data. At the end show the behaviours covered, the real output of `npm run typecheck` and `npm test`, and any remaining gaps.
