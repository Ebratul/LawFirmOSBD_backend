# Test report

## 18 December 2026: Phase 2, plans, limits and Super Admin

| Check | How | Result |
|---|---|---|
| Type check | `npm run typecheck` in both projects | Passed |
| Tests | `npm test`, 8 runs in a row | 112 of 112 passed each time, 9 files, real PostgreSQL |
| Dependency audit | `npm audit` in both projects | 0 vulnerabilities |
| Do the tests catch mistakes? | Removed four protections one at a time | Tests failed without the admin login check, the monthly limit, the team lock and the global switch |
| Super Admin flow in Chrome | Login in two steps, plan, feature off and on, limits, subscription change, grace, expiry, suspension, audit, language | 31 of 31 checks passed, no server errors |
| Phase 1 flow in Chrome | Repeated | 22 of 22 checks passed |
| Layout | 7 admin pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling |

One test failed now and then. The cause was a real fault: the overview counted firms at slightly different moments, so the numbers could disagree while someone was signing up. All counts now come from one moment, and a test that failed in 3 of 4 runs before the fix covers it.

No business module exists yet. The feature gate is proven with test routes, and on real routes with the team and SMS limits.

## 18 December 2026: Phase 1, accounts

| Check | How | Result |
|---|---|---|
| Type check | `npm run typecheck` | Passed |
| Tests | `npm test` | 75 of 75 passed, 6 files, real PostgreSQL |
| Dependency audit | `npm audit` | 0 vulnerabilities, after overriding `effect`, used by the Prisma command line |
| Do the tests catch mistakes? | Removed four protections one at a time | Tests failed without the code-attempt limit, the session check and the owner lock. Removing the explicit sign-out of disabled members changed nothing, because the status check on each request also blocks them |
| Full flow in Chrome | Sign-up, invitation, junior joins, access removed, rename, language, logout | 22 of 22 checks passed, no server errors |
| Layout | 5 pages at 1440, 1100, 768, 390 and 320 px | No sideways scrolling, menu icons aligned |

### What the isolation tests prove

- Firm A gets 404, or only its own rows, for members, invitations, activity and firm switching of firm B.
- When code forgets the firm filter, PostgreSQL still hides and protects other firms' rows.
- The API role cannot change or delete the activity log.

## Known limits

- The frontend returns HTTP 200 with a "page not found" message for unknown addresses, because the loading screen is sent first.
- A visitor can fake their IP address if Next.js is open to the internet without a proxy that overwrites `X-Forwarded-For`. It is a blocker in the deployment check.

## Not tested

- Real SMS delivery: no provider is connected
- Firefox, Safari, a real phone, a screen reader
- Load and performance
- Production deployment
