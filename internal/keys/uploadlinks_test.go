package keys_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/keys"
)

// anon sends no credentials, as curl -T to an upload link does.
func anon() opt {
	return func(r *http.Request) {
		r.Header.Del("Origin")
		r.Header.Del("Sec-Fetch-Site")
		r.Header.Set("Accept", "application/json")
	}
}

func (e *env) link(as opt, body map[string]any) string {
	e.t.Helper()
	res, m := e.doJSON("POST", "/api/v1/upload-links", body, as)
	if res.StatusCode != http.StatusCreated || res.Header.Get("Cache-Control") != "no-store" {
		e.t.Fatalf("upload link: %d %v", res.StatusCode, m)
	}
	return strings.TrimPrefix(m["url"].(string), e.s.URL)
}

func (e *env) sendTo(link, name, body string) (int, map[string]any) {
	e.t.Helper()
	res, out := e.do("PUT", link+name, strings.NewReader(body), anon())
	return res.StatusCode, decode(e.t, out)
}

func TestUploadLink(t *testing.T) {
	e := newEnv(t)
	ann := e.user("ann", auth.RoleUser)
	all := []auth.Scope{auth.ScopeItemsRead, auth.ScopeItemsWrite, auth.ScopeAlbumsRead, auth.ScopeAlbumsWrite}
	key := bearer(e.mint(ann, keys.NewKey{Scopes: all}))
	_, al := e.doJSON("POST", "/api/v1/albums", map[string]any{"title": "Release"}, key)

	link := e.link(key, map[string]any{"title": "Capture", "visibility": "private", "expires": "7d", "album_id": al["id"]})
	code, it := e.sendTo(link, "clip.txt", "hello")
	if code != http.StatusCreated || it["title"] != "Capture" || it["filename"] != "clip.txt" || it["visibility"] != "private" || it["expires_at"] == nil {
		t.Fatalf("upload: %d %v", code, it)
	}
	var owner, by int64
	if err := e.s.App.DB.R.QueryRow(`SELECT owner_id, created_by_key FROM items WHERE id = ?`, it["id"]).Scan(&owner, &by); err != nil || owner != ann.ID || by == 0 {
		t.Errorf("owner %d, key %d: %v", owner, by, err)
	}
	if _, got := e.doJSON("GET", fmt.Sprintf("/api/v1/albums/%v", al["id"]), nil, key); got["count"].(float64) != 1 {
		t.Errorf("album holds %v", got["count"])
	}
	if code, _ := e.sendTo(link, "again.txt", "hello"); code != http.StatusGone {
		t.Errorf("second use: %d", code)
	}
	if code, _ := e.sendTo("/api/v1/upload-links/"+strings.Repeat("A", 43)+"/", "x.txt", "x"); code != http.StatusNotFound {
		t.Errorf("made-up token: %d", code)
	}

	// A browser session can make one too; an upload that fails gives it back.
	link = e.link(withCookie(e.session(ann)), nil)
	if err := items.BlockedExtensions.Set(e.ctx, e.s.App.Settings, []string{"exe"}); err != nil {
		t.Fatal(err)
	}
	if code, _ := e.sendTo(link, "a.exe", "x"); code != http.StatusUnsupportedMediaType {
		t.Errorf("blocked: %d", code)
	}
	if code, m := e.sendTo(link, "a.txt", "x"); code != http.StatusCreated {
		t.Errorf("after a failure: %d %v", code, m)
	}
}

// A link never does more than the key that made it could do at that moment.
func TestUploadLinkKeepsKeyLimits(t *testing.T) {
	e := newEnv(t)
	ann := e.user("ann", auth.RoleUser)
	bob := e.user("bob", auth.RoleUser)
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := e.s.App.DB.W.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	write := []auth.Scope{auth.ScopeItemsRead, auth.ScopeItemsWrite}
	tight := bearer(e.mint(ann, keys.NewKey{Scopes: write, Constraints: keys.Constraints{Visibility: "private", MaxUploadBytes: 10, MaxExpirySeconds: 3600}}))
	link := e.link(tight, map[string]any{"visibility": "unlisted"})
	if code, _ := e.sendTo(link, "big.txt", strings.Repeat("x", 11)); code != http.StatusRequestEntityTooLarge {
		t.Errorf("over the key's limit: %d", code)
	}
	code, it := e.sendTo(link, "ok.txt", "x")
	if code != http.StatusCreated || it["visibility"] != "private" || it["expires_at"] == nil {
		t.Errorf("constraints: %d %v", code, it)
	}

	if res, _ := e.doJSON("POST", "/api/v1/upload-links", nil, bearer(e.mint(ann, keys.NewKey{Scopes: []auth.Scope{auth.ScopeItemsRead}}))); res.StatusCode != http.StatusForbidden {
		t.Errorf("without items:write: %d", res.StatusCode)
	}
	_, al := e.doJSON("POST", "/api/v1/albums", map[string]any{"title": "A"}, withCookie(e.session(ann)))
	for who, o := range map[string]opt{"no albums:write": tight, "someone else's": withCookie(e.session(bob))} {
		if res, _ := e.doJSON("POST", "/api/v1/upload-links", map[string]any{"album_id": al["id"]}, o); res.StatusCode != http.StatusForbidden && res.StatusCode != http.StatusNotFound {
			t.Errorf("album, %s: %d", who, res.StatusCode)
		}
	}

	k := bearer(e.mint(ann, keys.NewKey{Name: "gone", Scopes: write}))
	link = e.link(k, nil)
	exec(`UPDATE api_keys SET allowed_cidrs = '["203.0.113.0/24"]' WHERE name = 'gone'`)
	if code, _ := e.sendTo(link, "a.txt", "x"); code != http.StatusForbidden {
		t.Errorf("another network: %d", code)
	}
	exec(`UPDATE api_keys SET allowed_cidrs = '[]', revoked_at = 1 WHERE name = 'gone'`)
	if code, _ := e.sendTo(link, "a.txt", "x"); code != http.StatusNotFound {
		t.Errorf("revoked key: %d", code)
	}

	link = e.link(withCookie(e.session(bob)), nil)
	exec(`UPDATE users SET status = 'disabled' WHERE id = ?`, bob.ID)
	if code, _ := e.sendTo(link, "a.txt", "x"); code != http.StatusNotFound {
		t.Errorf("disabled user: %d", code)
	}

	link = e.link(withCookie(e.session(ann)), nil)
	exec(`UPDATE upload_links SET expires_at = ? WHERE used_at IS NULL`, time.Now().Add(-time.Second).UnixMilli())
	if code, _ := e.sendTo(link, "a.txt", "x"); code != http.StatusNotFound {
		t.Errorf("expired: %d", code)
	}
	if err := e.s.App.Items.SweepOrphans(e.ctx); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := e.s.App.DB.R.QueryRow(`SELECT count(*) FROM upload_links WHERE used_at IS NULL`).Scan(&left); err != nil || left != 0 {
		t.Errorf("%d expired links kept: %v", left, err)
	}
}

// A private-only key can't put new text or a new target behind a public link,
// and a key with an expiry cap leaves nothing it changed without an expiry.
func TestContentKeepsKeyLimits(t *testing.T) {
	e := newEnv(t)
	ann := e.user("ann", auth.RoleUser)
	sess := withCookie(e.session(ann))
	_, p := e.doJSON("POST", "/api/v1/pastes", map[string]any{"content": "public"}, sess)
	_, l := e.doJSON("POST", "/api/v1/links", map[string]any{"url": "https://a.example"}, sess)
	content := fmt.Sprintf("/api/v1/items/%v/content", p["id"])
	private := bearer(e.mint(ann, keys.NewKey{Constraints: keys.Constraints{Visibility: "private"}}))
	if res, _ := e.doJSON("PUT", content, map[string]any{"content": "leak"}, private); res.StatusCode != http.StatusForbidden {
		t.Errorf("private-only key wrote a public paste: %d", res.StatusCode)
	}
	if res, _ := e.doJSON("PATCH", fmt.Sprintf("/api/v1/items/%v", l["id"]), map[string]any{"target_url": "https://b.example"}, private); res.StatusCode != http.StatusForbidden {
		t.Errorf("private-only key moved a public link: %d", res.StatusCode)
	}
	capped := bearer(e.mint(ann, keys.NewKey{Constraints: keys.Constraints{MaxExpirySeconds: 3600}}))
	if res, m := e.doJSON("PUT", content, map[string]any{"content": "short"}, capped); res.StatusCode != http.StatusOK || m["expires_at"] == nil {
		t.Errorf("capped key: %d %v", res.StatusCode, m)
	}
	writeOnly := bearer(e.mint(ann, keys.NewKey{Scopes: []auth.Scope{auth.ScopeItemsWrite}}))
	if res, _ := e.doJSON("PUT", content, map[string]any{"content": "x"}, writeOnly); res.StatusCode != http.StatusNotFound {
		t.Errorf("write-only key changed another key's paste: %d", res.StatusCode)
	}
}
