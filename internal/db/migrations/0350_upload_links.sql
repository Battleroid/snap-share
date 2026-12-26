-- One-time upload links (POST /api/v1/upload-links): each takes one file, as
-- its creator, until expires_at. Rows are purged once expired.
CREATE TABLE upload_links (
  token_hash TEXT PRIMARY KEY,           -- SHA-256 hex of the token in the URL
  owner_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key_id     INTEGER,                    -- the API key that made it (NULL: a browser session)
  album_id   INTEGER,                    -- the album the file joins
  options    TEXT NOT NULL DEFAULT '{}', -- JSON: expiry, visibility, password hash, naming
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER                     -- set while an upload runs and once it is in
) STRICT;
CREATE INDEX upload_links_owner ON upload_links (owner_id);
CREATE INDEX upload_links_expires ON upload_links (expires_at);
