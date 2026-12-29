-- Run with psql. Dry run unless explicitly requested after a verified backup.
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE candidates ON COMMIT DROP AS
WITH used(url) AS (
 SELECT "storeLogo" FROM "User" UNION SELECT "storeCover" FROM "User" UNION SELECT data::text FROM "Draft" UNION
 SELECT url FROM "ListingImage" UNION SELECT "thumbnailUrl" FROM "ListingImage"
 UNION SELECT url FROM "ListingVideo" UNION SELECT "avatarUrl" FROM "User"
 UNION SELECT "imageUrl" FROM "Message" UNION SELECT "imageUrl" FROM "Banner"
 UNION SELECT "imageUrl" FROM "Category" UNION SELECT value FROM "SiteSetting"
)
SELECT name FROM "StagingUpload" u
WHERE u."createdAt" < now() - interval '7 days'
AND NOT EXISTS (SELECT 1 FROM used WHERE strpos(url,replace(u.name,'_thumb.webp','.webp'))>0 OR strpos(url,replace(u.name,'.webp','_thumb.webp'))>0 OR strpos(url,u.name)>0);
SELECT count(*) AS unused FROM candidates;
\if :{?apply_cleanup}
\if :apply_cleanup
DELETE FROM "StagingUpload" u USING candidates c WHERE u.name=c.name;
\endif
\endif
COMMIT;
