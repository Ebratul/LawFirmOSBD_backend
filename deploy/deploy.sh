#!/bin/sh
# Puts the newest version of both projects on this server. Run it on the server: sh deploy/deploy.sh
set -eu

# A function, because the pull may replace this file while it runs.
main() {
  cd "$(dirname "$0")"
  git pull --ff-only
  git -C ../../LawFirmOSBD_frontend pull --ff-only

  # Everything is built, and the data is safe, before anything changes.
  docker compose --profile tools build --pull
  docker compose up -d --wait db
  docker compose run --rm backup backup
  docker compose run --rm tools npm run db:deploy
  docker compose up -d --wait --wait-timeout 180

  docker compose ps
  echo "Deployed backend $(git rev-parse --short HEAD), frontend $(git -C ../../LawFirmOSBD_frontend rev-parse --short HEAD)"
}
main
exit
