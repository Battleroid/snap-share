package app

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/mcpserver"
	"github.com/Battleroid/snap-share/internal/notify"
	"github.com/Battleroid/snap-share/internal/oauth"
	"github.com/Battleroid/snap-share/internal/version"
	"github.com/Battleroid/snap-share/internal/web"
)

// mcp: the MCP endpoint and the OAuth server apps sign in to it with. Both
// are off until an admin turns on mcp.enabled. Needs keys; init gives the
// endpoint the finished router (serveMCP).
func registerMCP(a *App) error {
	fetch := a.oauthFetch
	if fetch == nil {
		// App metadata comes from hosts users name: public addresses only,
		// with none of the exceptions admins make for notifications.
		fetch = notify.NewOutbound(notify.OutboundOptions{})
	}
	enabled := func() bool { return mcpserver.Enabled.Get(a.Settings) }
	o, err := oauth.New(oauth.Deps{
		Log: a.Log, DB: a.DB, Settings: a.Settings, Jobs: a.Jobs, Metrics: a.Obs, Keys: a.Keys, Render: a.Render, Errors: a.Errors,
		Fetch: fetch, Origin: a.Cfg.Origin(), Endpoint: mcpserver.Path, Enabled: enabled,
		SiteName: func() string { return SiteName.Get(a.Settings) },
	})
	if err != nil {
		return fmt.Errorf("oauth: %w", err)
	}
	o.Register(a.Router)
	a.OAuth = o
	m, err := mcpserver.New(mcpserver.Deps{
		Log: a.Log, DB: a.DB, Settings: a.Settings, Errors: a.Errors, Origin: a.Cfg.Origin(), Version: version.Version, Challenge: o.Challenge,
	})
	if err != nil {
		return err
	}
	m.Register(a.Router)
	a.mcp = m
	a.Accounts.SetBearerVerifier(bearers{keys: a.Keys, oauth: o})
	a.Errors.Challenge = func(r *http.Request, invalid bool) string {
		if r.URL.Path != mcpserver.Path || !enabled() {
			return ""
		}
		return o.Challenge(invalid)
	}
	return nil
}

// serveMCP gives the MCP tools the router they call, behind the limits an
// outside request with the same key meets. The tools run outside the
// request's goroutine, so panics are caught here.
func (a *App) serveMCP(router http.Handler) {
	a.mcp.SetAPI(web.Chain(router, web.Recover(a.Log, a.Errors), a.keyRateLimit))
}

// bearers sends a bearer credential to whoever issued it.
type bearers struct {
	keys  *keys.Service
	oauth *oauth.Service
}

func (b bearers) VerifyBearer(r *http.Request, token string) (*auth.Principal, error) {
	if strings.HasPrefix(token, oauth.AccessPrefix) {
		return b.oauth.VerifyBearer(r, token)
	}
	return b.keys.VerifyBearer(r, token)
}
