package items

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/blob"
	"github.com/Battleroid/snap-share/internal/clientip"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/stats"
	"github.com/Battleroid/snap-share/internal/web"
)

// dispatch is the router fallback: /{slug}[.ext][/raw|/download|/thumb|/preview|/player|/embed].
func (s *Service) dispatch(w http.ResponseWriter, r *http.Request) {
	slug, m, ok := parsePath(r.URL.Path)
	if !ok || IsReserved(slug, s.d.ExtraReserved...) {
		s.notFound(w, r)
		return
	}
	if s.onRawHost(r) {
		if m == modePage {
			http.Redirect(w, r, s.origin()+r.URL.RequestURI(), http.StatusFound) // #nosec G710 -- fixed origin, path only
			return
		}
		s.serveRawHost(w, r, slug, m)
		return
	}
	it, err := s.GetBySlug(r.Context(), slug)
	if err != nil {
		if !errors.Is(err, ErrNotFound) {
			s.log.Error("load item", "err", err)
		}
		s.notFound(w, r)
		return
	}
	owner := IsOwner(auth.FromContext(r.Context()), it)
	if it.Expired(s.now()) || (it.Visibility == Private && !owner) {
		s.notFound(w, r)
		return
	}
	switch m {
	case modePage:
		s.sharePage(w, r, it, owner)
		return
	case modePlayer:
		s.playerPage(w, r, it)
		return
	}
	s.serveContent(w, r, it, m, owner)
}

// Slug miss budgets: every 404 in the public slug namespace (unknown,
// reserved, expired or private slugs, missing content) spends one from the
// client's address (clientip.LimitKey) and one from a budget shared by all
// addresses; past either, misses get 429. Hits never spend them.
const (
	MissesPerMinute    = 30   // per address, also the burst
	MissesPerMinuteAll = 1200 // all addresses together, also the burst
)

// notFound answers 404, rate-limiting clients that probe for slugs.
func (s *Service) notFound(w http.ResponseWriter, r *http.Request) {
	ip := clientip.From(r.Context())
	if !clientip.In(ip, s.d.Cfg.RateLimitExempt) {
		ok, wait := s.missLimit.Allow("miss:" + clientip.LimitKey(ip))
		if ok {
			ok, wait = s.missAll.Allow("all")
		}
		if !ok {
			w.Header().Set("Retry-After", strconv.Itoa(max(1, int(wait.Seconds()+0.999))))
			if s.onRawHost(r) {
				web.SetRawHeaders(w.Header())
				http.Error(w, "Too many requests.", http.StatusTooManyRequests)
				return
			}
			s.d.Errors.Error(w, r, http.StatusTooManyRequests, "Too many requests. Try again in a minute.")
			return
		}
	}
	if s.onRawHost(r) {
		web.SetRawHeaders(w.Header())
		http.Error(w, "Not found.", http.StatusNotFound)
		return
	}
	s.d.Errors.NotFound(w, r)
}

func isNavigation(r *http.Request) bool {
	if d := r.Header.Get("Sec-Fetch-Dest"); d != "" {
		return d == "document"
	}
	return strings.Contains(r.Header.Get("Accept"), "text/html")
}

// locked answers a content request for a password-protected item this
// request has not unlocked: a navigation goes to the share page (the unlock
// form), anything else gets 403. It reports whether it answered.
func (s *Service) locked(w http.ResponseWriter, r *http.Request, it *Item, owner bool) bool {
	if it.PasswordHash == "" || owner || s.unlocked(r, it) {
		return false
	}
	if isNavigation(r) {
		http.Redirect(w, r, "/"+it.Slug, http.StatusSeeOther)
		return true
	}
	s.d.Errors.Error(w, r, http.StatusForbidden, "This item is password protected.")
	return true
}

// serveContent serves raw/download/thumb/preview on the app origin.
func (s *Service) serveContent(w http.ResponseWriter, r *http.Request, it *Item, m mode, owner bool) {
	if it.Kind == KindGist {
		s.serveGist(w, r, it, m, owner)
		return
	}
	if it.BlobKey == "" {
		s.notFound(w, r)
		return
	}
	if s.locked(w, r, it, owner) {
		return
	}
	if s.d.Cfg.RawURL != nil {
		w.Header().Set("Cache-Control", "private, no-store")
		http.Redirect(w, r, s.contentURL(it, m, true), http.StatusFound)
		return
	}
	s.writeContent(w, r, it, m, owner)
}

// serveRawHost serves content on the separate raw origin. Unprotected items
// need only the link; protected ones need a valid signature.
func (s *Service) serveRawHost(w http.ResponseWriter, r *http.Request, slug string, m mode) {
	it, err := s.GetBySlug(r.Context(), slug)
	if err == nil && it.Kind == KindGist && !it.Expired(s.now()) {
		s.serveGistRaw(w, r, it, m)
		return
	}
	if err != nil || it.Expired(s.now()) || it.BlobKey == "" {
		s.notFound(w, r)
		return
	}
	if it.Protected() && !s.validSignature(r.URL.Query(), it) {
		s.notFound(w, r)
		return
	}
	s.writeContent(w, r, it, m, false)
}

// pdfCSP keeps PDFs inert without the sandbox directive, which stops
// Chromium's viewer from rendering them.
func (s *Service) pdfCSP(r *http.Request) string {
	ancestors := "'none'"
	if s.onRawHost(r) {
		ancestors = s.origin()
	}
	return "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors " + ancestors
}

func downloadName(it *Item) string {
	if it.Filename != "" {
		return it.Filename
	}
	if e := it.Ext(); e != "" {
		return it.Slug + "." + e
	}
	return it.Slug
}

// writeContent streams a blob with the isolation headers.
func (s *Service) writeContent(w http.ResponseWriter, r *http.Request, it *Item, m mode, owner bool) {
	key := it.BlobKey
	switch m {
	case modeThumb:
		key = it.ThumbKey
	case modePreview:
		key = it.PreviewKey
	case modeEmbed:
		key = it.EmbedKey
	}
	if key == "" {
		s.notFound(w, r)
		return
	}
	f, err := s.d.Blobs.Open(r.Context(), key)
	if err != nil {
		if !errors.Is(err, blob.ErrNotFound) {
			s.log.Error("open blob", "item", it.ID, "err", err)
		}
		s.notFound(w, r)
		return
	}
	defer func() { _ = f.Close() }()

	h := w.Header()
	ctype := servedType(it.MIME)
	etag := `"` + it.SHA256 + `"`
	cache := "private, no-cache"
	name := downloadName(it)
	if m == modeThumb || m == modePreview || m == modeEmbed {
		head := make([]byte, 512)
		n, _ := io.ReadFull(f, head)
		if _, err := f.Seek(0, io.SeekStart); err != nil {
			s.notFound(w, r)
			return
		}
		ctype = derivedType(sniff(head[:n], ""))
		etag, cache = `"`+key+`"`, "private, max-age=3600"
		name = derivedName(name, ctype)
	}
	if it.SHA256 == "" {
		etag = `"` + key + `"`
	}
	if ctype == "application/pdf" && m == modeRaw {
		h.Set("Content-Security-Policy", s.pdfCSP(r))
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Cross-Origin-Resource-Policy", "cross-origin")
		h.Set("X-Robots-Tag", "noindex")
		h.Del("Cross-Origin-Opener-Policy")
		if s.onRawHost(r) {
			h.Del("X-Frame-Options")
		}
	} else {
		web.SetRawHeaders(h)
	}
	disp := "inline"
	if m == modeDownload {
		disp = "attachment"
	}
	h.Set("Content-Type", ctype)
	h.Set("Content-Disposition", contentDisposition(disp, name))
	h.Set("ETag", etag)
	h.Set("Cache-Control", cache)
	if m == modeRaw || m == modeDownload {
		s.countContent(r, it, m, owner)
	}
	s.recordEvent(r, it, m, owner)
	mod := it.CreatedAt
	if it.Kind != KindFile {
		mod = it.UpdatedAt // a paste's text can be replaced
	}
	http.ServeContent(w, r, "", mod, f)
}

// derivedName is name with the extension of a thumbnail's, teaser's or
// preview copy's own type: a JPEG poster is not clip.mp4.
func derivedName(name, ctype string) string {
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/avif": ".avif",
		"image/gif": ".gif", "video/mp4": ".mp4", "video/webm": ".webm"}[ctype]
	if ext == "" {
		return name
	}
	return strings.TrimSuffix(name, path.Ext(name)) + ext
}

// derivedType limits thumbnails, teasers and preview copies to image and video types.
func derivedType(t string) string {
	switch t {
	case "image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm":
		return t
	}
	return "application/octet-stream"
}

// unlockForm handles POST /unlock/{slug}.
func (s *Service) unlock(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	it, err := s.GetBySlug(r.Context(), slug)
	if err != nil || it.Expired(s.now()) || (it.Visibility == Private && !IsOwner(auth.FromContext(r.Context()), it)) {
		s.notFound(w, r)
		return
	}
	if it.PasswordHash == "" {
		http.Redirect(w, r, "/"+it.Slug, http.StatusSeeOther)
		return
	}
	ip := clientip.From(r.Context())
	limited := !clientip.In(ip, s.d.Cfg.RateLimitExempt)
	itemKey := "unlock-item:" + strconv.FormatInt(it.ID, 10)
	// The item's failure budget is shared by every address: once it is
	// spent, nobody gets another guess at this item for a while. A failure is
	// reserved before hashing, so parallel guesses cannot all pass a check
	// first, and given back unless the attempt turns out a wrong password.
	failed := false
	if limited {
		undo, ok, wait := s.unlockItemLimit.Reserve(itemKey)
		if !ok {
			s.unlockTooMany(w, r, it, wait)
			return
		}
		defer func() {
			if !failed {
				undo()
			}
		}()
		if ok, wait := s.unlockLimit.Allow("unlock:" + clientip.LimitKey(ip) + ":" + it.Slug); !ok {
			s.unlockTooMany(w, r, it, wait)
			return
		}
		if ok, wait := s.unlockAddrLimit.Allow("unlock-addr:" + clientip.LimitKey(ip)); !ok {
			s.unlockTooMany(w, r, it, wait)
			return
		}
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
	if err := r.ParseForm(); err != nil {
		s.unlockPage(w, r, it, http.StatusBadRequest, "Enter the password.")
		return
	}
	ok, err := s.verifyUnlock(r.Context(), it, r.PostForm.Get("password"))
	if errors.Is(err, errUnlockBusy) {
		s.unlockTooMany(w, r, it, 5*time.Second)
		return
	}
	if err != nil {
		s.log.Error("verify item password", "item", it.ID, "err", err)
	}
	if !ok {
		failed = true
		s.unlockPage(w, r, it, http.StatusForbidden, "Wrong password.")
		return
	}
	s.addUnlock(w, r, it)
	next := "/" + it.Slug
	if n := web.SafeNext(r.PostForm.Get("next")); strings.HasPrefix(n, next+"/") || strings.HasPrefix(n, next+".") {
		next = n
	}
	http.Redirect(w, r, next, http.StatusSeeOther) // #nosec G710 -- same-origin path for this slug
}

// Counters are batched in memory and flushed periodically (never a write per request).

type counterDelta struct {
	views, downloads, opens int64
	first, last             int64
	ip, client              string // who made the first of these opens
}

type counters struct {
	mu       sync.Mutex
	m        map[int64]*counterDelta
	previews map[int64]int64 // item id -> first preview (unix ms) since the last flush
}

func (c *counters) lock()   { c.mu.Lock() }
func (c *counters) unlock() { c.mu.Unlock() }

// countable reports whether a request counts as a person opening the item:
// not the owner, a GET, and not a bot, unfurler or prefetch (stats.Classify).
func countable(r *http.Request, owner bool) bool {
	if owner || r.Method != http.MethodGet {
		return false
	}
	c := stats.Classify(r)
	return !c.Drop && !c.Preview
}

func (s *Service) bump(r *http.Request, id int64, views, downloads int64) {
	now := s.now().UnixMilli()
	s.counts.lock()
	defer s.counts.unlock()
	d := s.counts.m[id]
	if d == nil {
		d = &counterDelta{first: now, client: stats.SummarizeUA(r.UserAgent())}
		if a := clientip.From(r.Context()); a.IsValid() {
			d.ip = a.String()
		}
		s.counts.m[id] = d
	}
	d.views += views
	d.downloads += downloads
	d.opens++
	d.last = now
}

// forgetCounts drops what is batched for a deleted item.
func (s *Service) forgetCounts(id int64) {
	s.counts.lock()
	defer s.counts.unlock()
	delete(s.counts.m, id)
	delete(s.counts.previews, id)
}

func (s *Service) countView(r *http.Request, it *Item, owner bool) {
	s.recordEvent(r, it, modePage, owner)
	// A share page fetched as a subresource (an <img> pointing at it) is
	// not someone opening it.
	if dest := r.Header.Get("Sec-Fetch-Dest"); dest != "" && dest != "document" {
		return
	}
	if countable(r, owner) {
		s.bump(r, it.ID, 1, 0)
	}
}

// selfEmbedded reports whether r is a subresource load (an image, video,
// script…) made by one of our own pages: Markdown on a share page can point
// <img> tags at /{slug}/download or raw URLs, and every visitor's browser
// would fetch them. Such loads are not counted as views or downloads.
func (s *Service) selfEmbedded(r *http.Request) bool {
	switch strings.ToLower(r.Header.Get("Sec-Fetch-Dest")) {
	case "", "document", "empty":
		return false
	}
	return r.Header.Get("Sec-Fetch-Site") == "same-origin" || s.ourHost(stats.RefererHost(r))
}

// countContent counts downloads, and raw files opened directly in a tab as
// views. Range requests past the start (seeking, resuming) are not counted.
func (s *Service) countContent(r *http.Request, it *Item, m mode, owner bool) {
	if !countable(r, owner) {
		return
	}
	if rg := r.Header.Get("Range"); rg != "" && !strings.HasPrefix(rg, "bytes=0-") {
		return
	}
	switch {
	case m == modeDownload && s.selfEmbedded(r):
	case m == modeDownload:
		s.bump(r, it.ID, 0, 1)
	case r.Header.Get("Sec-Fetch-Dest") == "document":
		s.bump(r, it.ID, 1, 0)
	}
}

// FlushCounters writes the batched view/download counters.
func (s *Service) FlushCounters(ctx context.Context) error {
	s.counts.lock()
	m, previews := s.counts.m, s.counts.previews
	s.counts.m, s.counts.previews = map[int64]*counterDelta{}, nil
	s.counts.unlock()
	if len(m) == 0 && len(previews) == 0 {
		return nil
	}
	var opened []Opened
	err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		opened = opened[:0]
		for id, d := range m {
			// statsui+notify: note whether this flush is the item's first open.
			var unopened bool
			if err := tx.QueryRowContext(ctx, `SELECT first_opened_at IS NULL FROM items WHERE id = ?`, id).Scan(&unopened); errors.Is(err, sql.ErrNoRows) {
				continue // deleted since
			} else if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `UPDATE items SET views = views + ?, downloads = downloads + ?, opened_count = opened_count + ?,
				first_opened_at = coalesce(first_opened_at, ?), last_opened_at = max(coalesce(last_opened_at, 0), ?) WHERE id = ?`,
				d.views, d.downloads, d.opens, d.first, d.last, id); err != nil {
				return err
			}
			if d.opens > 0 {
				opened = append(opened, Opened{ItemID: id, First: unopened, Count: d.opens, From: db.Time(d.first), To: db.Time(d.last),
					IP: d.ip, Client: d.client})
			}
		}
		for id, at := range previews {
			if _, err := tx.ExecContext(ctx, `UPDATE items SET previewed_at = coalesce(previewed_at, ?) WHERE id = ?`, at, id); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		// Put the counts back so the next flush retries them.
		s.counts.lock()
		for id, d := range m {
			cur := s.counts.m[id]
			if cur == nil {
				s.counts.m[id] = d
				continue
			}
			cur.views += d.views
			cur.downloads += d.downloads
			cur.opens += d.opens
			if d.first < cur.first {
				cur.ip, cur.client = d.ip, d.client
			}
			cur.first = min(cur.first, d.first)
			cur.last = max(cur.last, d.last)
		}
		for id, at := range previews {
			s.markPreviewedLocked(id, at)
		}
		s.counts.unlock()
	}
	if err == nil && len(opened) > 0 && s.d.OnOpened != nil {
		s.d.OnOpened(ctx, opened)
	}
	return err
}

// Opened is one item's opens in a counter flush (statsui+notify).
type Opened struct {
	ItemID   int64
	First    bool      // first_opened_at went from NULL to set in this flush
	Count    int64     // opens counted in this flush
	From, To time.Time // the first and last of them
	// IP and Client (stats.SummarizeUA) are who made the first of them.
	IP, Client string
}
