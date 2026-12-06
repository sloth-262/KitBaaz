-- The kit catalogue. Read and changed by src/lib/kits.ts; edited at /admin/kits/.
-- Prices are not here: they are in the Google Sheet's Prices tab, by code.
CREATE TABLE kits (
  code TEXT PRIMARY KEY,               -- supplier model code, e.g. QE001. Never changes: prices and orders use it
  series TEXT NOT NULL,                -- an id from SERIES in src/data/products.ts
  kind TEXT NOT NULL DEFAULT 'kit' CHECK (kind IN ('kit', 'expansion', 'accessory')),
  age_min INTEGER,                     -- NULL = not stated by the supplier
  name TEXT NOT NULL,                  -- English name
  name_bn TEXT NOT NULL,               -- Bangla name shown on the site
  summary_bn TEXT NOT NULL,
  requires_bn TEXT NOT NULL DEFAULT '', -- what the customer also needs
  learn_bn TEXT NOT NULL DEFAULT '',   -- these three: one item per line
  specs_bn TEXT NOT NULL DEFAULT '',
  box_bn TEXT NOT NULL DEFAULT '',
  photo TEXT,                          -- id of the photo in KIT_PHOTOS (src/lib/photos.ts); NULL = none yet
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  sort INTEGER NOT NULL,               -- order within the series
  version INTEGER NOT NULL DEFAULT 1   -- goes up with every change, so an old page cannot overwrite a newer one
) STRICT;
