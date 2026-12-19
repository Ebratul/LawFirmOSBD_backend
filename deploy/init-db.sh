#!/bin/sh
# Runs once, when the database is created. The API connects as this role. It is not the table owner
# and not a superuser, so Row-Level Security applies to every query it runs.
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v password="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE lawfirmos_app LOGIN PASSWORD :'password' NOSUPERUSER NOBYPASSRLS;
SQL
