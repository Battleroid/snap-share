package items

// Reading and replacing the text of pastes and gists under the same link:
// GET and PUT /api/v1/items/{id}/content. What GET answers can be sent back
// with PUT.

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/blob"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/web"
)

var (
	errNoText  = web.Errorf(http.StatusBadRequest, "This item has no text to read or change here.")
	errNotUTF8 = web.Errorf(http.StatusUnprocessableEntity, "This text is not valid UTF-8, so it can't be sent as JSON. Download it instead.")
)

// pasteContent is a paste's text in the content API.
type pasteContent struct {
	Content string `json:"content"`
	Name    string `json:"name"`
	Lang    string `json:"lang"`
}

// text reads a whole stored text (at most maxPasteBytes, as it was created).
func (s *Service) text(ctx context.Context, key string) (string, error) {
	b, ok, err := s.readBlob(ctx, key, maxPasteBytes)
	if errors.Is(err, blob.ErrNotFound) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", err
	}
	if !ok {
		return "", tooLarge(maxPasteBytes)
	}
	if !utf8.Valid(b) {
		return "", errNotUTF8
	}
	return string(b), nil
}

// apiContent handles GET /api/v1/items/{id}/content.
func (s *Service) apiContent(w http.ResponseWriter, r *http.Request) error {
	_, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	switch it.Kind {
	case KindPaste:
		src, err := s.text(ctx, it.BlobKey)
		if err != nil {
			return err
		}
		web.JSON(w, http.StatusOK, pasteContent{Content: src, Name: it.Filename, Lang: it.MetaString("lang")})
		return nil
	case KindGist:
		if err := LoadGistFiles(ctx, s.d.DB.R, it); err != nil {
			return err
		}
		files := make([]gistFileReq, 0, len(it.Files))
		for _, f := range it.Files {
			src, err := s.text(ctx, f.BlobKey)
			if err != nil {
				return err
			}
			files = append(files, gistFileReq{Name: f.Name, Lang: f.Lang, Content: src})
		}
		web.JSON(w, http.StatusOK, map[string]any{"files": files})
		return nil
	case KindFile: // text files can be read, not changed
		if TypeOf(it) != "text" {
			return errNoText
		}
		if it.Size > maxPasteBytes {
			return tooLarge(maxPasteBytes)
		}
		src, err := s.text(ctx, it.BlobKey)
		if err != nil {
			return err
		}
		web.JSON(w, http.StatusOK, pasteContent{Content: src, Name: it.Filename})
		return nil
	}
	return errNoText
}

// apiSetContent handles PUT /api/v1/items/{id}/content: new text for a paste,
// or a new list of files for a gist. The link, title and share options stay.
func (s *Service) apiSetContent(w http.ResponseWriter, r *http.Request) error {
	p, it, err := s.ownItem(r)
	if err != nil {
		return err
	}
	if !MayEdit(p, it) {
		return ErrNotFound
	}
	if !p.EmailVerified {
		return errUnverified
	}
	if it.Kind != KindPaste && it.Kind != KindGist {
		return errNoText
	}
	if err := mayPublish(p, it); err != nil {
		return err
	}
	if err := s.allowCreate(w, r, p); err != nil { // it costs what creating one does
		return err
	}
	lim, err := s.userLimits(r.Context(), s.d.DB.R, p.UserID)
	if err != nil {
		return err
	}
	limit := min(int64(maxPasteBytes), lim.maxUpload)
	if it.Kind == KindPaste {
		err = s.setPaste(w, r, p, it, limit)
	} else {
		err = s.setGist(w, r, p, it, limit)
	}
	if err != nil {
		return err
	}
	ctx := context.WithoutCancel(r.Context())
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

// mayPublish refuses new content from a key that forces a visibility on an
// item with the other one: a private-only key must not write to a public link.
func mayPublish(p *auth.Principal, it *Item) error {
	if v := p.Constraints().ForcedVisibility(); v != "" && string(it.Visibility) != v {
		return web.Errorf(http.StatusForbidden, "This key can only change %s items.", v)
	}
	return nil
}

// cappedExpiry is it's expiry and expiry action once p has changed it: a key
// with an expiry cap leaves nothing it touched without one (as in apiPatch).
func cappedExpiry(p *auth.Principal, it *Item, now time.Time) (*time.Time, string) {
	kc := p.Constraints()
	if kc == nil || kc.MaxExpiry <= 0 {
		return it.ExpiresAt, it.ExpiryAction
	}
	exp := it.ExpiresAt
	if exp == nil {
		exp = kc.ClampExpiry(nil, now)
	}
	return exp, ExpireDelete
}

// pasteChange is the new text of a paste. Without name or lang the paste
// keeps its own.
type pasteChange struct {
	Content string  `json:"content"`
	Name    *string `json:"name"`
	Lang    *string `json:"lang"`
}

// readPasteChange accepts JSON, or the text itself with name and lang in the
// query string.
func readPasteChange(w http.ResponseWriter, r *http.Request, limit int64) (pasteChange, error) {
	var c pasteChange
	switch mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mt {
	case "application/json":
		return c, web.DecodeJSON(w, r, 2*limit+64<<10, &c)
	case "multipart/form-data", "application/x-www-form-urlencoded":
		return c, web.Errorf(http.StatusUnsupportedMediaType, "Send the text as JSON or text/plain.")
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			return c, tooLarge(limit)
		}
		return c, err
	}
	c.Content = string(b)
	q := r.URL.Query()
	for k, dst := range map[string]**string{"name": &c.Name, "lang": &c.Lang} {
		if q.Has(k) {
			v := q.Get(k)
			*dst = &v
		}
	}
	return c, nil
}

func (s *Service) setPaste(w http.ResponseWriter, r *http.Request, p *auth.Principal, it *Item, limit int64) error {
	c, err := readPasteChange(w, r, limit)
	if err != nil {
		return err
	}
	src := []byte(c.Content)
	if strings.TrimSpace(c.Content) == "" {
		return web.Errorf(http.StatusBadRequest, "The paste is empty.")
	}
	if int64(len(src)) > limit {
		return tooLarge(limit)
	}
	name, lang := it.Filename, it.MetaString("lang")
	if c.Name != nil {
		if name = SanitizeFilename(*c.Name); name != it.Filename {
			lang = "" // a new name can mean a new language
		}
	}
	if name != "" && s.blockedName(name) {
		return errBlocked
	}
	if c.Lang != nil {
		lang = cleanText(*c.Lang, 64)
	}
	if err := s.d.Blobs.CheckFree(int64(len(src))); err != nil {
		return err
	}
	ctx := context.WithoutCancel(r.Context())
	n, err := s.storePaste(ctx, src, lang, name)
	if err != nil {
		return err
	}
	n.OwnerID = p.UserID
	meta, err := json.Marshal(n.Meta)
	if err != nil {
		return err
	}
	var old *Item
	var drop string
	err = s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		var err error
		if old, err = s.refundTx(ctx, tx, it); err != nil {
			return err
		}
		if err := s.chargeTx(ctx, tx, p.UserID, n.Size, old.Size); err != nil {
			return err
		}
		if drop, err = s.chargeRenderTx(ctx, tx, &n); err != nil {
			return err
		}
		exp, action := cappedExpiry(p, old, s.now())
		if _, err := tx.ExecContext(ctx, `UPDATE items SET filename = ?, mime = ?, size = ?, sha256 = ?, blob_key = ?,
			render_key = ?, render_size = ?, meta = json_patch(meta, ?), expires_at = ?, expiry_action = ?, updated_at = ? WHERE id = ?`,
			n.Filename, n.MIME, n.Size, n.SHA256, n.BlobKey, nullStr(n.RenderKey), n.RenderSize, string(meta),
			nullMillis(exp), action, db.Millis(s.now()), it.ID); err != nil {
			return fmt.Errorf("replace paste: %w", err)
		}
		_, err = tx.ExecContext(ctx, `UPDATE items_fts SET filename = ?, body = ? WHERE rowid = ?`, n.Filename, n.SearchText, it.ID)
		return err
	})
	if err != nil {
		s.dropBlobs(ctx, n.BlobKey, n.RenderKey, drop)
		return err
	}
	s.dropBlobs(ctx, drop, old.BlobKey, old.RenderKey)
	return nil
}

func (s *Service) setGist(w http.ResponseWriter, r *http.Request, p *auth.Principal, it *Item, limit int64) error {
	if mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mt != "application/json" {
		return web.Errorf(http.StatusUnsupportedMediaType, "Send gists as JSON (Content-Type: application/json).")
	}
	var req struct {
		Files []gistFileReq `json:"files"`
	}
	if err := web.DecodeJSON(w, r, 2*limit+64<<10, &req); err != nil {
		return err
	}
	plans, total, err := s.planGist(req.Files, limit)
	if err != nil {
		return err
	}
	if err := s.d.Blobs.CheckFree(total); err != nil {
		return err
	}
	ctx := context.WithoutCancel(r.Context())
	files, keys, err := s.storeGist(ctx, plans)
	if err != nil {
		s.dropBlobs(ctx, keys...)
		return err
	}
	var old *Item
	var drop []string
	err = s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		var err error
		if old, err = s.refundTx(ctx, tx, it); err != nil {
			return err
		}
		var renders int64
		if drop, renders, err = s.chargeGistTx(ctx, tx, p.UserID, total, old.Size, files); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM gist_files WHERE item_id = ?`, it.ID); err != nil {
			return err
		}
		if err := insertGistFiles(ctx, tx, it.ID, files); err != nil {
			return err
		}
		exp, action := cappedExpiry(p, old, s.now())
		if _, err := tx.ExecContext(ctx, `UPDATE items SET filename = ?, size = ?, render_size = ?, expires_at = ?, expiry_action = ?, updated_at = ? WHERE id = ?`,
			files[0].Name, total, renders, nullMillis(exp), action, db.Millis(s.now()), it.ID); err != nil {
			return fmt.Errorf("replace gist: %w", err)
		}
		_, err = tx.ExecContext(ctx, `UPDATE items_fts SET filename = ?, body = ? WHERE rowid = ?`, gistNames(files), gistSearchText(plans), it.ID)
		return err
	})
	if err != nil {
		s.dropBlobs(ctx, keys...)
		return err
	}
	for _, f := range old.Files {
		drop = append(drop, f.BlobKey, f.RenderKey)
	}
	s.dropBlobs(ctx, drop...)
	return nil
}

// refundTx reads it again inside tx, with a gist's files (another request
// may have changed or deleted it since), and takes its charge off its
// owner's usage. The caller charges the new content.
func (s *Service) refundTx(ctx context.Context, tx *sql.Tx, it *Item) (*Item, error) {
	cur, err := getItem(ctx, tx, `id = ? AND owner_id = ? AND kind = ?`, it.ID, it.OwnerID, string(it.Kind))
	if err != nil {
		return nil, err
	}
	if err := LoadGistFiles(ctx, tx, cur); err != nil {
		return nil, err
	}
	_, err = tx.ExecContext(ctx, `UPDATE users SET used_bytes = max(used_bytes - ?, 0) WHERE id = ?`, cur.charge(), cur.OwnerID)
	return cur, err
}

// chargeTx charges size bytes of content that replaces had bytes, already
// refunded. Content that does not grow always fits, also for someone over a
// quota that was lowered.
func (s *Service) chargeTx(ctx context.Context, tx *sql.Tx, owner, size, had int64) error {
	if size <= had {
		return settleTx(ctx, tx, owner, 0, size, s.now())
	}
	if _, err := s.reserveTx(ctx, tx, owner, size, true); err != nil {
		return err
	}
	return settleTx(ctx, tx, owner, size, size, s.now())
}

// dropBlobs deletes blobs nothing refers to any more; empty keys are skipped.
func (s *Service) dropBlobs(ctx context.Context, keys ...string) {
	for _, k := range keys {
		if k == "" {
			continue
		}
		if err := s.d.Blobs.Delete(ctx, k); err != nil {
			s.log.Warn("delete blob", "err", err)
		}
	}
}

// storePaste stores a paste's text and its render, and describes them: name,
// type, size, hash, keys, language and search text.
func (s *Service) storePaste(ctx context.Context, src []byte, lang, name string) (NewItem, error) {
	key, err := s.putBlob(ctx, src)
	if err != nil {
		return NewItem{}, err
	}
	lang = pickLang(lang, name)
	md := isMarkdownLang(lang) || strings.EqualFold(strings.TrimPrefix(extOf(name), "."), "md")
	renderKey, renderSize, used, err := s.renderText(ctx, src, lang, name, md)
	if err != nil {
		_ = s.d.Blobs.Delete(ctx, key)
		return NewItem{}, err
	}
	mimeType := "text/plain"
	if md {
		used, mimeType = "markdown", "text/markdown"
	}
	sum := sha256.Sum256(src)
	return NewItem{
		Kind: KindPaste, Filename: name, MIME: mimeType, Size: int64(len(src)), SHA256: hex.EncodeToString(sum[:]),
		BlobKey: key, RenderKey: renderKey, RenderSize: renderSize, Meta: map[string]any{"lang": used}, SearchText: excerpt(src),
	}, nil
}
