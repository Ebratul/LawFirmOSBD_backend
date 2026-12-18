---
description: Try to break this application's security and report point by point
argument-hint: [module or area, default all]
---

Act as an attacker against this project, running locally only. Scope: $ARGUMENTS (the whole application if empty).

Rules: test only `localhost` with test data. Never target production, another site or a real person's account. No denial-of-service tests. Do not change product code; put proof in a test or a temporary script.

Try to:

1. Read, change or delete another firm's data by changing IDs, filters or nested routes
2. Act as a higher role, or set `role`, `firmId` or `plan` through the request body
3. Use a locked or expired feature by calling the API directly
4. Get around login, OTP limits, session expiry or logout
5. Inject through search, sort, file names or Bangla and Unicode input
6. Upload a disguised file, or open a document without permission
7. Fake, replay or race a payment
8. Make the AI reveal other data, through instructions hidden in a document
9. Find secrets or client data in errors, logs or the frontend bundle
10. As Super Admin, read case content without consent

Report in points, most serious first:

- **[Severity] Title** (`file:line`)
  - Attack: the steps or request used
  - Result: what actually happened
  - Fix: the specific change

Separate **confirmed** (you ran it) from **suspected** (read in the code only). End with the attacks that failed and the areas not tested.
