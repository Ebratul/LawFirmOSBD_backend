# API contract

Base URL: `/api/v1`. JSON only. Design rules: `.claude/rules/api-design.md`.

## Envelopes

Success (`meta` appears only on paginated lists). A `204` has no body.

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 57 } }
```

Error (`details` appears only for validation errors):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "body.name", "message": "..." }],
    "requestId": "7a55e7e6-..."
  }
}
```

`requestId` equals the `X-Request-Id` response header. Use it to find the matching server log.

## Signing in

Login sets the `lfos_session` cookie: `HttpOnly`, `SameSite=Lax`, 14 days, and `Secure` in production. The firm and role are read from the database on every request. A request that changes data must come from an origin in `CORS_ORIGINS`.

Phone numbers are accepted as `01712-345678`, `8801712345678` or in Bangla digits, and returned as `+8801712345678`.

Roles: `OWNER`, `LAWYER`, `JUNIOR`, `CLERK`, `ACCOUNTANT`. An owner has every permission below. The others have only `member:read` until more modules exist.

## Endpoints

All are implemented. "Public" needs no session; "Signed in" needs one.

### Health

| Method and path | Access | Result |
|---|---|---|
| `GET /health` | Public | 200 `{ status, uptimeSeconds }` |

### Auth

| Method and path | Access | Body | Result |
|---|---|---|---|
| `POST /auth/signup/otp` | Public | `phone` | 202, same reply whether or not the number has an account |
| `POST /auth/signup` | Public | `phone`, `code`, `name`, `firmName`, `password` | 201 and a session; creates the firm with this person as owner |
| `POST /auth/login` | Public | `phone`, `password` | 200 and a session, in the firm used last |
| `POST /auth/password/otp` | Public | `phone` | 202, same reply for unknown numbers |
| `POST /auth/password/reset` | Public | `phone`, `code`, `password` | 204; ends every session of this person |
| `GET /auth/me` | Signed in | | 200 `{ user, firm, role, permissions, firms, subscription, features }`; `features` lists what the firm can use now |
| `POST /auth/switch-firm` | Signed in | `firmId` | 204; 404 if not a member |
| `POST /auth/logout` | Signed in | | 204 |

A code has 6 digits, lasts 5 minutes, works once and allows 5 tries. A number can request one code a minute and five an hour. Passwords have 10 to 128 characters.

### Users, firm and team

| Method and path | Permission | Body | Result |
|---|---|---|---|
| `PATCH /users/me` | Signed in | `name` | 200 `{ id, name, phone }` |
| `PATCH /firm` | `firm:manage` | `name` | 200 `{ id, name }` |
| `GET /members` | `member:read` | | 200, the whole team, disabled members included |
| `PATCH /members/:memberId` | `member:manage` | `role`, `status` (one or both) | 200; `DISABLED` ends that person's sessions in this firm |
| `GET /activity?page&limit` | `activity:read` | | 200, newest first, paginated |

### Invitations

| Method and path | Access | Body | Result |
|---|---|---|---|
| `GET /invitations` | `member:manage` | | 200, pending ones only |
| `POST /invitations` | `member:manage` | `phone`, `role` | 201; sends the link by SMS and cancels an earlier one for the same number |
| `DELETE /invitations/:invitationId` | `member:manage` | | 204 |
| `POST /invitations/lookup` | Public | `token` | 200 `{ firmName, role, phone (masked), hasAccount }` |
| `POST /invitations/accept` | Public | `token`, `password`, and `name` for a new account | 200 and a session |

An invitation lasts 7 days and works once. The API never returns its link, because having the link proves who owns the phone.

### Subscription

| Method and path | Permission | Result |
|---|---|---|
| `GET /subscription` | `subscription:read` (owner, accountant) | 200 `{ status, plan, periodEnd, graceEndsAt, features[{ key, kind, enabled, limit, used, source }] }` |

`status` is `TRIAL`, `ACTIVE`, `GRACE` or `EXPIRED`. `kind` is `SWITCH`, `MONTHLY` (starts again each calendar month in Dhaka) or `CAPACITY`. A `null` limit means no limit. `source` is `PLAN`, `OVERRIDE` or `SWITCHED_OFF`.

### Super Admin

Every path starts with `/admin` and needs the `lfos_admin` cookie (10 hours), except the first two. A firm session is never accepted, and an admin session opens no firm route. Every change is written to a log that the API cannot edit or delete.

| Method and path | Body | Result |
|---|---|---|
| `POST /admin/auth/code` | `phone`, `password` | 202; sends a code if both are right |
| `POST /admin/auth/login` | `phone`, `password`, `code` | 200 and an admin session |
| `GET /admin/auth/me`, `POST /admin/auth/logout` | | 200, 204 |
| `GET /admin/overview` | | 200, counts by status, expected monthly amount, usage, subscriptions ending within 7 days |
| `GET /admin/firms?search&status&page&limit` | | 200, paginated; searches name, owner and phone |
| `GET /admin/firms/:firmId` | | 200, owners, entitlements and overrides |
| `PATCH /admin/firms/:firmId` | `status` (`ACTIVE`, `SUSPENDED`), `reason` | 204 |
| `PUT /admin/firms/:firmId/subscription` | `planId`, `periodEnd` (`YYYY-MM-DD`), `note` | 204 |
| `PUT /admin/firms/:firmId/features/:key` | `enabled`, and optionally `limit`, `expiresOn`, `reason` | 204 |
| `DELETE /admin/firms/:firmId/features/:key` | | 204; the plan applies again |
| `GET /admin/plans`, `POST /admin/plans`, `PUT /admin/plans/:planId` | `name`, `monthlyPricePoisha`, `isActive`, `features[{ key, limit }]` | 200, 201, 204 |
| `GET /admin/features`, `PATCH /admin/features/:key` | `isActive` | 200, 204; switches a feature for every firm |
| `GET /admin/audit?firmId&page&limit` | | 200, newest first, paginated |

## Error codes

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field is missing, wrong or unknown |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 400 | `INVALID_OTP` | The code is wrong, expired, used, or tried too often |
| 401 | `UNAUTHENTICATED` | No valid session |
| 401 | `INVALID_CREDENTIALS` | Wrong phone or password |
| 403 | `FORBIDDEN` | The role does not allow it |
| 403 | `NO_ACTIVE_FIRM` | Right password, but no active membership |
| 403 | `ORIGIN_NOT_ALLOWED` | A change was requested from another site |
| 403 | `FEATURE_LOCKED` | The firm does not have this feature |
| 403 | `SUBSCRIPTION_EXPIRED` | A change was requested after the grace period |
| 404 | `PLAN_NOT_FOUND` | No such plan |
| 404 | `ROUTE_NOT_FOUND`, `FIRM_NOT_FOUND`, `MEMBER_NOT_FOUND`, `INVITATION_NOT_FOUND` | Missing, **or belongs to another firm** |
| 404 | `INVITATION_INVALID` | Expired, cancelled or used |
| 409 | `ACCOUNT_EXISTS`, `ALREADY_MEMBER`, `CANNOT_CHANGE_SELF` | Conflict with the current state |
| 409 | `LIMIT_REACHED` | The team is full; pending invitations count |
| 409 | `PLAN_NOT_AVAILABLE`, `PLAN_NAME_TAKEN`, `TRIAL_PLAN_REQUIRED` | Conflict in plan settings |
| 413 | `PAYLOAD_TOO_LARGE` | JSON body over 100 KB |
| 429 | `RATE_LIMITED`, `OTP_COOLDOWN` | Too many requests or codes |
| 429 | `QUOTA_REACHED` | This month's limit is used up |
| 500 | `INTERNAL_ERROR` | Unexpected failure; details stay in the server log |

## Rate limits

| What | Limit |
|---|---|
| Everything, per IP | 300 a minute |
| Requesting codes, per IP | 20 an hour |
| Failed logins | 10 per phone and 50 per IP in 15 minutes |
| Failed sign-up or reset codes, per IP | 30 in 15 minutes |
| Failed invitation links, per IP | 30 in 15 minutes |
| Sending invitations, per IP | 30 an hour |
| Failed admin logins | 5 per phone and 20 per IP in 15 minutes |
