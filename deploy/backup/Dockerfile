# The same major version as the database, so pg_dump understands it.
FROM postgres:17-alpine
RUN apk add --no-cache age curl
COPY --chmod=755 storage.sh backup restore schedule /usr/local/bin/
USER postgres
# Healthy while the last good backup is less than 8 hours old.
HEALTHCHECK --interval=1m --start-period=2m CMD find /tmp/last-backup -mmin -480 | grep -q .
ENTRYPOINT []
CMD ["schedule"]
