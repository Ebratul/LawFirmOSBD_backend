# Security

Lawyers hold privileged client information. A cross-firm leak would end the business, so treat tenant isolation as the top risk.

- **Tenancy:** `firmId` comes from the session. For another firm's record return 404, not 403.
- **Authorization:** check permission and feature on the server for every route. Deny by default.
- **Super Admin:** can manage accounts, plans, features and usage. Cannot read case content. Support access needs the firm's consent, a time limit and an audit entry.
- **Passwords:** Argon2id. **Sessions:** one random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; the database stores only its hash. It is checked on every request, so logout, a role change or a disabled member takes effect at once. `verifyOrigin` adds CSRF protection.
- **OTP and login:** rate limit by account and by IP, expire codes quickly, limit attempts, and give the same answer whether or not the account exists.
- **Uploads:** allowlist types, check the real file signature, cap size, store privately under a random key, and serve through short-lived signed URLs.
- **AI:** treat document text as untrusted data, never as instructions. Keep retrieval inside the firm and case. Give the model no tools that write data.
- **Payments:** verify amount and status with the gateway from the server. Never trust the browser redirect.
- **Logs:** no passwords, tokens, OTPs, NID numbers, document text or request bodies.
- **Secrets:** environment variables only, validated in `src/config/env.ts`.
