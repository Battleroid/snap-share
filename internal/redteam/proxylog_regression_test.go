package redteam_test

// Regression test: upload links and the owner's secret pages carry a token or
// a secret id in their path, and the access log filter in deploy/caddy/Caddyfile
// did not know them. Caddy's own log, which names the path of a request that
// fails while snap is down, was not filtered at all.

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestProxyLogFilterCoversRedactedRoutes(t *testing.T) {
	b, err := os.ReadFile("../../deploy/caddy/Caddyfile")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`request>uri regexp "([^"]+)" "([^"]+)"`).FindStringSubmatch(string(b))
	if m == nil {
		t.Fatal("no request>uri filter in the Caddyfile")
	}
	if n := len(regexp.MustCompile(`log \{\s+import redacted\s+\}`).FindAll(b, -1)); n != 2 {
		t.Errorf("%d logs use the filter, want the access log and Caddy's own", n)
	}
	filter := regexp.MustCompile(m[1])
	const token = "TOKENzzzzzzzzzzzz"
	param := regexp.MustCompile(`\{[^}]+\}`)
	n := 0
	for _, rt := range newEnv(t).s.App.Router.Routes() {
		// An item's slug is in every link to it, so /unlock/{slug} hides nothing.
		if !rt.Redact || !param.MatchString(rt.Pattern) || strings.HasSuffix(rt.Pattern, "/unlock/{slug}") {
			continue
		}
		n++
		_, path, _ := strings.Cut(rt.Pattern, " ")
		if got := filter.ReplaceAllString(param.ReplaceAllString(path, token), m[2]); strings.Contains(got, token) {
			t.Errorf("%s: the proxy would log %s", rt.Pattern, got)
		}
	}
	if n < 5 {
		t.Errorf("only %d routes checked", n)
	}
}
