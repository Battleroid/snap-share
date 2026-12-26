package oauth_test

import (
	"net/http"
	"strings"
	"testing"
)

// The usual attacks on an authorization server.

// Nothing is ever sent to an address the app did not register.
func TestNoOpenRedirect(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	for _, v := range [][2]string{
		{webApp, "https://evil.example/cb"},
		{webApp, webBack + "/../../evil"},
		{webApp, webBack + "?next=evil"},
		{webApp, "https://claude.ai:444/api/mcp/auth_callback"},
		{webApp, "https://claude.ai@evil.example/api/mcp/auth_callback"},
		{webApp, codeBack},
		{webApp, ""},
		{codeApp, "https://localhost:3118/callback"},
		{codeApp, "http://localhost.evil.example:3118/callback"},
		{codeApp, "http://localhost:3118/other"},
		{codeApp, "http://evil.example/callback"},
	} {
		// A second, bad parameter must not turn the error into a redirect either.
		res, _ := e.page(c, e.asks(v[0], v[1], "response_type", "token"))
		if res.StatusCode != http.StatusBadRequest || res.Header.Get("Location") != "" {
			t.Errorf("GET %s: %d %q", v[1], res.StatusCode, res.Header.Get("Location"))
		}
		// The form's hidden fields are checked like the first request.
		if res := e.answer(c, e.asks(v[0], v[1]), "allow", "items:read"); res.StatusCode != http.StatusBadRequest || res.Header.Get("Location") != "" {
			t.Errorf("POST %s: %d %q", v[1], res.StatusCode, res.Header.Get("Location"))
		}
	}
	twice := e.asks(webApp, webBack)
	twice.Add("redirect_uri", "https://evil.example/cb")
	if res, _ := e.page(c, twice); res.StatusCode != http.StatusBadRequest {
		t.Errorf("repeated redirect_uri: %d", res.StatusCode)
	}
}

func TestBadRequestsGoBackWithoutACode(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	for want, change := range map[string][]string{
		"unsupported_response_type": {"response_type", "token"},
		"invalid_request":           {"code_challenge_method", "plain"},
		"invalid_target":            {"resource", "https://other.example/mcp"},
		"invalid_scope":             {"scope", "admin"},
	} {
		for _, res := range []*resp{
			func() *resp { r, _ := e.page(c, e.asks(webApp, webBack, change...)); return r }(),
			e.answer(c, e.asks(webApp, webBack, change...), "allow", "items:read", "admin"),
		} {
			loc := res.Header.Get("Location")
			if !strings.HasPrefix(loc, webBack+"?") || !strings.Contains(loc, "error="+want) || strings.Contains(loc, "code=") {
				t.Errorf("%s: %d %q", want, res.StatusCode, loc)
			}
		}
	}
	if res, _ := e.page(c, e.asks(webApp, webBack, "code_challenge", "")); !strings.Contains(res.Header.Get("Location"), "error=invalid_request") {
		t.Error("a request without PKCE was accepted")
	}
}

// Another site can't submit the consent form for a signed-in user.
func TestConsentNeedsThisSite(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	f := e.asks(webApp, webBack)
	f.Set("decision", "allow")
	f.Set("grant", "items:read")
	req := e.s.Request(t, "POST", "/oauth/authorize", strings.NewReader(f.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	req.Header.Set("Origin", "https://evil.example")
	req.AddCookie(c)
	if res, _ := e.send(req); res.StatusCode != http.StatusForbidden {
		t.Errorf("cross-site consent: %d", res.StatusCode)
	}
}

func TestStolenCode(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	for what, change := range map[string][2]string{
		"without the verifier": {"code_verifier", ""},
		"with a wrong one":     {"code_verifier", strings.Repeat("x", 43)},
		"by another app":       {"client_id", codeApp},
		"to another address":   {"redirect_uri", "https://claude.ai/other"},
	} {
		code := e.code(c, webApp, webBack, "items:read")
		v := redeem(webApp, webBack, code)
		v.Set(change[0], change[1])
		if n, m := e.post("/oauth/token", v); n != 400 || m["error"] != "invalid_grant" {
			t.Errorf("%s: %d %v", what, n, m)
		}
		// The failed try used it up.
		if n, _ := e.post("/oauth/token", redeem(webApp, webBack, code)); n != 400 {
			t.Errorf("%s, then the right way: %d", what, n)
		}
	}
	// A code used twice ends what the first use made.
	code := e.code(c, webApp, webBack, "items:read")
	n, m := e.post("/oauth/token", redeem(webApp, webBack, code))
	if n != 200 {
		t.Fatalf("first use: %d %v", n, m)
	}
	if n, _ := e.post("/oauth/token", redeem(webApp, webBack, code)); n != 400 {
		t.Errorf("second use: %d", n)
	}
	if e.use("POST", "/mcp", m["access_token"]) != 401 || e.audited("oauth.disconnect", "code_reuse") != 1 {
		t.Error("the connection survived a replayed code")
	}
	v := redeem(webApp, webBack, e.code(c, webApp, webBack, "items:read"))
	v.Set("resource", "https://other.example/mcp")
	if n, m := e.post("/oauth/token", v); n != 400 || m["error"] != "invalid_target" {
		t.Errorf("another resource: %d %v", n, m)
	}
}

func TestStolenRefreshToken(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	first := e.signIn(c, "items:read")
	if n, _ := e.post("/oauth/token", renew(codeApp, first["refresh_token"])); n != 400 {
		t.Errorf("another app: %d", n)
	}
	_, second := e.post("/oauth/token", renew(webApp, first["refresh_token"]))

	// Right after, the old one is a retry, or another terminal that shares
	// the sign-in: both can go on. There is a limit to how many.
	n, third := e.post("/oauth/token", renew(webApp, first["refresh_token"]))
	if n != 200 || e.use("POST", "/mcp", third["access_token"]) != 200 || e.use("POST", "/mcp", second["access_token"]) != 200 {
		t.Fatalf("retry: %d %v", n, third)
	}
	if n, _ := e.post("/oauth/token", renew(webApp, second["refresh_token"])); n != 200 {
		t.Errorf("the first session after a retry: %d", n)
	}
	for range 30 {
		n, _ = e.post("/oauth/token", renew(webApp, first["refresh_token"]))
	}
	if n != 400 {
		t.Errorf("retries without end: %d", n)
	}

	// Later, seeing it again ends the connection.
	first = e.signIn(c, "items:read")
	_, second = e.post("/oauth/token", renew(webApp, first["refresh_token"]))
	e.exec(`UPDATE oauth_tokens SET used_at = used_at - 60000 WHERE used_at IS NOT NULL`)
	if n, _ := e.post("/oauth/token", renew(webApp, first["refresh_token"])); n != 400 || e.use("POST", "/mcp", second["access_token"]) != 401 {
		t.Errorf("replay: %d", n)
	}
	if e.audited("oauth.disconnect", "refresh_reuse") != 1 {
		t.Error("reuse is not in the audit log")
	}
}

// A token is for /mcp, whatever its scopes; and only an access token is one.
func TestTokenOnlyWorksAtMCP(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	m := e.signIn(c, "items:read", "items:write", "items:delete")
	for _, p := range []string{"/api/v1/items", "/api/v1/me", "/mcp/", "/", "/dashboard", "/settings/apps", "/MCP", "//mcp"} {
		if n := e.use("GET", p, m["access_token"]); n != 401 {
			t.Errorf("GET %s: %d", p, n)
		}
	}
	if n := e.use("POST", "/api/v1/pastes", m["access_token"]); n != 401 {
		t.Errorf("POST a paste: %d", n)
	}
	if n := e.use("POST", "/mcp", m["refresh_token"]); n != 401 {
		t.Errorf("refresh token at /mcp: %d", n)
	}
}

// Taking an account away takes its apps along.
func TestConnectionEndsWithTheAccount(t *testing.T) {
	e := newEnv(t)
	u, c := e.user("ann")
	m := e.signIn(c, "items:read")
	e.exec(`UPDATE users SET status = 'disabled' WHERE id = ?`, u.ID)
	if n := e.use("POST", "/mcp", m["access_token"]); n != 401 {
		t.Errorf("disabled account: %d", n)
	}
	if n, _ := e.post("/oauth/token", renew(webApp, m["refresh_token"])); n != 400 {
		t.Errorf("refresh for a disabled account: %d", n)
	}
	e.exec(`UPDATE users SET status = 'active' WHERE id = ?`, u.ID)
	req := e.s.Request(t, "POST", "/settings/security/signout-all", nil)
	req.AddCookie(c)
	if res, _ := e.send(req); res.StatusCode >= 400 {
		t.Fatalf("sign out everywhere: %d", res.StatusCode)
	}
	if n := e.use("POST", "/mcp", m["access_token"]); n != 401 {
		t.Errorf("after sign out everywhere: %d", n)
	}
}

// Taking an account back also ends a sign-in that has not finished.
func TestPendingCodeEndsWithTheKeys(t *testing.T) {
	e := newEnv(t)
	u, c := e.user("ann")
	disabled := e.code(c, webApp, webBack, "items:read")
	e.exec(`UPDATE users SET status = 'disabled' WHERE id = ?`, u.ID)
	if n, _ := e.post("/oauth/token", redeem(webApp, webBack, disabled)); n != 400 {
		t.Errorf("code of a disabled account: %d", n)
	}
	e.exec(`UPDATE users SET status = 'active' WHERE id = ?`, u.ID)
	code := e.code(c, webApp, webBack, "items:read")
	req := e.s.Request(t, "POST", "/settings/security/signout-all", nil)
	req.AddCookie(c)
	e.send(req)
	if n, _ := e.post("/oauth/token", redeem(webApp, webBack, code)); n != 400 {
		t.Errorf("code after sign out everywhere: %d", n)
	}
}

// Codes and tokens are stored as hashes and stay out of the audit log.
func TestNothingSecretInTheDatabase(t *testing.T) {
	e := newEnv(t)
	_, c := e.user("ann")
	code := e.code(c, webApp, webBack, "items:read")
	_, m := e.post("/oauth/token", redeem(webApp, webBack, code))
	var n int
	if err := e.s.App.DB.R.QueryRow(`SELECT (SELECT count(*) FROM oauth_codes WHERE code_hash = ?1)
		+ (SELECT count(*) FROM oauth_tokens WHERE token_hash IN (?2, ?3))
		+ (SELECT count(*) FROM audit_log WHERE instr(details, ?1) OR instr(details, ?2) OR instr(details, ?3))`,
		code, m["access_token"], m["refresh_token"]).Scan(&n); err != nil || n != 0 {
		t.Errorf("%d rows hold a code or token as it was sent: %v", n, err)
	}
}
