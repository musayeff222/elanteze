#!/usr/bin/env bash
# Run on a persistent worker with a PostgreSQL service and a public age recipient.
set -euo pipefail
umask 077
: "${PGSERVICE:?Set PostgreSQL service}" "${BACKUP_DIR:?Set private backup directory}" "${AGE_RECIPIENT:?Set age public recipient}"
mkdir -p "$BACKUP_DIR"
tmp=$(mktemp -d "$BACKUP_DIR/.work.XXXXXXXX")
trap 'rm -rf -- "$tmp" "$tmp.age"' EXIT
pg_dump --no-password --format=custom --file="$tmp/data.dump"
pg_restore --list "$tmp/data.dump" >/dev/null
if [[ ${UPLOAD_STORAGE:-disk} != database ]]; then
  : "${UPLOAD_DIR:?Set media path}"
  tar -C "$UPLOAD_DIR" -cf "$tmp/media.tar" .
fi
target="$BACKUP_DIR/elanteze-$(date -u +%Y%m%dT%H%M%SZ).tar.age"
tar -C "$tmp" -cf - . | age -r "$AGE_RECIPIENT" -o "$tmp.age"
test -s "$tmp.age"
mv "$tmp.age" "$target"
echo "Backup completed: $target"
# Optional monitoring for workers with permission to insert an audit marker.
if [[ ${REPORT_BACKUP:-off} == on ]]; then
  psql --no-password -X -v ON_ERROR_STOP=1 -c "INSERT INTO \"AuditLog\" (id, entity, action) VALUES (gen_random_uuid()::text, 'Backup', 'BACKUP_OK')"
fi
