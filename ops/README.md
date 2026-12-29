# Elanteze maintenance

Use a persistent worker for daily backups. Keep PGSERVICE, PGSERVICEFILE, PGPASSFILE, BACKUP_DIR, UPLOAD_STORAGE and AGE_RECIPIENT in private worker settings. Use a dedicated service record for the intended database, a private off-site backup volume, compatible PostgreSQL clients and age. Keep the decryption key offline. For disk storage set UPLOAD_DIR too. Example crontab after setting those variables:

    15 2 * * * bash /srv/elanteze/ops/backup.sh

Periodically decrypt and extract into a private empty directory and restore with pg_restore into a disposable blank database. Verify records, logins and media. Monitor backup age and space. Do not configure cleanup until a restore has succeeded.

Database media inventory: psql -X -f ops/unused-media.sql
After review and backup, while writes are stopped: psql -X -v apply_cleanup=on -f ops/unused-media.sql

Production requires STAGING_MODE=false, FRONTEND_URL, CORS_ORIGIN, SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT, SMTP_FROM and separate database/JWT secrets. SMS is optional and requires an HTTPS relay accepting POST JSON with to and text, Authorization Bearer SMS_GATEWAY_TOKEN, 2xx only on acceptance. Set SMS_GATEWAY_URL for that relay. Do not connect a provider without checking this contract. Set VITE_HTTP_CHAT=true for Vercel previews. On persistent hosting start backend/dist/index.js with Socket.IO enabled, serve the frontend and proxy WebSocket upgrades. Test mail, password recovery, codes and real-time chat before opening production.
