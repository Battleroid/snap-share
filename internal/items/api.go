package items

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/clientip"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/web"
)

// ownItem loads {id} and checks the principal owns it (404 otherwise).
func (s *Service) ownItem(r *http.Request) (*auth.Principal, *Item, error) {
	p := auth.FromContext(r.Context())
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || p == nil {
		return nil, nil, ErrNotFound
	}
	it, err := s.Get(r.Context(), id)
	if err != nil {
		return nil, nil, err
	}
	if it.OwnerID != p.UserID {
		return nil, nil, ErrNotFound
	}
	return p, it, nil
}

func intParam(r *http.Request, name string, def, lo, hi int) int {
	v, err := strconv.Atoi(r.URL.Query().Get(name))
	if err != nil {
		return def
	}
	return max(lo, min(hi, v))
}

// apiList handles GET /api/v1/items?limit=&offset= and the list filters
// (filter.go): own items, newest first by default.
func (s *Service) apiList(w http.ResponseWriter, r *http.Request) error {
	p := auth.FromContext(r.Context())
	limit := intParam(r, "limit", 50, 1, 200)
	offset := intParam(r, "offset", 0, 0, 1<<30)
	f, err := ParseFilter(r.URL.Query())
	if err != nil {
		return err
	}
	list, total, err := s.Find(r.Context(), p.UserID, f, limit, offset)
	if err != nil {
		return err
	}
	if err := LoadGistFiles(r.Context(), s.d.DB.R, list...); err != nil {
		return err
	}
	prefs, _ := LoadPrefs(r.Context(), s.d.DB, p.UserID)
	out := make([]ItemJSON, 0, len(list))
	for _, it := range list {
		out = append(out, s.JSON(it, prefs.DirectLink))
	}
	web.JSON(w, http.StatusOK, map[string]any{"items": out, "total": total, "limit": limit, "offset": offset})
	return nil
}

func (s *Service) apiGet(w http.ResponseWriter, r *http.Request) error {
	p, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	if err := LoadGistFiles(r.Context(), s.d.DB.R, it); err != nil {
		return err
	}
	prefs, _ := LoadPrefs(r.Context(), s.d.DB, p.UserID)
	web.JSON(w, http.StatusOK, s.JSON(it, prefs.DirectLink))
	return nil
}

// patchReq fields are optional; a JSON null password clears it.
type patchReq struct {
	Title        *string         `json:"title"`
	Expires      *string         `json:"expires"`
	ExpiryAction *string         `json:"expiry_action"`
	Visibility   *string         `json:"visibility"`
	Password     json.RawMessage `json:"password"`
	Slug         *string         `json:"slug"`
	Filename     *string         `json:"filename"`
	TargetURL    *string         `json:"target_url"`
}

// readScope is the scope that lets a key read it through the API.
func readScope(it *Item) auth.Scope {
	if it.Kind == KindAlbum {
		return auth.ScopeAlbumsRead
	}
	return auth.ScopeItemsRead
}

// MayEdit reports whether p may change it, which p owns. An API key that
// cannot read it (no items:read, or albums:read for an album) may change
// only the items it created itself: the ShareX key edits nothing else.
func MayEdit(p *auth.Principal, it *Item) bool {
	return !p.ViaKey() || p.Can(readScope(it)) || (it.CreatedByKey != 0 && it.CreatedByKey == p.KeyID)
}

// apiPatch handles PATCH /api/v1/items/{id}: title, expiry, visibility,
// password set/clear, slug rename, a short link's target and, for a file, its
// filename (what it downloads as). A new filename passes the upload checks (SanitizeFilename,
// blocked extensions); the stored type stays, so a rename never changes how
// the file is served.
func (s *Service) apiPatch(w http.ResponseWriter, r *http.Request) error {
	p, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	if !MayEdit(p, it) {
		return ErrNotFound
	}
	ctx := r.Context()
	var req patchReq
	if err := web.DecodeJSON(w, r, 16<<10, &req); err != nil {
		return err
	}
	type set struct {
		col string
		val any
	}
	var sets []set
	if req.Title != nil {
		t := cleanText(*req.Title, 200)
		it.Title = t
		sets = append(sets, set{"title", t})
	}
	if req.TargetURL != nil {
		if it.Kind != KindLink {
			return web.Errorf(http.StatusBadRequest, "Only short links have a target.")
		}
		if err := mayPublish(p, it); err != nil {
			return err
		}
		target, err := NormalizeLink(*req.TargetURL)
		if err != nil {
			return err
		}
		it.TargetURL = target
		sets = append(sets, set{"target_url", target})
	}
	if req.Filename != nil {
		if it.Kind != KindFile {
			return web.Errorf(http.StatusBadRequest, "Only files can be renamed.")
		}
		name := SanitizeFilename(*req.Filename)
		if name == "" {
			return web.Errorf(http.StatusBadRequest, "Enter a file name.")
		}
		// Compared after cleaning, so sending the stored name back with
		// stray spaces is not a change.
		if name != it.Filename {
			if s.blockedName(name) {
				return errBlocked
			}
			it.Filename = name
			sets = append(sets, set{"filename", name})
		}
	}
	// keys: a key's expiry cap bounds every item it changes. Its items
	// must be deleted at expiry (private would clear the expiry and let the
	// key make them unlisted again with none), and a change of visibility,
	// or any change to an item without an expiry, re-applies the cap.
	kc := p.Constraints()
	capped := kc != nil && kc.MaxExpiry > 0
	if capped && req.ExpiryAction != nil && *req.ExpiryAction == ExpirePrivate {
		return ErrCappedPrivate
	}
	switch {
	case req.Expires != nil:
		if !validExpirySpec(*req.Expires) {
			return errExpiry
		}
		exp, err := parseExpiry(*req.Expires, s.now(), MaxExpiryDays.Get(s.d.Settings))
		if err != nil {
			return err
		}
		exp = kc.ClampExpiry(exp, s.now())
		sets = append(sets, set{"expires_at", nullMillis(exp)})
	case capped && (req.Visibility != nil || it.ExpiresAt == nil):
		if exp := kc.ClampExpiry(it.ExpiresAt, s.now()); exp != it.ExpiresAt {
			sets = append(sets, set{"expires_at", nullMillis(exp)})
		}
	}
	if capped && req.ExpiryAction == nil && it.ExpiryAction == ExpirePrivate {
		sets = append(sets, set{"expiry_action", ExpireDelete})
	}
	if req.ExpiryAction != nil {
		if *req.ExpiryAction != ExpireDelete && *req.ExpiryAction != ExpirePrivate {
			return web.Errorf(http.StatusBadRequest, "Expiry action must be delete or private.")
		}
		sets = append(sets, set{"expiry_action", *req.ExpiryAction})
	}
	if req.Visibility != nil {
		if *req.Visibility != string(Unlisted) && *req.Visibility != string(Private) {
			return web.Errorf(http.StatusBadRequest, "Visibility must be unlisted or private.")
		}
		// keys: a key that forces a visibility cannot change it either.
		if v := p.Constraints().ForcedVisibility(); v != "" && *req.Visibility != v {
			return web.Errorf(http.StatusForbidden, "This key can only make %s items.", v)
		}
		sets = append(sets, set{"visibility", *req.Visibility})
	}
	if len(req.Password) > 0 {
		var pw *string
		if err := json.Unmarshal(req.Password, &pw); err != nil {
			return web.Errorf(http.StatusBadRequest, "Password must be a string or null.")
		}
		if pw == nil || *pw == "" {
			sets = append(sets, set{"password_hash", nil})
		} else {
			h, err := s.HashPassword(*pw)
			if err != nil {
				return err
			}
			sets = append(sets, set{"password_hash", h})
		}
	}
	rename := ""
	if req.Slug != nil && *req.Slug != it.Slug {
		rename = *req.Slug
		if !ValidSlug(rename) {
			return errSlugInvalid
		}
		if IsReserved(rename, s.d.ExtraReserved...) {
			return errSlugReserved
		}
	}
	err = s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		if rename != "" {
			// Only the case changes: the slug stays this item's.
			if !strings.EqualFold(rename, it.Slug) {
				taken, err := s.slugTaken(ctx, tx, rename, p.UserID)
				if err != nil {
					return err
				}
				if taken {
					return errSlugTaken
				}
				if err := s.releaseSlugTx(ctx, tx, it.Slug, it.OwnerID); err != nil {
					return err
				}
				if _, err := tx.ExecContext(ctx, `DELETE FROM released_slugs WHERE slug = ?`, rename); err != nil {
					return err
				}
			}
			sets = append(sets, set{"slug", rename})
		}
		if len(sets) == 0 {
			return nil
		}
		q := "UPDATE items SET "
		args := make([]any, 0, len(sets)+2)
		for _, st := range sets {
			q += st.col + " = ?, " // #nosec G202 -- column names are constants above; values are bound
			args = append(args, st.val)
		}
		q += "updated_at = ? WHERE id = ? AND owner_id = ?"
		args = append(args, db.Millis(s.now()), it.ID, p.UserID)
		if _, err := tx.ExecContext(ctx, q, args...); err != nil {
			return err
		}
		return reindexTx(ctx, tx, it)
	})
	if err != nil {
		return err
	}
	fresh, err := s.Get(ctx, it.ID)
	if err != nil {
		return err
	}
	if err := LoadGistFiles(ctx, s.d.DB.R, fresh); err != nil {
		return err
	}
	prefs, _ := LoadPrefs(ctx, s.d.DB, p.UserID)
	web.JSON(w, http.StatusOK, s.JSON(fresh, prefs.DirectLink))
	return nil
}

func (s *Service) apiDelete(w http.ResponseWriter, r *http.Request) error {
	_, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	if err := s.Delete(r.Context(), it.ID); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (s *Service) dashboardDelete(w http.ResponseWriter, r *http.Request) error {
	_, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	page := 1
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if r.ParseForm() == nil {
		if n, err := strconv.Atoi(r.PostForm.Get("page")); err == nil && n > 1 {
			page = n
		}
	}
	if err := s.Delete(r.Context(), it.ID); err != nil {
		return err
	}
	http.Redirect(w, r, "/dashboard?page="+strconv.Itoa(page), http.StatusSeeOther)
	return nil
}

// Deletion by token (the ShareX DeletionURL /x#<token>).

type tokenReq struct {
	Token string `json:"token"`
}

func (s *Service) tokenItem(w http.ResponseWriter, r *http.Request) (*Item, error) {
	ip := clientip.From(r.Context())
	if !clientip.In(ip, s.d.Cfg.RateLimitExempt) {
		if ok, _ := s.deleteLimit.Allow("delete:" + clientip.LimitKey(ip)); !ok {
			return nil, web.Errorf(http.StatusTooManyRequests, "Too many requests. Try again in a minute.")
		}
	}
	var req tokenReq
	if err := web.DecodeJSON(w, r, 4<<10, &req); err != nil {
		return nil, err
	}
	if len(req.Token) < 32 || len(req.Token) > 128 {
		return nil, web.Errorf(http.StatusNotFound, "This deletion link is not valid.")
	}
	it, err := getItem(r.Context(), s.d.DB.R, `deletion_token_hash = ?`, tokenHash(req.Token))
	if errors.Is(err, ErrNotFound) || (err == nil && it.Expired(s.now())) {
		return nil, web.Errorf(http.StatusNotFound, "This deletion link is not valid.")
	}
	return it, err
}

func (s *Service) tokenLookup(w http.ResponseWriter, r *http.Request) error {
	it, err := s.tokenItem(w, r)
	if err != nil {
		return err
	}
	web.JSON(w, http.StatusOK, map[string]any{
		"name": it.Name(), "kind": it.Kind, "type": typeLabel(it), "size": it.Size, "size_text": web.HumanBytes(it.Size),
		"created_at": it.CreatedAt, "url": s.PublicURL(it.Slug),
	})
	return nil
}

func (s *Service) tokenDelete(w http.ResponseWriter, r *http.Request) error {
	it, err := s.tokenItem(w, r)
	if err != nil {
		return err
	}
	if err := s.Delete(r.Context(), it.ID); err != nil {
		return err
	}
	web.JSON(w, http.StatusOK, map[string]any{"deleted": true})
	return nil
}

// Sweep applies expiry actions to items whose expiry has passed: delete
// removes the item and its blobs, private hides it and clears the expiry.
// Access checks use expires_at on every request; this only cleans up.
func (s *Service) Sweep(ctx context.Context) error {
	for {
		now := db.Millis(s.now())
		type due struct {
			id     int64
			action string
		}
		list, err := queryAll(ctx, s.d.DB.R, `SELECT id, expiry_action FROM items WHERE expires_at IS NOT NULL AND expires_at <= ? LIMIT 200`,
			func(rows *sql.Rows) (due, error) {
				var d due
				err := rows.Scan(&d.id, &d.action)
				return d, err
			}, now)
		if err != nil {
			return err
		}
		if len(list) == 0 {
			return nil
		}
		for _, d := range list {
			var before *Item // for OnExpired
			if s.d.OnExpired != nil {
				before, _ = s.Get(ctx, d.id)
			}
			if d.action == ExpirePrivate {
				res, err := s.d.DB.W.ExecContext(ctx, `UPDATE items SET visibility = 'private', expires_at = NULL, updated_at = ?
					WHERE id = ? AND expires_at <= ?`, now, d.id, now)
				if err != nil {
					return err
				}
				if n, _ := res.RowsAffected(); n == 1 && before != nil {
					s.d.OnExpired(ctx, before, false)
				}
				continue
			}
			err := s.Delete(ctx, d.id)
			if err != nil && !errors.Is(err, ErrNotFound) {
				return err
			}
			if err == nil && before != nil {
				s.d.OnExpired(ctx, before, true)
			}
		}
		if len(list) < 200 || ctx.Err() != nil {
			return ctx.Err()
		}
		time.Sleep(10 * time.Millisecond) // let other writers in between batches
	}
}

// ExpiringWithin returns the items whose expiry falls in the next d,
// soonest first, at most 500 (statsui+notify: item.expiring).
func (s *Service) ExpiringWithin(ctx context.Context, d time.Duration) ([]*Item, error) {
	now := s.now()
	ids, err := queryAll(ctx, s.d.DB.R, `SELECT id FROM items WHERE expires_at > ? AND expires_at <= ?
		ORDER BY expires_at LIMIT 500`, func(rows *sql.Rows) (int64, error) {
		var id int64
		err := rows.Scan(&id)
		return id, err
	}, db.Millis(now), db.Millis(now.Add(d)))
	if err != nil {
		return nil, err
	}
	out := make([]*Item, 0, len(ids))
	for _, id := range ids {
		it, err := s.Get(ctx, id)
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, nil
}
