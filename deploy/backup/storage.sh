# Used by `backup` and `restore`. Talks to the backup bucket.

# storage <path in the bucket> [curl options]. The key goes in through a pipe, so it is not in the process list.
storage() {
  path=$1
  shift
  printf 'user = "%s:%s"\n' "$BACKUP_ACCESS_KEY_ID" "$BACKUP_SECRET_ACCESS_KEY" |
    curl --config - --aws-sigv4 'aws:amz:auto:s3' --fail --silent --show-error \
      --retry 3 --connect-timeout 20 "$@" "$BACKUP_ENDPOINT/$BACKUP_BUCKET/$path"
}
