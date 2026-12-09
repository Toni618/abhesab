-- ═════════════════════════════════════════════════════════════
-- آب‌حساب (ABHESAB AI) — مهاجرت PostGIS برای استقرار رسمی
-- اجرا پس از انتقال datasource به PostgreSQL:
--   psql "$DATABASE_URL" -f prisma/sql/postgis.sql
-- نقشه: ستون polygon (رشته JSON GeoJSON) → geography(Polygon,4326)
--        با ایندکس GIST + تریگر همگام‌سازی خودکار
-- ═════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS postgis;

-- ۱) ستون هندسی مشتق از ستون JSON موجود (کم‌درد برای مهاجرت)
ALTER TABLE "Field"
  ADD COLUMN IF NOT EXISTS geom geography(Polygon, 4326);

-- ۲) پرکردن اولیه از رشته polygon موجود
UPDATE "Field"
SET geom = ST_SetSRID(
      ST_MakePolygon(ST_GeomFromGeoJSON(
        json_build_object(
          'type', 'LineString',
          'coordinates', ("polygon"::jsonb -> 0)  -- حلقه بیرونی
        )
      )),
      4326)::geography
WHERE geom IS NULL AND jsonb_array_length("polygon"::jsonb) >= 4;

-- ۳) ایندکس فضایی GIST (الزام پرس‌وجوی همپوشانی صحنه ماهواره‌ای)
CREATE INDEX IF NOT EXISTS field_geom_gix ON "Field" USING GIST (geom);

-- ۴) ایندکس زمانی صحنه‌ها برای سری زمانی
CREATE INDEX IF NOT EXISTS scene_src_dt_ix ON "SatelliteScene" (source, "datetime" DESC);

-- ۵) تریگر همگام‌سازی: هر تغییر polygon → geom به‌روز شود
CREATE OR REPLACE FUNCTION field_sync_geom() RETURNS trigger AS $$
BEGIN
  IF NEW.polygon IS DISTINCT FROM OLD.polygon OR NEW.geom IS NULL THEN
    NEW.geom := ST_SetSRID(
      ST_MakePolygon(ST_GeomFromGeoJSON(
        json_build_object('type','LineString','coordinates',(NEW.polygon::jsonb -> 0))
      )),
      4326)::geography;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS field_sync_geom_trg ON "Field";
CREATE TRIGGER field_sync_geom_trg
  BEFORE INSERT OR UPDATE OF polygon ON "Field"
  FOR EACH ROW EXECUTE FUNCTION field_sync_geom();

-- ۶) پرس‌وجوی نمونه یافتن صحنه‌های پوشاننده یک قطعه (جایگزین فیلتر کدگذاری‌شده):
--    SELECT s."sceneId", s."datetime"
--    FROM "SatelliteScene" s
--    WHERE s.source = 'SENTINEL_2'
--      AND ST_Intersects(s.bbox_poly, f.geom);
-- (در استقرار رسمی ستون bbox_poly مشابه همین الگو برای SatelliteScene ساخته می‌شود.)
