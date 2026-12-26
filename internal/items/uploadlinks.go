package items

// One-time upload links: POST /api/v1/upload-links makes a URL that takes one
// file within UploadLinkTTL, without credentials, as if its creator had
// uploaded it. An agent or a build hands it to a plain curl -T, so the API
// key never leaves the place it is kept.

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/web"
)

// UploadLinkTTL is how long an upload link waits for its upload to start.
const UploadLinkTTL = 15 * time.Minute

var (
	errLinkGone   = web.Errorf(http.StatusNotFound, "This upload link is not valid or has expired.")
	errLinkUsed   = web.Errorf(http.StatusGone, "This upload link has already been used.")
	errLinkAlbums = web.Errorf(http.StatusBadRequest, "Upload links can't add to an album here.")
)

// LinkHooks are what upload links need from the keys and albums packages.
type LinkHooks struct {
	// Principal is the creator as they are now: the user, through the API key
	// key when it is not 0. It fails when either may no longer be used, or not
	// from the address in ctx.
	Principal func(ctx context.Context, user, key int64) (*auth.Principal, error)
	// MayAdd checks that p may add its items to album; Add appends one.
	MayAdd func(ctx context.Context, p *auth.Principal, album int64) error
	Add    func(ctx context.Context, owner, album, item int64) error
}

// SetLinkHooks installs the hooks. Call it before serving; without a
// Principal every upload link is refused.
func (s *Service) SetLinkHooks(h LinkHooks) { s.hooks.links = h }

type uploadLinkReq struct {
	AlbumID int64 `json:"album_id"`
	options
}

// createUploadLink handles POST /api/v1/upload-links. The options are checked
// and fixed now; the file gets them when it arrives.
func (s *Service) createUploadLink(w http.ResponseWriter, r *http.Request) error {
	p, err := creator(r)
	if err != nil {
		return err
	}
	if err := s.allowCreate(w, r, p); err != nil {
		return err
	}
	ctx := r.Context()
	var req uploadLinkReq
	if r.ContentLength != 0 {
		if err := web.DecodeJSON(w, r, 16<<10, &req); err != nil {
			return err
		}
	}
	if req.AlbumID != 0 {
		if s.hooks.links.MayAdd == nil {
			return errLinkAlbums
		}
		if err := s.hooks.links.MayAdd(ctx, p, req.AlbumID); err != nil {
			return err
		}
	}
	lim, err := s.userLimits(ctx, s.d.DB.R, p.UserID)
	if err != nil {
		return err
	}
	prefs, err := LoadPrefs(ctx, s.d.DB, p.UserID)
	if err != nil {
		return err
	}
	opts, err := s.resolve(ctx, p.UserID, prefs, req.options, KindFile)
	if err != nil {
		return err
	}
	b, err := json.Marshal(opts)
	if err != nil {
		return err
	}
	tok, hash := newToken()
	now := s.now()
	exp := now.Add(UploadLinkTTL).UTC().Truncate(time.Millisecond)
	if err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO upload_links (token_hash, owner_id, key_id, album_id, options, created_at, expires_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)`, hash, p.UserID, nullInt(p.KeyID), nullInt(req.AlbumID), string(b), db.Millis(now), db.Millis(exp))
		return err
	}); err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "no-store")
	out := map[string]any{
		"url": s.origin() + "/api/v1/upload-links/" + tok + "/", "method": http.MethodPut,
		"expires_at": exp, "max_bytes": lim.maxUpload,
	}
	if req.AlbumID != 0 {
		out["album_id"] = req.AlbumID
	}
	web.JSON(w, http.StatusCreated, out)
	return nil
}

type uploadLink struct {
	owner, key, album int64
	options           resolved
}

// takeLink marks the link used and returns it.
func (s *Service) takeLink(ctx context.Context, hash string) (*uploadLink, error) {
	var l uploadLink
	err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		var key, album, used sql.NullInt64
		var opts string
		now := db.Millis(s.now())
		err := tx.QueryRowContext(ctx, `SELECT owner_id, key_id, album_id, options, used_at FROM upload_links WHERE token_hash = ? AND expires_at > ?`, hash, now).
			Scan(&l.owner, &key, &album, &opts, &used)
		if errors.Is(err, sql.ErrNoRows) {
			return errLinkGone
		}
		if err != nil {
			return err
		}
		if used.Valid {
			return errLinkUsed
		}
		l.key, l.album = key.Int64, album.Int64
		if err := json.Unmarshal([]byte(opts), &l.options); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE upload_links SET used_at = ? WHERE token_hash = ?`, now, hash)
		return err
	})
	return &l, err
}

// uploadByLink handles PUT /api/v1/upload-links/{token}/{filename} with the
// file as the body. An upload that fails gives the link back, so it can be
// tried again until the link expires.
func (s *Service) uploadByLink(w http.ResponseWriter, r *http.Request) error {
	ctx := r.Context()
	hash := tokenHash(r.PathValue("token"))
	l, err := s.takeLink(ctx, hash)
	if err != nil {
		return err
	}
	done := false
	defer func() {
		if done {
			return
		}
		if _, err := s.d.DB.W.ExecContext(context.WithoutCancel(ctx), `UPDATE upload_links SET used_at = NULL WHERE token_hash = ?`, hash); err != nil {
			s.log.Error("release upload link", "err", err)
		}
	}()
	// The creator's rights as they are now: an account disabled or a key
	// revoked since the link was made ends it.
	if s.hooks.links.Principal == nil {
		return errLinkGone
	}
	p, err := s.hooks.links.Principal(ctx, l.owner, l.key)
	switch {
	case errors.Is(err, auth.ErrForbiddenNetwork):
		return web.Errorf(http.StatusForbidden, "This upload link can't be used from your network.")
	case errors.Is(err, auth.ErrInvalidCredentials):
		return errLinkGone
	case err != nil:
		return err
	case !p.EmailVerified || !p.Can(auth.ScopeItemsWrite):
		return errLinkGone
	}
	ctx = auth.WithPrincipal(ctx, p)
	r = r.WithContext(ctx)
	if l.album != 0 {
		if err := s.hooks.links.MayAdd(ctx, p, l.album); err != nil {
			return err
		}
	}
	if err := s.allowCreate(w, r, p); err != nil {
		return err
	}
	it, tok, err := s.receive(w, r, p, func() (resolved, error) { return l.options, nil })
	if err != nil {
		return err
	}
	done = true
	if l.album != 0 {
		if err := s.hooks.links.Add(context.WithoutCancel(ctx), p.UserID, l.album, it.ID); err != nil {
			s.log.Warn("add upload to album", "item", it.ID, "album", l.album, "err", err)
		}
	}
	s.respondCreated(w, r, it, tok)
	return nil
}
