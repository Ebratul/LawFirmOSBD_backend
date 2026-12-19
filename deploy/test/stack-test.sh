#!/bin/bash
# Starts everything in deploy/compose.yml with throwaway passwords, uses it, backs it up and restores it.
# GitHub runs it after every push. It needs ports 80 and 443 and about 3 GB of disk space.
set -euo pipefail
cd "$(dirname "$0")/.."

work=$(mktemp -d)
docker run --rm alpine:3 sh -c 'apk add -q --no-cache age >&2 && age-keygen 2>/dev/null' > "$work/key"
cat > "$work/env" <<EOF
DOMAIN=localhost
OPERATOR_NAME=Test Operator
OPERATOR_ADDRESS=1 Test Road, Dhaka
SUPPORT_PHONE=01712-345678
SERVER_COUNTRY=SG
LEGAL_DATE=2027-01-31
DB_OWNER_PASSWORD=$(openssl rand -hex 32)
DB_APP_PASSWORD=$(openssl rand -hex 32)
APP_SECRET=$(openssl rand -hex 32)
STORAGE_ENDPOINT=http://storage:7070
STORAGE_BUCKET=files
STORAGE_ACCESS_KEY_ID=test_key
STORAGE_SECRET_ACCESS_KEY=test_secret
BACKUP_ENDPOINT=http://storage:7070
BACKUP_BUCKET=backups
BACKUP_ACCESS_KEY_ID=test_key
BACKUP_SECRET_ACCESS_KEY=test_secret
BACKUP_PUBLIC_KEY=$(sed -n 's/^# public key: //p' "$work/key")
SMS_DRIVER=console
EOF

dc() { docker compose -p lawfirmosbd-stack-test --env-file "$work/env" -f compose.yml -f test/compose.yml "$@"; }
finish() {
  code=$?
  [ $code -eq 0 ] || dc logs --tail 60
  dc --profile tools down --volumes > /dev/null 2>&1
  exit $code
}
trap finish EXIT
ok() { echo "ok   $1"; }
fail() { echo "FAIL $1"; exit 1; }
visit() { curl --insecure --silent --show-error --max-time 20 "$@"; }
sql() { dc exec -T db psql -U lawfirmos_owner -At "$@"; }

dc --profile tools build --quiet
dc up -d --wait db storage
dc run --rm tools npm run -s db:deploy > "$work/log" || { cat "$work/log"; fail "migrations"; }
ok "migrations"

dc run --rm tools npm run -s storage:setup | tee "$work/log"
[ "$(grep -c '^ok' "$work/log")" = 8 ] || fail "file storage"
dc run --rm -e STORAGE_BUCKET=backups tools npm run -s storage:setup > /dev/null

dc up -d --wait --wait-timeout 180
ok "everything is up and healthy"

# The website, over HTTPS
site=https://localhost
visit "$site/api/v1/health" | grep '"status":"ok"' > /dev/null || fail "API through the website"
visit "$site/login" | grep 'lang="bn"' > /dev/null || fail "login page"
visit -D "$work/headers" -o /dev/null "$site/login"
grep -qi '^strict-transport-security' "$work/headers" || fail "HTTPS only"
grep -qi "^content-security-policy:.*script-src 'self' 'nonce-.*http://storage:7070" "$work/headers" || fail "script policy"
visit "$site/" | grep '01712-345678' > /dev/null || fail "landing page with the support phone"
visit "$site/privacy" > "$work/page"
grep -q 'Test Operator' "$work/page" || fail "privacy policy names the operator"
if grep -q 'data-draft' "$work/page"; then fail "an approved policy is shown as a draft"; fi
[ "$(visit -o /dev/null -w '%{http_code}' http://localhost/login)" = 308 ] || fail "http moves to https"
ok "website over HTTPS"

# Only Caddy may be reachable from outside
[ "$(docker ps --filter label=com.docker.compose.project=lawfirmosbd-stack-test --format '{{.Names}} {{.Ports}}' | grep -c -- '->')" = 1 ] ||
  fail "only one service has open ports"
ok "nothing else is open"

# `pk` names whom the API counts against. It must be the real address, whatever the visitor claims.
counted_as() { visit -D - -o /dev/null "$@" "$site/api/v1/health" | tr -d '\r' | sed -n 's/^ratelimit-policy:.*q=5000.*pk=:\([^:]*\):.*/\1/Ip' | head -1; }
mine=$(counted_as)
[ -n "$mine" ] || fail "the address limit is missing"
[ "$(counted_as -H 'X-Forwarded-For: 203.0.113.9')" = "$mine" ] || fail "a visitor can fake an address"
other=$(dc exec -T backup curl -ks -D - -o /dev/null --connect-to localhost:443:web:3000 http://localhost:443/api/v1/health | tr -d '\r' |
  sed -n 's/^ratelimit-policy:.*q=5000.*pk=:\([^:]*\):.*/\1/Ip' | head -1)
[ -n "$other" ] || fail "no answer from inside"
[ "$other" != "$mine" ] || fail "everyone is counted as one address"
ok "visitors are counted by their real address"

# A chamber signs up
post() { visit -c "$work/cookies" -b "$work/cookies" -H "origin: $site" -H 'content-type: application/json' -d "$2" "$site/api/v1$1"; }
post /auth/signup/otp '{"phone":"01712345678"}' > /dev/null
for _ in $(seq 20); do
  sms_code=$(dc logs --no-log-prefix api | grep -A1 'DEV SMS' | tail -1 | grep -oE '\b[0-9]{6}\b' | tail -1) || true
  [ -n "$sms_code" ] && break
  sleep 0.5
done
post /auth/signup "{\"phone\":\"01712345678\",\"code\":\"$sms_code\",\"name\":\"Test Owner\",\"firmName\":\"Test Chamber\",\"password\":\"courtroom morning tea\"}" |
  grep '"success":true' > /dev/null || fail "sign-up"
for n in 1 2 3; do post /clients "{\"type\":\"INDIVIDUAL\",\"name\":\"মক্কেল $n\"}" | grep '"success":true' > /dev/null || fail "client"; done
ok "a chamber with 3 clients"

# Backup and restore
dc exec -T backup backup
name=$(dc run --rm -T backup restore | tail -1)
# shellcheck disable=SC2016 # expanded inside the container
dc exec -T backup sh -c '. /usr/local/bin/storage.sh; storage "db/$1"' - "$name" > "$work/stored"
[ "$(head -c 21 "$work/stored")" = age-encryption.org/v1 ] || fail "the backup is not encrypted"
dc run --rm -T backup restore "$name" restored < "$work/key" | tee "$work/log"
grep -qx 'clients: 3' "$work/log" || fail "restored clients"
for what in --schema-only --data-only; do
  for database in lawfirmos restored; do
    dc exec -T db pg_dump -U lawfirmos_owner $what --exclude-table-data='*sessions' "$database" | grep -vE '^\\(un)?restrict ' > "$work/$database"
  done
  cmp "$work/lawfirmos" "$work/restored" || fail "restored copy differs ($what)"
done
[ "$(sql -d restored -c "SET ROLE lawfirmos_app; SELECT count(*) FROM clients" | tail -1)" = 0 ] || fail "row security after restoring"
ok "the restored copy has the same tables, rules and rows"

if dc run --rm -T backup restore "$name" lawfirmos < "$work/key" > /dev/null 2>&1; then fail "restore overwrote a database"; fi
docker run --rm alpine:3 sh -c 'apk add -q --no-cache age >&2 && age-keygen 2>/dev/null' > "$work/other-key"
if dc run --rm -T backup restore "$name" stolen < "$work/other-key" > /dev/null 2>&1; then fail "opened with another key"; fi
[ "$(sql -d lawfirmos -c 'SELECT count(*) FROM clients')" = 3 ] || fail "the live data changed"
ok "needs the right key and never overwrites"

if dc exec -T -e BACKUP_SECRET_ACCESS_KEY=wrong backup backup > /dev/null 2>&1; then fail "a failed upload looked like success"; fi
ok "a failed backup says so"

# With the real settings it must refuse to print login codes
if dc run --rm -T -e NODE_ENV=production api > "$work/log" 2>&1; then fail "production started without an SMS company"; fi
grep -q 'SMS_DRIVER' "$work/log" || fail "unexpected refusal: $(cat "$work/log")"
ok "refuses to go live without an SMS company"
