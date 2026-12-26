-- The order an album page shows its members in by default. 'custom' is the
-- owner's own order (album_items.position); '-desc' reverses an order. It is
-- for the page only: covers, embeds and the API always use the custom order.

ALTER TABLE album_prefs ADD COLUMN sort TEXT NOT NULL DEFAULT 'custom' CHECK (sort IN (
  'custom', 'custom-desc', 'added', 'added-desc', 'created', 'created-desc',
  'name', 'name-desc', 'kind', 'kind-desc', 'size', 'size-desc'));
