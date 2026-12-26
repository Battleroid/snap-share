package mcpserver_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/blob/local"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/mcpserver"
	"github.com/Battleroid/snap-share/internal/oauth"
	"github.com/Battleroid/snap-share/internal/testutil"
)

type env struct {
	t   *testing.T
	s   *testutil.Server
	ctx context.Context
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s := testutil.NewServer(t, testutil.RealAuth())
	e := &env{t: t, s: s, ctx: t.Context()}
	if err := local.MinFreeBytes.Set(e.ctx, s.App.Settings, 0); err != nil {
		t.Fatal(err)
	}
	if err := mcpserver.Enabled.Set(e.ctx, s.App.Settings, true); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) user(name string) *accounts.User {
	e.t.Helper()
	u, err := e.s.App.Accounts.Store().CreateUser(e.ctx, accounts.NewUser{
		Username: name, Email: name + "@example.test", EmailVerified: true, Role: auth.RoleUser,
	}, accounts.AuditEntry{})
	if err != nil {
		e.t.Fatal(err)
	}
	return u
}

func (e *env) key(u *accounts.User, nk keys.NewKey) string {
	e.t.Helper()
	nk.Name = "agent"
	tok, _, err := e.s.App.Keys.Store().Create(e.ctx, u.ID, nk, accounts.AuditEntry{})
	if err != nil {
		e.t.Fatal(err)
	}
	return tok
}

// resp is a finished response (the body is already read and closed).
type resp struct {
	StatusCode int
	Header     http.Header
}

func (e *env) do(req *http.Request) (*resp, string) {
	e.t.Helper()
	res, err := e.s.Client().Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	b, err := io.ReadAll(res.Body)
	if err != nil {
		e.t.Fatal(err)
	}
	return &resp{res.StatusCode, res.Header}, string(b)
}

type withToken struct {
	base http.RoundTripper
	tok  string
}

func (w withToken) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+w.tok)
	return w.base.RoundTrip(r)
}

// agent is a connected MCP client.
type agent struct {
	*env
	cs *mcp.ClientSession
}

func (e *env) connect(tok string) *agent {
	e.t.Helper()
	c := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	cs, err := c.Connect(e.ctx, &mcp.StreamableClientTransport{Endpoint: e.s.URL + mcpserver.Path,
		HTTPClient: &http.Client{Transport: withToken{e.s.Client().Transport, tok}}}, nil)
	if err != nil {
		e.t.Fatal(err)
	}
	e.t.Cleanup(func() { _ = cs.Close() })
	return &agent{e, cs}
}

// try calls a tool and returns its text and whether it failed.
func (a *agent) try(name string, args map[string]any) (string, bool) {
	a.t.Helper()
	res, err := a.cs.CallTool(a.ctx, &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		return err.Error(), true
	}
	var b strings.Builder
	for _, c := range res.Content {
		if t, ok := c.(*mcp.TextContent); ok {
			b.WriteString(t.Text)
		}
	}
	return b.String(), res.IsError
}

func (a *agent) call(name string, args map[string]any) map[string]any {
	a.t.Helper()
	text, failed := a.try(name, args)
	out := map[string]any{}
	if failed || json.Unmarshal([]byte(text), &out) != nil {
		a.t.Fatalf("%s %v: %s", name, args, text)
	}
	return out
}

func (a *agent) fails(name string, args map[string]any, want string) {
	a.t.Helper()
	if text, failed := a.try(name, args); !failed || !strings.Contains(text, want) {
		a.t.Errorf("%s %v: failed=%v %q, want %q", name, args, failed, text, want)
	}
}

func (a *agent) tools() []string {
	a.t.Helper()
	res, err := a.cs.ListTools(a.ctx, nil)
	if err != nil {
		a.t.Fatal(err)
	}
	var out []string
	for _, t := range res.Tools {
		out = append(out, t.Name)
		if t.Title == "" || t.Annotations == nil || t.Description == "" {
			a.t.Errorf("%s lacks a title, a description or annotations", t.Name)
		}
	}
	return out
}

type args = map[string]any

// TestRelease is the case the endpoint was made for: an agent collects the
// captures of a release in an album and shares it.
func TestRelease(t *testing.T) {
	e := newEnv(t)
	a := e.connect(e.key(e.user("ann"), keys.NewKey{Scopes: oauth.Scopes()}))
	al := a.call("create_album", args{"title": "Release 1.2", "visibility": "unlisted"})

	up := a.call("create_upload_link", args{"album": "release 1.2", "title": "Capture", "expires": "30d"})
	req, err := http.NewRequestWithContext(e.ctx, http.MethodPut, up["url"].(string)+"clip.txt", strings.NewReader("frames"))
	if err != nil {
		t.Fatal(err)
	}
	res, body := e.do(req)
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("upload: %d %s", res.StatusCode, body)
	}
	small := a.call("upload_small_file", args{"name": "a b.png", "base64": "iVBORw0KGgo=", "album": al["url"], "password": "long enough"})
	if small["filename"] != "a b.png" || small["password"] != true || small["album_id"] != al["id"] {
		t.Errorf("small upload: %v", small)
	}
	paste := a.call("create_paste", args{"content": "# Notes", "name": "notes.md", "album": al["id"]})
	got := a.call("get_album", args{"album": al["slug"]})
	if got["count"].(float64) != 3 {
		t.Errorf("album: %v", got)
	}
	a.call("remove_from_album", args{"album": al["id"], "items": []any{paste["id"]}})
	if n := a.call("add_to_album", args{"album": al["id"], "items": []any{paste["url"]}})["count"]; n.(float64) != 3 {
		t.Errorf("added again: %v", n)
	}
	if u := a.call("update_album", args{"album": al["id"], "title": "Release 1.2.1", "sort": "name", "view": "list"}); u["title"] != "Release 1.2.1" || u["sort"] != "name" || u["view"] != "list" {
		t.Errorf("update_album: %v", u)
	}
	if l := a.call("list_albums", nil); len(l["albums"].([]any)) != 1 {
		t.Errorf("albums: %v", l)
	}
	if l := a.call("search_items", args{"album": "Release 1.2.1", "type": "paste"}); l["total"].(float64) != 1 {
		t.Errorf("search: %v", l)
	}
	a.call("delete_album", args{"album": al["id"]})
	a.fails("get_album", args{"album": al["id"]}, "no album")
	if l := a.call("search_items", nil); l["total"].(float64) != 3 {
		t.Errorf("items after the album went: %v", l["total"])
	}
}

func TestItems(t *testing.T) {
	e := newEnv(t)
	a := e.connect(e.key(e.user("ann"), keys.NewKey{Scopes: oauth.Scopes()}))
	if me := a.call("whoami", nil); me["username"] != "ann" {
		t.Errorf("whoami: %v", me)
	}
	p := a.call("create_paste", args{"content": strings.Repeat("é", 40_010), "name": "a.txt"})
	if _, ok := p["deletion_url"]; ok {
		t.Error("a deletion link reached the agent")
	}
	r := a.call("read_text", args{"item": p["id"]})
	if r["next_offset"].(float64) != 40_000 || r["total_chars"].(float64) != 40_010 {
		t.Errorf("first part: next %v of %v", r["next_offset"], r["total_chars"])
	}
	if r = a.call("read_text", args{"item": p["id"], "offset": r["next_offset"]}); r["content"] != strings.Repeat("é", 10) || r["next_offset"] != nil {
		t.Errorf("second part: %v", r)
	}
	if u := a.call("update_text", args{"item": p["url"], "content": "short"}); u["slug"] != p["slug"] || u["size"].(float64) != 5 {
		t.Errorf("update_text: %v", u)
	}
	g := a.call("create_paste", args{"files": []any{args{"name": "a.go", "content": "package a"}, args{"name": "b.txt", "content": "bee"}}, "title": "Two"})
	if r := a.call("read_text", args{"item": g["id"], "file": 1}); r["content"] != "bee" || fmt.Sprint(r["files"]) != "[a.go b.txt]" {
		t.Errorf("gist: %v", r)
	}
	f := a.call("upload_small_file", args{"name": "log.txt", "text": "a file"})
	if r := a.call("read_text", args{"item": f["id"]}); r["content"] != "a file" || r["name"] != "log.txt" {
		t.Errorf("text file: %v", r)
	}
	l := a.call("create_link", args{"url": "https://old.example/", "slug": "docs"})
	if u := a.call("update_item", args{"item": "docs", "target_url": "https://new.example/", "title": "Docs", "visibility": "private"}); u["target_url"] != "https://new.example/" || u["visibility"] != "private" {
		t.Errorf("update_item: %v", u)
	}
	if u := a.call("set_tags", args{"item": l["id"], "tags": []any{"docs"}}); fmt.Sprint(u["tags"]) != "[docs]" {
		t.Errorf("set_tags: %v", u)
	}
	if u := a.call("get_item", args{"item": fmt.Sprint(l["id"])}); u["title"] != "Docs" {
		t.Errorf("get_item: %v", u)
	}
	if u := a.call("get_stats", args{"item": l["id"]}); u["totals"] == nil {
		t.Errorf("item stats: %v", u)
	}
	a.call("get_stats", nil)

	s := a.call("create_secret", args{"text": "hunter2", "expires": "1h"})
	if !strings.Contains(s["url"].(string), "/s/") {
		t.Errorf("secret: %v", s)
	}
	if l := a.call("list_secrets", nil); l["total"].(float64) != 1 {
		t.Errorf("secrets: %v", l)
	}
	a.call("revoke_secret", args{"id": s["id"]})

	d := a.call("delete_items", args{"items": []any{p["id"], g["url"], "nothing-here"}})
	if len(d["deleted"].([]any)) != 2 || len(d["failed"].([]any)) != 1 {
		t.Errorf("delete: %v", d)
	}
	var details string
	if err := e.s.App.DB.R.QueryRow(`SELECT details FROM audit_log WHERE action = 'mcp.delete' AND actor_key_id IS NOT NULL`).Scan(&details); err != nil ||
		details != fmt.Sprintf(`{"items":[%v,%v]}`, p["id"], g["id"]) {
		t.Errorf("audit: %s %v", details, err)
	}

	a.fails("create_paste", nil, "either content or files")
	a.fails("create_paste", args{"content": "x", "visibility": "secret"}, "isibility")
	a.fails("create_paste", args{"content": "x", "album": "none"}, "no album")
	a.fails("create_link", args{"url": "javascript:alert(1)"}, "http")
	a.fails("get_item", args{"item": "https://elsewhere.example/docs"}, "not an item id")
	a.fails("upload_small_file", args{"name": "..", "text": "x"}, "file name")
	a.fails("upload_small_file", args{"name": "x", "text": strings.Repeat("x", 512<<10+1)}, "512 KB")
}

// The API's rules hold for tools: scopes, ownership and key limits.
func TestToolsActAsTheKey(t *testing.T) {
	e := newEnv(t)
	ann, bob := e.user("ann"), e.user("bob")
	mine := e.connect(e.key(ann, keys.NewKey{Scopes: oauth.Scopes()}))
	it := mine.call("create_paste", args{"content": "ann's"})
	if n := len(mine.tools()); n != 23 {
		t.Errorf("%d tools with every scope", n)
	}

	reader := e.connect(e.key(ann, keys.NewKey{Scopes: []auth.Scope{auth.ScopeItemsRead}}))
	if got := reader.tools(); !slices.Equal(got, []string{"get_item", "get_stats", "read_text", "search_items"}) {
		t.Errorf("a read-only key sees %v", got)
	}
	reader.fails("create_paste", args{"content": "x"}, "items:write")
	reader.fails("delete_items", args{"items": []any{it["id"]}}, "items:delete")

	other := e.connect(e.key(bob, keys.NewKey{Scopes: oauth.Scopes()}))
	for _, name := range []string{"get_item", "read_text", "get_stats"} {
		other.fails(name, args{"item": it["id"]}, "Nothing here")
	}
	other.fails("update_text", args{"item": it["id"], "content": "bob's"}, "Nothing here")
	other.fails("delete_items", args{"items": []any{it["id"]}}, "Nothing here")

	tight := e.connect(e.key(bob, keys.NewKey{Scopes: oauth.Scopes(), Constraints: keys.Constraints{Visibility: "private", MaxExpirySeconds: 3600, MaxUploadBytes: 10}}))
	if p := tight.call("create_paste", args{"content": "x", "visibility": "unlisted"}); p["visibility"] != "private" || p["expires_at"] == nil {
		t.Errorf("key limits: %v", p)
	}
	tight.fails("upload_small_file", args{"name": "x.txt", "text": strings.Repeat("x", 11)}, "")
}

// A number is an id first, and never a guess between two albums.
func TestAlbumByNumber(t *testing.T) {
	e := newEnv(t)
	a := e.connect(e.key(e.user("ann"), keys.NewKey{Scopes: oauth.Scopes()}))
	one := a.call("create_album", args{"title": "2024"})
	if got := a.call("get_album", args{"album": 2024}); got["id"] != one["id"] {
		t.Errorf("by a title that is a number: %v", got["id"])
	}
	a.call("create_album", args{"title": fmt.Sprint(one["id"])})
	a.fails("delete_album", args{"album": one["id"]}, "title of another")
}

// More calls than there are slots wait their turn.
func TestParallelCalls(t *testing.T) {
	e := newEnv(t)
	a := e.connect(e.key(e.user("ann"), keys.NewKey{Scopes: oauth.Scopes()}))
	var wg sync.WaitGroup
	for range 40 {
		wg.Go(func() {
			if text, failed := a.try("whoami", nil); failed {
				t.Error(text)
			}
		})
	}
	wg.Wait()
}

func TestEndpoint(t *testing.T) {
	e := newEnv(t)
	tok := e.key(e.user("ann"), keys.NewKey{Scopes: oauth.Scopes()})
	send := func(method, path, tok string) (*resp, string) {
		req, err := http.NewRequestWithContext(e.ctx, method, e.s.URL+path, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		return e.do(req)
	}
	meta := `resource_metadata="` + e.s.URL + `/.well-known/oauth-protected-resource/mcp"`
	res, _ := send("POST", "/mcp", "")
	if c := res.Header.Get("WWW-Authenticate"); res.StatusCode != 401 || !strings.Contains(c, meta) || strings.Contains(c, "error=") {
		t.Errorf("anonymous: %d %q", res.StatusCode, c)
	}
	res, _ = send("POST", "/mcp", "snapa_nope")
	if c := res.Header.Get("WWW-Authenticate"); res.StatusCode != 401 || !strings.Contains(c, meta) || !strings.Contains(c, `error="invalid_token"`) {
		t.Errorf("bad token: %d %q", res.StatusCode, c)
	}
	if res, _ = send("GET", "/api/v1/me", "snapa_nope"); res.Header.Get("WWW-Authenticate") != `Bearer realm="snap"` {
		t.Errorf("elsewhere: %q", res.Header.Get("WWW-Authenticate"))
	}
	for _, m := range []string{"GET", "DELETE"} {
		if res, _ = send(m, "/mcp", tok); res.StatusCode != http.StatusMethodNotAllowed {
			t.Errorf("%s: %d", m, res.StatusCode)
		}
	}
	if res, body := send("POST", "/mcp", tok); res.StatusCode != 200 || !strings.Contains(body, "create_album") {
		t.Errorf("list: %d %s", res.StatusCode, body)
	}
	batch, err := http.NewRequestWithContext(e.ctx, "POST", e.s.URL+"/mcp", strings.NewReader(` [{"jsonrpc":"2.0","id":1,"method":"tools/list"}]`))
	if err != nil {
		t.Fatal(err)
	}
	batch.Header.Set("Content-Type", "application/json")
	batch.Header.Set("Accept", "application/json, text/event-stream")
	batch.Header.Set("Authorization", "Bearer "+tok)
	if res, _ := e.do(batch); res.StatusCode != http.StatusBadRequest {
		t.Errorf("batch: %d", res.StatusCode)
	}
	if err := mcpserver.Enabled.Set(e.ctx, e.s.App.Settings, false); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"/mcp", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"} {
		m := "GET"
		if p == "/mcp" {
			m = "POST"
		}
		if res, _ = send(m, p, tok); res.StatusCode != 404 {
			t.Errorf("%s while off: %d", p, res.StatusCode)
		}
	}
}
