---
paths:
  - "**/*.ts"
  - "**/*.tsx"
---

# TypeScript

- Keep `strict` on. No `any`; use `unknown` and narrow it. No `@ts-ignore`.
- Relative imports in the backend end in `.js` (Node ESM).
- Use `import type` for types.
- Derive request types from Zod with `z.infer`; do not write the same shape twice.
- Use string unions or `as const` objects, not `enum`.
- Use `AppError` for expected failures. Let unexpected errors reach `errorHandler`.
- Express 5 forwards rejected promises, so do not wrap handlers in `asyncHandler` or try/catch that only calls `next`.
- Files are kebab-case, with module files as `<module>.<role>.ts`. Types are PascalCase, functions camelCase, constants UPPER_SNAKE_CASE.
