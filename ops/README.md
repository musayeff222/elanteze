# Elanteze maintenance

Use a persistent worker for daily backups. Keep PGSERVICE, PGSERVICEFILE, PGPASSFILE, BACKUP_DIR, UPLOAD_STORAGE and AGE_RECIPIENT in private worker settings. Use a dedicated service record for the intended database, a private off-site backup volume, compatible PostgreSQL clients and age. Keep the decryption key offline. For disk storage set UPLOAD_DIR too. Example crontab after setting those variables:

    15 2 * * * bash /srv/elanteze/ops/backup.sh

Periodically decrypt and extract into a private empty directory and restore with pg_restore into a disposable blank database. Verify records, logins and media. Monitor backup age and space. Do not configure cleanup until a restore has succeeded.

Database media inventory: psql -X -f ops/unused-media.sql
After review and backup, while writes are stopped: psql -X -v apply_cleanup=on -f ops/unused-media.sql

Production requires STAGING_MODE=false, FRONTEND_URL, CORS_ORIGIN, SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT, SMTP_FROM and separate database/JWT secrets. SMS is optional and requires an HTTPS relay accepting POST JSON with to and text, Authorization Bearer SMS_GATEWAY_TOKEN, 2xx only on acceptance. Set SMS_GATEWAY_URL for that relay. Do not connect a provider without checking this contract. Set VITE_HTTP_CHAT=true for Vercel previews. On persistent hosting start backend/dist/index.js with Socket.IO enabled, serve the frontend and proxy WebSocket upgrades. Test mail, password recovery, codes and real-time chat before opening production.

## Optional integrations

Keep all secrets in the deployment environment. Leave settings empty until the corresponding account is configured.

- Google login uses GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET with the exact callback `FRONTEND_URL/api/auth/google`. It accepts existing verified non-staff accounts with a Google-hosted verified address. It never creates accounts or bypasses suspension.
- Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (a monitored mailto address) together. Keep one key pair per environment. Users opt in from the device panel. Push is session-based for direct messages, offers and other notifications created through notify(). Bulk database-only alerts remain in the inbox. On logout the subscription is no longer eligible for delivery.
- Set CRON_SECRET privately for the scheduled GET /api/jobs/expiry. A worker must send the matching bearer token. The Vercel schedule is daily at 06:00 UTC and preview traffic also triggers periodic checks. Persistent Node deployments already run hourly checks. Verify actual execution independently before opening production.
- Do not expose PostgreSQL credentials to the browser. Backups require a separate private destination and a verified restore as described above.
Set REPORT_BACKUP=on only for a worker with psql and permission to insert a backup marker in "AuditLog". The dashboard flags recorded backups older than 36 hours. This marker records file creation only. Verify restores separately.

## Daily timer for a persistent systemd worker

Use either the crontab above or the timer. Install the app at /srv/elanteze and create a dedicated elanteze-backup service user with read access to the required database and media only. Mount private off-site storage at /var/backups/elanteze and grant the service user write access. Supply the variables above in a root-owned mode 0600 /etc/elanteze/backup.env file with BACKUP_DIR=/var/backups/elanteze. Service and password files must be readable by the service account, outside home directories. Keep the private age key off the worker.

Copy the .service and .timer files in ops to /etc/systemd/system. Run systemctl daemon-reload, then systemctl start elanteze-backup.service. Confirm a restore into an isolated database before enabling the schedule with systemctl enable --now elanteze-backup.timer. Check systemctl list-timers elanteze-backup.timer. The timer runs at 02:15 Baku time and catches up after downtime. It does not run on Vercel.
