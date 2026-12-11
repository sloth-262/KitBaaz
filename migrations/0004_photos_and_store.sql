-- Storage that Cloudflare used to provide, now in the same database as the kits.

-- Kit photos (kitbaaz/photos.py): two JPEGs per photo, <id>.jpg and <id>-s.jpg.
-- expires_at: set when no kit uses the photo any more (unix seconds); NULL = kept.
CREATE TABLE IF NOT EXISTS photos (
  file TEXT PRIMARY KEY,
  data BLOB NOT NULL,
  expires_at INTEGER
) STRICT;

-- Small values that expire (kitbaaz/store.py): the last copy of the site data,
-- wrong-password counts, open online payment attempts.
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  meta TEXT,               -- JSON, for open payment attempts
  expires_at INTEGER       -- unix seconds; NULL = kept
) STRICT;
