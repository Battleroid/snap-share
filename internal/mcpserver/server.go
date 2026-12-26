// Package mcpserver serves /mcp: a Model Context Protocol endpoint that lets
// an agent use an account through tools. Each tool calls the matching
// /api/v1 route inside the process as the caller, so scopes, limits,
// ownership and validation are exactly those of the API.
package mcpserver

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/settings"
	"github.com/Battleroid/snap-share/internal/web"
)

// Path is the endpoint.
const Path = "/mcp"

// Enabled turns the endpoint, and signing in to it, on.
var Enabled = settings.Define("mcp.enabled", false, nil)

const (
	callTimeout = 60 * time.Second // one tool call, waiting included
	maxCalls    = 16               // tool calls running at once
	maxKeyCalls = 4                // of one key
	maxAnswer   = 24 << 20         // bytes read from an API answer
)

// Deps are the service's dependencies.
type Deps struct {
	Log       *slog.Logger
	DB        *db.DB
	Settings  *settings.Store
	Errors    *web.ErrorPages
	Origin    string // scheme://host[:port] of the site
	Version   string
	Challenge func(invalid bool) string // WWW-Authenticate for a 401
}

// Service is the MCP endpoint.
type Service struct {
	d      Deps
	api    http.Handler
	h      http.Handler
	scopes map[string][]auth.Scope // tool name: what it needs

	all  chan struct{} // a slot per running call
	mu   sync.Mutex
	keys map[int64]*keySlots
}

type keySlots struct {
	c     chan struct{}
	users int // calls running or waiting; guarded by Service.mu
}

// slot waits until the caller may run a tool. Calls hold whole texts in
// memory, so their number is limited, overall and per key.
func (s *Service) slot(ctx context.Context) (release func(), err error) {
	key := auth.FromContext(ctx).KeyID
	s.mu.Lock()
	k := s.keys[key]
	if k == nil {
		k = &keySlots{c: make(chan struct{}, maxKeyCalls)}
		s.keys[key] = k
	}
	k.users++
	s.mu.Unlock()
	leave := func() {
		s.mu.Lock()
		if k.users--; k.users == 0 {
			delete(s.keys, key)
		}
		s.mu.Unlock()
	}
	busy := errors.New("the server is busy; try again")
	select {
	case k.c <- struct{}{}:
	case <-ctx.Done():
		leave()
		return nil, busy
	}
	select {
	case s.all <- struct{}{}:
	case <-ctx.Done():
		<-k.c
		leave()
		return nil, busy
	}
	return func() { <-s.all; <-k.c; leave() }, nil
}

const instructions = `snap is a self-hosted place to share files, pastes, short links, albums and one-time secrets. Every tool acts on the signed-in user's own content.

- Tools that take an item or album accept its id or its link; albums also by title.
- To upload a file, call create_upload_link and send the file with one plain HTTP PUT (curl -T file "URL"). If you can't make web requests, upload_small_file takes up to 512 KB inline.
- To share a set of captures: create_album, then one upload link per file with that album, then give the user the album's url.
- New content is unlisted unless told otherwise: anyone with the link can open it.
- Deleting can't be undone.`

// New builds the service. Call SetAPI before serving.
func New(d Deps) (*Service, error) {
	if d.DB == nil || d.Settings == nil || d.Errors == nil || d.Challenge == nil || d.Origin == "" {
		return nil, errors.New("mcpserver: missing dependency")
	}
	if d.Log == nil {
		d.Log = slog.New(slog.DiscardHandler)
	}
	s := &Service{d: d, scopes: map[string][]auth.Scope{}, all: make(chan struct{}, maxCalls), keys: map[int64]*keySlots{}}
	srv := mcp.NewServer(&mcp.Implementation{Name: "snap", Title: "snap", Version: d.Version, WebsiteURL: d.Origin}, &mcp.ServerOptions{
		Instructions: instructions,
		// No listChanged: the tools never change, so there is nothing for a
		// client to keep a stream open for.
		Capabilities: &mcp.ServerCapabilities{Tools: &mcp.ToolCapabilities{}},
	})
	s.addTools(srv)
	srv.AddReceivingMiddleware(s.onlyAllowed)
	s.h = mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return srv }, &mcp.StreamableHTTPOptions{
		Stateless: true, JSONResponse: true,
		// Behind a reverse proxy on the same machine every request arrives on
		// a loopback address with the public host. The bearer token already
		// stops the DNS rebinding this protects against.
		DisableLocalhostProtection: true,
		MaxRequestBodyBytes:        web.MaxFormBody,
	})
	return s, nil
}

// SetAPI installs the handler tools send their requests to: the app's router,
// with its per-key rate limit and panic recovery.
func (s *Service) SetAPI(h http.Handler) { s.api = h }

// Register adds the endpoint.
func (s *Service) Register(r *web.Router) {
	r.HandleFunc("POST "+Path, s.serve, web.Public())
	// Clients probe with GET (for a server stream) and DELETE (to end a
	// session); this server has neither, which the protocol answers with 405.
	r.HandleFunc("GET "+Path, s.serve, web.Public())
	r.HandleFunc("DELETE "+Path, s.serve, web.Public())
}

func (s *Service) serve(w http.ResponseWriter, r *http.Request) {
	if !Enabled.Get(s.d.Settings) {
		s.d.Errors.NotFound(w, r)
		return
	}
	// Keys and connected apps only: a browser session has no business here.
	if !auth.FromContext(r.Context()).ViaKey() {
		w.Header().Set("WWW-Authenticate", s.d.Challenge(false))
		w.Header().Set("Cache-Control", "no-store")
		web.JSON(w, http.StatusUnauthorized, map[string]string{"error": "Sign in, or send an API key as a bearer token."})
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	// One message per request, so that the per-key limit counts calls. Only
	// one old protocol version had batches, and clients don't send them.
	body, err := io.ReadAll(r.Body)
	if err != nil {
		web.JSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Request body is too large."})
		return
	}
	if b := bytes.TrimSpace(body); len(b) > 0 && b[0] == '[' {
		web.JSON(w, http.StatusBadRequest, map[string]string{"error": "Send one message per request; batches are not supported."})
		return
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	s.h.ServeHTTP(w, r)
}

// onlyAllowed leaves out of tools/list what the caller's scopes don't allow.
// It is a convenience: the API checks every call.
func (s *Service) onlyAllowed(next mcp.MethodHandler) mcp.MethodHandler {
	return func(ctx context.Context, method string, req mcp.Request) (mcp.Result, error) {
		res, err := next(ctx, method, req)
		list, ok := res.(*mcp.ListToolsResult)
		if err != nil || !ok || list == nil {
			return res, err
		}
		p := auth.FromContext(ctx)
		out := *list
		out.CacheScope = "private"
		out.Tools = slices.DeleteFunc(slices.Clone(list.Tools), func(t *mcp.Tool) bool {
			return slices.ContainsFunc(s.scopes[t.Name], func(sc auth.Scope) bool { return !p.Can(sc) })
		})
		return &out, nil
	}
}

// audit records what a tool deleted.
func (s *Service) audit(ctx context.Context, target string, details map[string]any) {
	ctx = context.WithoutCancel(ctx) // it is gone, whether or not the caller waited
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, Path, nil)
	if err != nil {
		return
	}
	e := accounts.Actor(r)
	e.Action, e.Target, e.Details = "mcp.delete", target, details
	if err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error { return accounts.AuditTx(ctx, tx, e) }); err != nil {
		s.d.Log.ErrorContext(ctx, "mcp audit", "err", err)
	}
}

// slugOf is the name in a link to this site, or "" when s is not one. A bare
// name is returned as it is.
func (s *Service) slugOf(link string) string {
	link = strings.TrimSpace(link)
	if rest, ok := cutPrefixFold(link, s.d.Origin+"/"); ok {
		link = rest
	} else if strings.Contains(link, "://") {
		return ""
	}
	link, _, _ = strings.Cut(link, "#")
	link, _, _ = strings.Cut(link, "?")
	link, _, _ = strings.Cut(link, "/")
	link, _, _ = strings.Cut(link, ".") // /{slug}.{ext}
	return link
}

func cutPrefixFold(s, prefix string) (string, bool) {
	if len(s) < len(prefix) || !strings.EqualFold(s[:len(prefix)], prefix) {
		return s, false
	}
	return s[len(prefix):], true
}
