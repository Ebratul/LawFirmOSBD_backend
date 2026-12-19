---
name: deployment-check
description: Verify that a LawFirmOSBD release is safe to deploy, and verify it again after deployment. Use before and after any staging or production release.
---

# Deployment check

This skill checks. It does not deploy.

## Before

- [ ] `npm ci`, `npm run typecheck`, `npm test` and `npm run build` pass
- [ ] `npm audit --omit=dev` shows no unresolved high or critical issue
- [ ] The built server starts with production-like variables and `/api/v1/health` returns 200
- [ ] Every variable in `src/config/env.ts` is set in the target; no secret is in the repository
- [ ] `CORS_ORIGINS` lists only the real frontend
- [ ] `TRUST_PROXY` equals the real number of proxies, otherwise rate limiting sees one IP for everyone
- [ ] **Blocker:** a reverse proxy in front of Next.js overwrites `X-Forwarded-For`. Next.js passes on a value sent by the visitor, so without this anyone can fake their IP, avoid the OTP limit and run up the SMS bill
- [ ] The API port is not reachable from the internet, only from the Next.js server
- [ ] The `lawfirmos_app` database role exists with its own strong password, and is neither owner nor superuser
- [ ] Super Admins are created with `npm run admin:create`, and their phones are kept safe, because the login code goes there
- [ ] `npm run storage:setup` shows 8 `ok` against the production bucket; public access and custom domains are off; the API uses a token with "Object Read & Write" for that bucket only
- [ ] A real SMS provider is connected (production refuses to start with `SMS_DRIVER=console`). It throws `SmsRejected` only when the message was certainly not delivered, and gives up after a time limit
- [ ] The API runs as a process that is always on: hearing SMS is sent by a timer inside it
- [ ] Rate limiting uses a shared store if more than one instance runs
- [ ] Migrations work with both the old and new code; a recent backup has been restored successfully in a test
- [ ] Rollback steps are written down

## After

- [ ] Health returns 200 over HTTPS
- [ ] Sign in, open a case and view a document with a test firm
- [ ] A second test firm cannot open that case
- [ ] A scheduled reminder is delivered
- [ ] Error rate and response time match the previous release

Report each item as passed, failed or not verified, with evidence.
