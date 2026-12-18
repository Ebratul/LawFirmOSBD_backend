---
name: api-development
description: Implement a LawFirmOSBD backend module with router, controller, service, interface and Zod validation. Use when adding or changing an Express endpoint with an agreed contract.
---

# API development

1. Confirm the endpoint is in `docs/api-contract.md`.
2. Write failing tests from the contract, including the cross-tenant case.
3. `<module>.validation.ts`: Zod schemas, with `z.strictObject` for bodies.
4. `<module>.interface.ts`: types that Zod does not already give you.
5. `<module>.service.ts`: rules and queries. Functions that touch firm data take the auth context or `firmId` first and run inside `withFirm`. Record important changes with `recordActivity` in the same transaction.
6. `<module>.controller.ts`: thin, reads `res.locals.validated`.
7. `<module>.router.ts`: middleware in the order given in `.claude/rules/architecture.md`.
8. Register the router in `src/modules/index.ts`.
9. Run `npm run typecheck` and `npm test`.
10. Mark the endpoint **Implemented** in the contract.

Use `src/modules/member/` as the model for a firm-owned module.
