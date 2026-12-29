ALTER TYPE "NotificationType" ADD VALUE 'SEARCH_MATCH';
CREATE TABLE "SavedSearch" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "query" TEXT NOT NULL, "filters" JSONB NOT NULL,
 "enabled" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "SavedSearch_userId_query_key" ON "SavedSearch" ("userId","query");
ALTER TABLE "Listing" ADD COLUMN "publishedPrice" DECIMAL(12,2), ADD COLUMN "riskReason" TEXT;
UPDATE "Listing" SET "publishedPrice"="price" WHERE "status" IN ('ACTIVE','SOLD','EXPIRED','HIDDEN');

-- Keep notifications atomic with publication, including bulk approvals and restores.
CREATE FUNCTION alver_publish() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 previous_price numeric;
 category_slug text;
 sub_slug text;
 city_slug text;
 district_slug text;
BEGIN
 IF NEW.status <> 'ACTIVE' OR NEW."expiresAt" <= now() OR NEW.slug LIKE 'tmp-%' AND NEW."searchText"='' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN previous_price:=OLD."publishedPrice"; END IF;
 IF previous_price IS NOT DISTINCT FROM NEW.price THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."userId" AND NOT "isBlocked" AND "deletedAt" IS NULL) THEN RETURN NEW; END IF;
 NEW."publishedPrice":=NEW.price;
 IF previous_price IS NULL THEN
   SELECT slug INTO category_slug FROM "Category" WHERE id=NEW."categoryId";
   SELECT slug INTO sub_slug FROM "Category" WHERE id=NEW."subcategoryId";
   SELECT slug INTO city_slug FROM "City" WHERE id=NEW."cityId";
   SELECT slug INTO district_slug FROM "District" WHERE id=NEW."districtId";
   INSERT INTO "Notification" (id,"userId",type,title,body,link)
   SELECT gen_random_uuid()::text,recipient,'SEARCH_MATCH','Axtarışınıza uyğun yeni elan',
     NEW.title || ' · ' || NEW.price || ' AZN','/elan/' || NEW.slug
   FROM (
     SELECT DISTINCT s."userId" recipient FROM "SavedSearch" s JOIN "User" u ON u.id=s."userId"
     WHERE s.enabled AND NOT u."isBlocked" AND u."deletedAt" IS NULL AND s."userId"<>NEW."userId"
     AND strpos(NEW."searchText",coalesce(filters->>'q',''))>0
     AND strpos(lower(coalesce(NEW.brand,'')),lower(coalesce(filters->>'brend','')))>0
     AND (NOT filters?'kateqoriya' OR filters->>'kateqoriya' IN (NEW."categoryId",category_slug))
     AND (NOT filters?'alt' OR filters->>'alt' IN (NEW."subcategoryId",sub_slug))
     AND (NOT filters?'seher' OR filters->>'seher' IN (NEW."cityId",city_slug))
     AND (NOT filters?'rayon' OR filters->>'rayon' IN (NEW."districtId",district_slug))
     AND (NOT filters?'veziyyet' OR filters->>'veziyyet'=NEW.condition::text)
     AND (NOT filters?'min' OR NEW.price >= (filters->>'min')::numeric)
     AND (NOT filters?'max' OR NEW.price <= (filters->>'max')::numeric)
     AND NEW."createdAt" >= CASE filters->>'tarix' WHEN 'bu-gun' THEN date_trunc('day',now())
       WHEN 'hefte' THEN now()-interval '7 days' WHEN 'ay' THEN now()-interval '1 month' ELSE '-infinity'::timestamp END
   ) hits;
 ELSIF NEW.price < previous_price THEN
   INSERT INTO "Notification" (id,"userId",type,title,body,link)
   SELECT gen_random_uuid()::text,u.id,'FAVORITE_PRICE_CHANGE','Favori elanın qiyməti düşdü',
     NEW.title || ' · ' || previous_price || ' → ' || NEW.price || ' AZN','/elan/' || NEW.slug
   FROM "Favorite" f JOIN "User" u ON u.id=f."userId"
   WHERE f."listingId"=NEW.id AND u.id<>NEW."userId" AND NOT u."isBlocked" AND u."deletedAt" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER alver_publish_trigger BEFORE INSERT OR UPDATE OF status,price,slug ON "Listing"
FOR EACH ROW EXECUTE FUNCTION alver_publish();
