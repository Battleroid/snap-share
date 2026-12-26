package oauth_test

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/app"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/mcpserver"
	"github.com/Battleroid/snap-share/internal/oauth"
	"github.com/Battleroid/snap-share/internal/testutil"
)

const (
	webApp   = "https://claude.ai/oauth/mcp-oauth-client-metadata"
	webBack  = "https://claude.ai/api/mcp/auth_callback"
	codeApp  = "https://claude.ai/oauth/claude-code-client-metadata"
	codeBack = "http://localhost:3118/callback"
	verifier = "abcdefghijklmnopqrstuvwxyz0123456789-._~ABCDEF"
)

// documents serves client metadata without a network.
type documents struct {
	docs    map[string]string
	fetches atomic.Int64
}

func (d *documents) Do(r *http.Request) (*http.Response, error) {
	d.fetches.Add(1)
	doc, ok := d.docs[r.URL.String()]
	if !ok {
		return nil, errors.New("no such host")
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(doc))}, nil
}

type env struct {
	t    *testing.T
	s    *testutil.Server
	ctx  context.Context
	docs *documents
	http *http.Client
}

func newEnv(t *testing.T) *env {
	t.Helper()
	d := &documents{docs: map[string]string{
		webApp:  `{"client_id":"` + webApp + `","client_name":"Claude","redirect_uris":["` + webBack + `"],"token_endpoint_auth_method":"none"}`,
		codeApp: `{"client_id":"` + codeApp + `","client_name":"Claude Code","redirect_uris":["http://localhost/callback","http://127.0.0.1/callback"],"token_endpoint_auth_method":"none"}`,
	}}
	s := testutil.NewServer(t, testutil.RealAuth(), testutil.AppOptions(func(o *app.Options) { o.OAuthFetch = d }))
	e := &env{t: t, s: s, ctx: t.Context(), docs: d}
	base := s.Client()
	e.http = &http.Client{Transport: base.Transport, CheckRedirect: base.CheckRedirect}
	if err := mcpserver.Enabled.Set(e.ctx, s.App.Settings, true); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) user(name string) (*accounts.User, *http.Cookie) {
	e.t.Helper()
	u, err := e.s.App.Accounts.Store().CreateUser(e.ctx, accounts.NewUser{
		Username: name, Email: name + "@example.test", EmailVerified: true, Role: auth.RoleUser,
	}, accounts.AuditEntry{})
	if err != nil {
		e.t.Fatal(err)
	}
	var raw string
	if err := e.s.App.DB.Tx(e.ctx, func(tx *sql.Tx) (err error) {
		raw, err = e.s.App.Accounts.Sessions().Create(e.ctx, tx, u.ID, "127.0.0.1", "test")
		return err
	}); err != nil {
		e.t.Fatal(err)
	}
	return u, &http.Cookie{Name: "__Host-snap_session", Value: raw}
}

// resp is a finished response (the body is already read and closed).
type resp struct {
	StatusCode int
	Header     http.Header
}

func (e *env) send(req *http.Request) (*resp, string) {
	e.t.Helper()
	res, err := e.http.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	b, _ := io.ReadAll(res.Body)
	return &resp{res.StatusCode, res.Header}, string(b)
}

// asks is a good authorization request, with changes ("" removes).
func (e *env) asks(client, back string, change ...string) url.Values {
	h := sha256.Sum256([]byte(verifier))
	v := url.Values{"response_type": {"code"}, "client_id": {client}, "redirect_uri": {back}, "state": {"st&te"},
		"code_challenge": {base64.RawURLEncoding.EncodeToString(h[:])}, "code_challenge_method": {"S256"},
		"scope": {"items:read items:write items:delete offline_access"}, "resource": {e.s.URL + "/mcp"}}
	for i := 0; i+1 < len(change); i += 2 {
		if v.Del(change[i]); change[i+1] != "" {
			v.Set(change[i], change[i+1])
		}
	}
	return v
}

func (e *env) page(c *http.Cookie, v url.Values) (*resp, string) {
	e.t.Helper()
	req := e.s.Request(e.t, "GET", "/oauth/authorize?"+v.Encode(), nil)
	if c != nil {
		req.AddCookie(c)
	}
	return e.send(req)
}

// answer submits the consent form.
func (e *env) answer(c *http.Cookie, v url.Values, decision string, grant ...string) *resp {
	e.t.Helper()
	f := maps.Clone(v)
	f["decision"], f["grant"] = []string{decision}, grant
	req := e.s.Request(e.t, "POST", "/oauth/authorize", strings.NewReader(f.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.AddCookie(c)
	res, _ := e.send(req)
	return res
}

func (e *env) post(path string, v url.Values) (int, map[string]any) {
	e.t.Helper()
	req, err := http.NewRequestWithContext(e.ctx, "POST", e.s.URL+path, strings.NewReader(v.Encode()))
	if err != nil {
		e.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	res, body := e.send(req)
	m := map[string]any{}
	_ = json.Unmarshal([]byte(body), &m)
	if res.Header.Get("Cache-Control") != "no-store" {
		e.t.Errorf("%s may be cached", path)
	}
	return res.StatusCode, m
}

func (e *env) code(c *http.Cookie, client, back string, grant ...string) string {
	e.t.Helper()
	res := e.answer(c, e.asks(client, back), "allow", grant...)
	loc, err := url.Parse(res.Header.Get("Location"))
	if res.StatusCode != http.StatusSeeOther || err != nil || !strings.HasPrefix(loc.String(), back+"?") {
		e.t.Fatalf("allow: %d %v", res.StatusCode, loc)
	}
	q := loc.Query()
	if q.Get("state") != "st&te" || q.Get("iss") != e.s.URL || q.Get("code") == "" {
		e.t.Fatalf("answer %v", q)
	}
	return q.Get("code")
}

func redeem(client, back, code string) url.Values {
	return url.Values{"grant_type": {"authorization_code"}, "client_id": {client}, "redirect_uri": {back}, "code": {code}, "code_verifier": {verifier}}
}

func renew(client string, tok any) url.Values {
	return url.Values{"grant_type": {"refresh_token"}, "client_id": {client}, "refresh_token": {tok.(string)}}
}

func (e *env) signIn(c *http.Cookie, grant ...string) map[string]any {
	e.t.Helper()
	code, m := e.post("/oauth/token", redeem(webApp, webBack, e.code(c, webApp, webBack, grant...)))
	if code != 200 {
		e.t.Fatalf("token: %d %v", code, m)
	}
	return m
}

// use sends an access token somewhere.
func (e *env) use(method, path string, tok any) int {
	e.t.Helper()
	req, err := http.NewRequestWithContext(e.ctx, method, e.s.URL+path, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
	if err != nil {
		e.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Authorization", "Bearer "+tok.(string))
	res, _ := e.send(req)
	return res.StatusCode
}

func (e *env) exec(q string, args ...any) {
	e.t.Helper()
	if _, err := e.s.App.DB.W.Exec(q, args...); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) audited(action, detail string) int {
	e.t.Helper()
	var n int
	if err := e.s.App.DB.R.QueryRow(`SELECT count(*) FROM audit_log WHERE action = ? AND details LIKE '%' || ? || '%'`, action, detail).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestDiscovery(t *testing.T) {
	e := newEnv(t)
	get := func(p string) map[string]any {
		res, body := e.send(e.s.Request(t, "GET", p, nil))
		m := map[string]any{}
		if res.StatusCode != 200 || json.Unmarshal([]byte(body), &m) != nil {
			t.Fatalf("%s: %d %s", p, res.StatusCode, body)
		}
		return m
	}
	for _, p := range []string{"/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"} {
		if m := get(p); m["resource"] != e.s.URL+"/mcp" || m["authorization_servers"].([]any)[0] != e.s.URL {
			t.Errorf("%s: %v", p, m)
		}
	}
	// What Claude needs to identify itself by URL.
	m := get("/.well-known/oauth-authorization-server")
	if m["issuer"] != e.s.URL || m["client_id_metadata_document_supported"] != true || m["token_endpoint_auth_methods_supported"].([]any)[0] != "none" ||
		m["code_challenge_methods_supported"].([]any)[0] != "S256" || m["registration_endpoint"] != nil {
		t.Errorf("server: %v", m)
	}
	for _, s := range m["scopes_supported"].([]any) {
		if s == "admin" {
			t.Error("offers the admin scope")
		}
	}
}

func TestSignIn(t *testing.T) {
	e := newEnv(t)
	u, c := e.user("ann")
	if res, _ := e.page(nil, e.asks(webApp, webBack)); res.StatusCode != http.StatusSeeOther || !strings.HasPrefix(res.Header.Get("Location"), "/login?next=%2Foauth%2Fauthorize%3F") {
		t.Errorf("signed out: %d %s", res.StatusCode, res.Header.Get("Location"))
	}
	res, body := e.page(c, e.asks(webApp, webBack))
	csp := res.Header.Get("Content-Security-Policy")
	if res.StatusCode != 200 || !strings.Contains(csp, "form-action 'self' https://claude.ai;") || !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Fatalf("consent: %d %s", res.StatusCode, csp)
	}
	for _, want := range []string{"Connect Claude?", "<b>claude.ai</b>", `value="items:write" checked`, `value="items:delete">`} {
		if !strings.Contains(body, want) {
			t.Errorf("consent lacks %s", want)
		}
	}
	if strings.Contains(body, `value="secrets:read"`) || strings.Contains(body, "runs on your computer") {
		t.Error("consent offers what was not asked for, or warns about a hosted app")
	}

	m := e.signIn(c, "items:read", "admin", "secrets:read") // only asked-for scopes can be granted
	if m["scope"] != "items:read" || m["token_type"] != "Bearer" || m["expires_in"].(float64) != 3600 {
		t.Errorf("token: %v", m)
	}
	if e.use("POST", "/mcp", m["access_token"]) != 200 {
		t.Error("the token does not work at /mcp")
	}
	apps, err := e.s.App.Keys.Store().Apps(e.ctx, u.ID)
	if err != nil || len(apps) != 1 || apps[0].Name != "Claude" || e.audited("oauth.connect", webApp) != 1 {
		t.Errorf("apps %v, %v", apps, err)
	}
	if list, err := e.s.App.Keys.Store().List(e.ctx, u.ID); err != nil || len(list) != 0 {
		t.Errorf("listed among keys: %v, %v", list, err)
	}

	// Claude Code picks a port; the page says the app is local.
	if _, body := e.page(c, e.asks(codeApp, codeBack)); !strings.Contains(body, "runs on your computer") {
		t.Error("no notice for a local app")
	}
	if code, m := e.post("/oauth/token", redeem(codeApp, codeBack, e.code(c, codeApp, codeBack, "items:read"))); code != 200 {
		t.Errorf("local app: %d %v", code, m)
	}

	res = e.answer(c, e.asks(webApp, webBack), "deny")
	if loc := res.Header.Get("Location"); !strings.HasPrefix(loc, webBack+"?") || !strings.Contains(loc, "error=access_denied") {
		t.Errorf("deny: %s", loc)
	}
	if res = e.answer(c, e.asks(webApp, webBack), "allow"); res.StatusCode != http.StatusBadRequest {
		t.Errorf("no permission picked: %d", res.StatusCode)
	}
	if e.docs.fetches.Load() != 2 {
		t.Errorf("%d fetches for two apps", e.docs.fetches.Load())
	}
}

func TestSettingsPage(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	_, other := e.user("bob")
	m := e.signIn(c, "items:read")
	visit := func(method, path string, c *http.Cookie) (*resp, string) {
		req := e.s.Request(t, method, path, nil)
		req.AddCookie(c)
		return e.send(req)
	}
	_, body := visit("GET", "/settings/apps", c)
	_, rest, _ := strings.Cut(body, `data-app="`)
	id, _, _ := strings.Cut(rest, `"`)
	if id == "" || !strings.Contains(body, e.s.URL+"/mcp") || !strings.Contains(body, "claude mcp add") {
		t.Fatalf("page: %s", body)
	}
	if res, _ := visit("POST", "/settings/apps/"+id+"/disconnect", other); res.StatusCode != 404 {
		t.Errorf("someone else's app: %d", res.StatusCode)
	}
	if res, _ := visit("POST", "/settings/apps/"+id+"/disconnect", c); res.StatusCode != http.StatusSeeOther {
		t.Errorf("disconnect: %d", res.StatusCode)
	}
	if e.use("POST", "/mcp", m["access_token"]) != 401 {
		t.Error("a disconnected app still works")
	}
	if code, _ := e.post("/oauth/token", renew(webApp, m["refresh_token"])); code != 400 {
		t.Errorf("refresh after disconnect: %d", code)
	}
	if e.audited("oauth.disconnect", "") != 1 {
		t.Error("not audited")
	}
}

func TestLifetimes(t *testing.T) {
	e := newEnv(t)
	u, c := e.user("ann")
	past := time.Now().Add(-time.Second).UnixMilli()

	code := e.code(c, webApp, webBack, "items:read")
	e.exec(`UPDATE oauth_codes SET expires_at = ?`, past)
	if n, _ := e.post("/oauth/token", redeem(webApp, webBack, code)); n != 400 {
		t.Errorf("expired code: %d", n)
	}
	m := e.signIn(c, "items:read")
	e.exec(`UPDATE oauth_tokens SET expires_at = ? WHERE kind = 'access'`, past)
	if n := e.use("POST", "/mcp", m["access_token"]); n != 401 {
		t.Errorf("expired access token: %d", n)
	}
	n, m := e.post("/oauth/token", renew(webApp, m["refresh_token"]))
	if n != 200 || e.use("POST", "/mcp", m["access_token"]) != 200 {
		t.Fatalf("refresh: %d %v", n, m)
	}
	// The app ends its own connection.
	if n, _ := e.post("/oauth/revoke", url.Values{"token": {m["refresh_token"].(string)}}); n != 200 || e.use("POST", "/mcp", m["access_token"]) != 401 {
		t.Errorf("revoke: %d", n)
	}
	if n, _ := e.post("/oauth/revoke", url.Values{"token": {"unknown"}}); n != 200 {
		t.Errorf("revoke of an unknown token: %d", n)
	}

	// A connection nobody uses ends when its last token does.
	e.signIn(c, "items:read")
	e.exec(`UPDATE oauth_tokens SET expires_at = ?`, past)
	e.exec(`UPDATE oauth_codes SET expires_at = ?`, past)
	if err := e.s.App.OAuth.Sweep(e.ctx); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := e.s.App.DB.R.QueryRow(`SELECT (SELECT count(*) FROM oauth_tokens) + (SELECT count(*) FROM oauth_codes)`).Scan(&left); err != nil || left != 0 {
		t.Errorf("%d rows left: %v", left, err)
	}
	if apps, _ := e.s.App.Keys.Store().Apps(e.ctx, u.ID); len(apps) != 0 {
		t.Errorf("%d apps left", len(apps))
	}
}

func TestClientDocuments(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	const base = "https://app.example/"
	doc := func(path, id, redirect, extra string) string {
		e.docs.docs[base+path] = `{"client_id":"` + id + `","client_name":"App","redirect_uris":["` + redirect + `"]` + extra + `}`
		return base + path
	}
	if res, body := e.page(c, e.asks(doc("ok", base+"ok", base+"cb", ""), base+"cb")); res.StatusCode != 400 || !strings.Contains(body, "app.example can&#39;t connect") {
		t.Errorf("host not allowed: %d", res.StatusCode)
	}
	if err := oauth.ClientHosts.Set(e.ctx, e.s.App.Settings, []string{"*"}); err != nil {
		t.Fatal(err)
	}
	if res, _ := e.page(c, e.asks(base+"ok", base+"cb")); res.StatusCode != 200 {
		t.Errorf("any host: %d", res.StatusCode)
	}
	for name, id := range map[string]string{
		"other id":         doc("a", base+"b", base+"cb", ""),
		"with a secret":    doc("c", base+"c", base+"cb", `,"token_endpoint_auth_method":"client_secret_post"`),
		"plain http":       doc("d", base+"d", "http://app.example/cb", ""),
		"script":           doc("e", base+"e", "javascript:alert(1)", ""),
		"header injection": doc("f", base+"f", "https://a.example;script-src*/cb", ""),
		"missing":          base + "none",
		"no path":          "https://app.example/",
		"http id":          "http://app.example/x",
		"query":            base + "ok?x=1",
		"dots":             base + "a/../ok",
		"credentials":      "https://u:p@app.example/ok",
		"empty":            "",
	} {
		if res, _ := e.page(c, e.asks(id, base+"cb")); res.StatusCode != 400 || res.Header.Get("Location") != "" {
			t.Errorf("%s: %d %s", name, res.StatusCode, res.Header.Get("Location"))
		}
	}
}
