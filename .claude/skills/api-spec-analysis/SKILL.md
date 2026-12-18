---
name: api-spec-analysis
description: Turn a LawFirmOSBD feature request into a reviewed API specification. Use before building a module or endpoint, or when requirements are unclear.
---

# API specification analysis

1. Find the feature in `docs/implementation-plan.md`. If it is not in the current phase, get the owner's approval before continuing.
2. Read `docs/api-contract.md` and nearby modules. Reuse the shared engines in `.claude/rules/architecture.md`.
3. Write down who uses it, what starts the task, and what result they need.
4. Define each endpoint using the template below.
5. List edge cases: empty state, duplicates, archived parents, expired subscription, exhausted quota, two people editing at once.
6. Add the specification to `docs/api-contract.md`, marked **Draft**.
7. Show the owner the endpoints and open questions. Build only after agreement.

## Endpoint template

```
POST /api/v1/<resource>
Permission:   <module>:<action>
Feature:      <FEATURE_KEY or none>
Body:         field, type, required, limits
Response:     status and data shape
Errors:       status, code, when
Rules:        business rules
Side effects: notifications, activity log
```
