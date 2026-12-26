-- The admin content list, across owners, in its default order (newest first).
CREATE INDEX items_created ON items (created_at DESC, id DESC);
