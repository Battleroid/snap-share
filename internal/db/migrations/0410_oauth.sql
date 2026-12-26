-- Apps connected over OAuth (docs/mcp.md). A connection is an API key row of
-- kind 'oauth': its scopes, last use, items' created_by_key and revocation
-- work as for any key. It has no usable secret; its tokens are below, and
-- they are good for /mcp only.
ALTER TABLE api_keys ADD COLUMN kind TEXT NOT NULL DEFAULT 'key' CHECK (kind IN ('key', 'oauth'));

CREATE TABLE oauth_grants (
  key_id    INTEGER PRIMARY KEY REFERENCES api_keys (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL -- the app's metadata URL
) STRICT;

-- Authorization codes, kept until they expire so a second use is noticed.
CREATE TABLE oauth_codes (
  code_hash    TEXT PRIMARY KEY, -- SHA-256, hex
  user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id    TEXT NOT NULL,
  client_name  TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  challenge    TEXT NOT NULL,    -- PKCE S256
  scopes       TEXT NOT NULL CHECK (json_valid(scopes)),
  expires_at   INTEGER NOT NULL,
  used_at      INTEGER,
  key_id       INTEGER REFERENCES api_keys (id) ON DELETE SET NULL -- the connection it made
) STRICT;
CREATE INDEX oauth_codes_expiry ON oauth_codes (expires_at);
CREATE INDEX oauth_codes_user ON oauth_codes (user_id);
CREATE INDEX oauth_codes_key ON oauth_codes (key_id);

-- Used refresh tokens stay until they expire, so a replayed one is noticed.
CREATE TABLE oauth_tokens (
  token_hash TEXT PRIMARY KEY, -- SHA-256, hex
  key_id     INTEGER NOT NULL REFERENCES api_keys (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
  expires_at INTEGER NOT NULL,
  used_at    INTEGER -- refresh tokens: when it was exchanged; 0 when a retry replaced it
) STRICT;
CREATE INDEX oauth_tokens_key ON oauth_tokens (key_id);
CREATE INDEX oauth_tokens_expiry ON oauth_tokens (expires_at);
