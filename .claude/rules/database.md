---
paths:
  - "src/modules/**/*.service.ts"
  - "prisma/**"
---

# Database

PostgreSQL 17 with Prisma 7.10.1, pinned exactly because npm's `latest` tag pointed to a release candidate when it was installed.

- The API connects as `lawfirmos_app`, a restricted role. Migrations run as the owner, through `DATABASE_OWNER_URL`.
- Firm data: `withFirm(firmId, (tx) => ...)`. Before the firm is known: `withSystem`. A job that runs for all firms uses it only to find their ids. Super Admin only: `withPlatform`, which opens firms, members, subscriptions, overrides and usage. Plain `db` sees no firm-owned rows.
- A new firm-owned table needs, in its migration: `GRANT` for `lawfirmos_app`, `ENABLE ROW LEVEL SECURITY`, and a `firm_isolation` policy using `app_can_access("firm_id")`. Prisma does not write these; add them with `--create-only`. Also replace `app_delete_firm` with a version that empties the new table, and add a row to `tests/full-chamber.ts`.
- Lock the firm row (`lockFirm(tx, firmId)`) when a rule depends on several rows, as `updateMember` and `receivePayment` do. Take it before any other lock.
- Every business table has `firmId`, with `firmId` first in its main indexes.
- Also filter by `firmId` in every query, including updates, deletes and nested relations. Row-Level Security is the second barrier, not the only one.
- Unique keys are per firm: `@@unique([firmId, phone])`, not `@@unique([phone])`.
- Cases, clients, documents, payments and hearings are archived (`archivedAt`), not deleted. They go only with the whole firm, through `app_delete_firm`.
- Payments are never edited. Correct a mistake with a reversing entry, as `cancelPayment` does. Sums of money are `bigint` in SQL, because a total can pass the 4-byte limit.
- Money is an integer in poisha.
- Use a transaction when a change touches more than one table.
- Numbers that must add up are read with `isolationLevel: 'RepeatableRead'`, as in the admin overview.
- Select only the columns the response needs. Avoid N+1 queries.
- Migrations are append-only. A destructive migration needs the owner's approval and a tested backup.
