// Package oauth lets apps connect to an account and use /mcp as it: an OAuth
// 2.1 authorization server for public clients that identify themselves by a
// metadata URL (Client ID Metadata Documents). There is no client
// registration. A connection is an API key row of kind keys.KindApp, so its
// scopes, rate limit and revocation are those of keys; its tokens are
// accepted at the MCP endpoint only.
package oauth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/jobs"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/metrics"
	"github.com/Battleroid/snap-share/internal/ratelimit"
	"github.com/Battleroid/snap-share/internal/settings"
	"github.com/Battleroid/snap-share/internal/web"
)

// Lifetimes.
const (
	CodeTTL    = 2 * time.Minute
	AccessTTL  = time.Hour
	RefreshTTL = 60 * 24 * time.Hour // since the last refresh: an unused connection ends
	// retryWindow is how long a refresh token that was just exchanged may be
	// sent again: by an app that never got the answer, or by a second session
	// that shares the sign-in (Claude Code in two terminals).
	retryWindow = 30 * time.Second
	// maxSessions caps the refresh tokens such retries leave in use.
	maxSessions = 20
)

// MaxApps caps the apps one user may have connected.
const MaxApps = 50

// AccessPrefix starts every access token.
const (
	AccessPrefix  = "snapa_"
	refreshPrefix = "snapr_"
)

// Paths.
const (
	resourceMetaPath = "/.well-known/oauth-protected-resource"
	serverMetaPath   = "/.well-known/oauth-authorization-server"
)

// Fetcher gets a client's metadata document. *notify.Outbound implements it:
// it is https only, follows no redirects and refuses private addresses.
type Fetcher interface {
	Do(*http.Request) (*http.Response, error)
}

// Deps are the service's dependencies.
type Deps struct {
	Log      *slog.Logger
	DB       *db.DB
	Settings *settings.Store
	Jobs     *jobs.Queue // nil: nothing is swept
	Metrics  *metrics.Metrics
	Keys     *keys.Service
	Render   *web.Renderer
	Errors   *web.ErrorPages
	Fetch    Fetcher
	Origin   string      // the issuer: scheme://host[:port] of the site
	Endpoint string      // path of the MCP endpoint, e.g. /mcp
	Enabled  func() bool // false: every route answers 404 and no token works
	SiteName func() string
	Now      func() time.Time
}

// Service is the authorization server and the Connected apps page.
type Service struct {
	d       Deps
	log     *slog.Logger
	now     func() time.Time
	lookups *ratelimit.Limiter // metadata fetches, per user
	tokens  *ratelimit.Limiter // token endpoint, per address

	mu    sync.Mutex
	cache map[string]cached
}

// New builds the service.
func New(d Deps) (*Service, error) {
	if d.DB == nil || d.Keys == nil || d.Render == nil || d.Errors == nil || d.Fetch == nil || d.Enabled == nil || d.Origin == "" || d.Endpoint == "" {
		return nil, errors.New("oauth: missing dependency")
	}
	s := &Service{d: d, log: d.Log, now: d.Now, cache: map[string]cached{}}
	if s.log == nil {
		s.log = slog.New(slog.DiscardHandler)
	}
	if s.now == nil {
		s.now = time.Now
	}
	s.lookups = ratelimit.New(30, time.Minute, 15).WithClock(s.now).Named("oauth_client", d.Metrics)
	s.tokens = ratelimit.New(300, time.Minute, 100).WithClock(s.now).Named("oauth_token", d.Metrics)
	if d.Jobs != nil {
		d.Jobs.Every("oauth.sweep", time.Hour, s.Sweep)
	}
	return s, nil
}

// Register adds the routes.
func (s *Service) Register(r *web.Router) {
	r.HandleFunc("GET "+resourceMetaPath, s.on(s.resourceMeta), web.Public())
	r.HandleFunc("GET "+resourceMetaPath+s.d.Endpoint, s.on(s.resourceMeta), web.Public())
	r.HandleFunc("GET "+serverMetaPath, s.on(s.serverMeta), web.Public())
	r.HandleFunc("GET /oauth/authorize", s.on(s.authorizePage), web.SignedIn())
	r.HandleFunc("POST /oauth/authorize", s.on(s.authorizeForm), web.SignedIn())
	r.HandleFunc("POST /oauth/token", s.on(s.token), web.Public())
	r.HandleFunc("POST /oauth/revoke", s.on(s.revoke), web.Public())

	r.HandleFunc("GET /settings/apps", s.appsPage, web.SignedIn())
	r.HandleFunc("POST /settings/apps/{id}/disconnect", s.disconnect, web.SignedIn())
}

func (s *Service) on(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.d.Enabled() {
			s.d.Errors.NotFound(w, r)
			return
		}
		h(w, r)
	}
}

// Resource is the URL tokens are for.
func (s *Service) Resource() string { return s.d.Origin + s.d.Endpoint }

// Scopes are the scopes an app may ask for: all but admin.
func Scopes() []auth.Scope {
	return slices.DeleteFunc(slices.Clone(auth.AllScopes), func(sc auth.Scope) bool { return sc == auth.ScopeAdmin })
}

func scopeList(scopes []auth.Scope) []string {
	out := make([]string, len(scopes))
	for i, sc := range scopes {
		out[i] = string(sc)
	}
	return out
}

func (s *Service) resourceMeta(w http.ResponseWriter, _ *http.Request) {
	web.JSON(w, http.StatusOK, map[string]any{
		"resource": s.Resource(), "authorization_servers": []string{s.d.Origin},
		"scopes_supported": scopeList(Scopes()), "bearer_methods_supported": []string{"header"},
		"resource_name": s.d.SiteName(),
	})
}

func (s *Service) serverMeta(w http.ResponseWriter, _ *http.Request) {
	none := []string{"none"}
	web.JSON(w, http.StatusOK, map[string]any{
		"issuer":                                         s.d.Origin,
		"authorization_endpoint":                         s.d.Origin + "/oauth/authorize",
		"token_endpoint":                                 s.d.Origin + "/oauth/token",
		"revocation_endpoint":                            s.d.Origin + "/oauth/revoke",
		"response_types_supported":                       []string{"code"},
		"response_modes_supported":                       []string{"query"},
		"grant_types_supported":                          []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":               []string{"S256"},
		"token_endpoint_auth_methods_supported":          none,
		"revocation_endpoint_auth_methods_supported":     none,
		"scopes_supported":                               scopeList(Scopes()),
		"client_id_metadata_document_supported":          true,
		"authorization_response_iss_parameter_supported": true,
	})
}

// Challenge is the WWW-Authenticate header of a 401 from the MCP endpoint.
func (s *Service) Challenge(invalid bool) string {
	c := `Bearer realm="snap", resource_metadata="` + s.d.Origin + resourceMetaPath + s.d.Endpoint + `"`
	if invalid {
		c += `, error="invalid_token"`
	}
	return c
}

// VerifyBearer resolves an access token. It is good for the MCP endpoint
// only: anywhere else it is an unknown credential.
func (s *Service) VerifyBearer(r *http.Request, token string) (*auth.Principal, error) {
	if r.URL.Path != s.d.Endpoint || !s.d.Enabled() || !strings.HasPrefix(token, AccessPrefix) {
		return nil, auth.ErrInvalidCredentials
	}
	ctx := r.Context()
	var user, key int64
	err := s.d.DB.R.QueryRowContext(ctx, `SELECT k.user_id, k.id FROM oauth_tokens t JOIN api_keys k ON k.id = t.key_id
		WHERE t.token_hash = ? AND t.kind = 'access' AND t.expires_at > ?`, hash(token), db.Millis(s.now())).Scan(&user, &key)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, auth.ErrInvalidCredentials
	}
	if err != nil {
		s.log.Error("oauth token lookup", "err", err)
		return nil, auth.ErrInvalidCredentials
	}
	return s.d.Keys.PrincipalFor(ctx, user, key)
}

// Sweep deletes expired codes and tokens, and ends connections whose last
// token has expired.
func (s *Service) Sweep(ctx context.Context) error {
	now := db.Millis(s.now())
	return s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM oauth_codes WHERE expires_at <= ?`, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM oauth_tokens WHERE expires_at <= ?
			OR key_id IN (SELECT id FROM api_keys WHERE kind = 'oauth' AND revoked_at IS NOT NULL)`, now); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `UPDATE api_keys SET revoked_at = ? WHERE kind = 'oauth' AND revoked_at IS NULL
			AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.key_id = api_keys.id)`, now)
		return err
	})
}

// newSecret returns 256 random bits as text, and hash what is stored of it.
func newSecret(prefix string) string { return prefix + rand.Text() + rand.Text() }

func hash(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func (s *Service) serverError(w http.ResponseWriter, r *http.Request, err error) {
	s.log.ErrorContext(r.Context(), "oauth", "route", r.Pattern, "err", err)
	s.d.Errors.Error(w, r, http.StatusInternalServerError, "Something went wrong.")
}
