-- More photos of a kit, shown after the main one on its page.
-- Ids of photos in KIT_PHOTOS (src/lib/photos.ts), one per line.
ALTER TABLE kits ADD COLUMN more_photos TEXT NOT NULL DEFAULT '';
