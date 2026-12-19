# Putting LawFirmOSBD on a server

Everything runs on one server with Docker: Caddy (HTTPS), the website, the API, PostgreSQL and the backups. Clients' files and the backups are in Cloudflare R2, outside the server.

**Not possible yet:** the API refuses to start in production until a real SMS company is connected, because the test mode prints login codes.

## What to buy or open

| What | Size | Notes |
|---|---|---|
| Server (VPS) | 2 vCPU, 4 GB RAM, 50 GB disk or more, Ubuntu 24.04, full root access | The website is built on the server; 4 GB has not been measured there yet |
| Domain | One name | DNS `A` record to the server. With Cloudflare DNS choose "DNS only", not the orange cloud: otherwise every visitor seems to have Cloudflare's address |
| Cloudflare R2 | Two private buckets: files and backups | Each needs its own key, limited to that bucket |
| Approved texts | | The privacy policy and terms must be approved by a lawyer. Then set `LEGAL_DATE` |
| SMS company | | Must be connected in the code first |

The law on personal data (Act 63 of 2026, section 29) allows data abroad with consent or for a contract, only in suitable countries, and asks for a notice to the Authority for large amounts of data on crimes. **Ask a lawyer before choosing a server or storage abroad.** R2 is also abroad.

## First time

1. On the server, install Docker from [docs.docker.com](https://docs.docker.com/engine/install/ubuntu/). Allow only SSH (with a key, no password), 80 and 443 in the firewall.
2. Put both projects side by side:
   ```bash
   git clone https://github.com/Ebratul/LawFirmOSBD_backend.git
   git clone https://github.com/Ebratul/LawFirmOSBD_frontend.git
   cd LawFirmOSBD_backend
   ```
3. **On your own computer, not on the server**, install [age](https://github.com/FiloSottile/age) and run `age-keygen -o lawfirmosbd-backup-key.txt`. Keep that file in two safe places. Without it no backup can be opened, by anyone. The line "public key" goes into `BACKUP_PUBLIC_KEY`.
4. `cp deploy/.env.example deploy/.env && chmod 600 deploy/.env`, and fill it in. Keep a copy in a password manager.
5. Prepare the file bucket as in the README. Commands run from `deploy/`:
   ```bash
   docker compose run --rm tools npm run storage:setup
   ```
6. In the backup bucket, add in the Cloudflare dashboard a **lock rule** of 30 days, so that nobody can delete a backup, not even from the server, and a **lifecycle rule** that deletes objects after 35 days.
7. `sh deploy/deploy.sh`
8. `docker compose run --rm tools npm run admin:create`
9. Restore the first backup, as below. Then go through the `deployment-check` skill.

## A new version

```bash
sh deploy/deploy.sh
```

It builds, makes a backup, changes the database and starts the new version. The site stops for some seconds. If a step fails, the steps after it do not run.

**Going back:** `git checkout <earlier commit>` in both folders, then in `deploy/`: `docker compose up -d --build --wait`. This keeps the database as it is, so each migration must also work with the version before it.

## Backups

- One when the server starts, then every 6 hours. At most 6 hours of work can be lost.
- Encrypted on the server with the public key. The server cannot open its own old backups.
- `docker compose ps` shows `backup` as `unhealthy` when the last good one is more than 8 hours old. Nobody is told by message yet, so look at it each day.
- Files in R2 are not in these backups. R2 keeps copies itself, and the app deletes finished documents only together with a whole chamber, 14 days after its owner asked.

```bash
docker compose exec backup backup        # make one now
docker compose run --rm -T backup restore    # list them
```

### Restore test: once a month

The key goes through the connection and is not saved on the server:

```bash
ssh server 'cd LawFirmOSBD_backend/deploy && docker compose run --rm -T backup restore <backup> restore_test' < lawfirmosbd-backup-key.txt
```

Compare the numbers it prints with the admin overview. Then remove the copy: `docker compose exec db dropdb -U lawfirmos_owner restore_test`.

### When the data is lost

On a new server do steps 1, 2 and 4 with the saved `.env`, then in `deploy/`:

```bash
docker compose up -d --wait db
# restore as above, with the name lawfirmos_restored
docker compose exec db psql -U lawfirmos_owner -d postgres \
  -c 'ALTER DATABASE lawfirmos RENAME TO lawfirmos_old' \
  -c 'ALTER DATABASE lawfirmos_restored RENAME TO lawfirmos'
docker compose up -d --wait
```

A chamber that was deleted after the backup comes back as "waiting", because its owner asked 14 days before. The API deletes it again by itself when it starts. But if an owner **cancelled** after the backup was made, that is lost too. So before the last command, look who is due and ask them:

```bash
docker compose exec db psql -U lawfirmos_owner -d lawfirmos \
  -c "SELECT id, name, deletion_due_at FROM firms WHERE deletion_due_at < now() + interval '1 day'"
```

To keep one, set its `deletion_due_at` to `NULL`. A backup older than 14 days can also bring back chambers that were deleted; `firm_deletions` on the old server lists them.

On the old server, first run `docker compose stop api backup`. Point the domain to the new address.

## Checked automatically

GitHub runs `deploy/test/stack-test.sh` after every push. It builds everything, signs up a chamber over HTTPS, makes a backup, restores it and compares both databases row by row. It does not check a real server, R2, a real certificate or SMS.
