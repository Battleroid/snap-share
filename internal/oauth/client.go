package oauth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/Battleroid/snap-share/internal/settings"
)

// ClientHosts lists the hosts whose apps may ask to connect. The consent page
// is the only other thing between a user and a stranger's app, so by default
// it is Claude alone.
var ClientHosts = settings.Define("mcp.client_hosts", []string{"claude.ai"}, func(l []string) error {
	if len(l) > 100 {
		return errors.New("at most 100 hosts")
	}
	for _, h := range l {
		if h != "*" && !validHost.MatchString(h) {
			return fmt.Errorf("%q is not a host name; use * for any", h)
		}
	}
	return nil
})

// validHost is what may appear in a redirect target: its origin goes into the
// Content-Security-Policy header, and it is shown on the consent page.
var validHost = regexp.MustCompile(`^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$`)

const (
	docTTL     = 5 * time.Minute
	docFailTTL = 15 * time.Second
	docTimeout = 8 * time.Second
	maxCached  = 200
	maxURL     = 2048
)

// client is an app, as its metadata document describes it.
type client struct {
	ID        string // the document's URL
	Host      string // its host: what the app proves by serving the document
	Name      string // what the app calls itself
	Redirects []string
}

type cached struct {
	c     *client
	err   error
	until time.Time
}

// clientError is a problem with the app, shown to the user.
type clientError string

func (e clientError) Error() string { return string(e) }

// clientURL checks the shape of a client id: an https URL with a path and
// without credentials, fragment, query or dot segments.
func clientURL(id string) (*url.URL, error) {
	bad := clientError("This app did not identify itself in a way this server accepts.")
	if len(id) > maxURL {
		return nil, bad
	}
	u, err := url.Parse(id)
	if err != nil || u.Scheme != "https" || u.User != nil || strings.ContainsAny(id, "#?") || u.Path == "" || u.Path == "/" ||
		path.Clean(u.Path) != strings.TrimSuffix(u.Path, "/") || !validHost.MatchString(u.Hostname()) || u.String() != id {
		return nil, bad
	}
	return u, nil
}

// client looks up the app id for user.
func (s *Service) client(ctx context.Context, user int64, id string) (*client, error) {
	u, err := clientURL(id)
	if err != nil {
		return nil, err
	}
	allowed := ClientHosts.Get(s.d.Settings)
	if !slices.Contains(allowed, "*") && !slices.ContainsFunc(allowed, func(h string) bool { return strings.EqualFold(h, u.Hostname()) }) {
		return nil, clientError("Apps from " + u.Hostname() + " can't connect here. An admin can allow them in Settings, under MCP.")
	}
	now := s.now()
	s.mu.Lock()
	hit, ok := s.cache[id]
	s.mu.Unlock()
	if ok && now.Before(hit.until) {
		return hit.c, hit.err
	}
	if ok, _ := s.lookups.Allow(fmt.Sprintf("user:%d", user)); !ok {
		return nil, clientError("Too many attempts. Wait a minute and try again.")
	}
	c, err := s.fetchClient(ctx, u)
	hit = cached{c: c, err: err, until: now.Add(docTTL)}
	if err != nil {
		s.log.InfoContext(ctx, "oauth client refused", "host", u.Hostname(), "err", err)
		hit.err = clientError("This server could not verify the app at " + u.Hostname() + ". Try again in a minute.")
		hit.until = now.Add(docFailTTL)
	}
	s.mu.Lock()
	if len(s.cache) >= maxCached {
		clear(s.cache)
	}
	s.cache[id] = hit
	s.mu.Unlock()
	return hit.c, hit.err
}

// fetchClient reads the metadata document at u. Its errors are for the log
// and never carry what the document says.
func (s *Service) fetchClient(ctx context.Context, u *url.URL) (*client, error) {
	// The answer is cached for everyone, so a caller who goes away must not
	// turn it into a failure.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), docTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil) // #nosec G704 -- Fetcher refuses private addresses and redirects; u is checked by clientURL
	if err != nil {
		return nil, errors.New("bad URL")
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "snap")
	res, err := s.d.Fetch.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) {
			err = ue.Err // without the URL
		}
		return nil, fmt.Errorf("fetch: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d", res.StatusCode)
	}
	if mt, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type")); mt != "application/json" && !strings.HasSuffix(mt, "+json") {
		return nil, errors.New("not JSON")
	}
	var doc struct {
		ID         string   `json:"client_id"`
		Name       string   `json:"client_name"`
		Redirects  []string `json:"redirect_uris"`
		AuthMethod string   `json:"token_endpoint_auth_method"`
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if err != nil {
		return nil, errors.New("read failed")
	}
	if err := json.Unmarshal(b, &doc); err != nil {
		return nil, errors.New("invalid JSON")
	}
	if doc.ID != u.String() {
		return nil, errors.New("client_id does not match the URL")
	}
	if doc.AuthMethod != "" && doc.AuthMethod != "none" {
		return nil, errors.New("not a public client")
	}
	c := &client{ID: doc.ID, Host: u.Hostname(), Name: cleanName(doc.Name)}
	if c.Name == "" {
		c.Name = c.Host
	}
	for _, r := range doc.Redirects {
		if _, err := redirectURL(r); err == nil {
			c.Redirects = append(c.Redirects, r)
		}
	}
	if len(c.Redirects) == 0 {
		return nil, errors.New("no usable redirect_uris")
	}
	return c, nil
}

// cleanName keeps the printable characters of an app's name, up to 64.
func cleanName(s string) string {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsPrint(r) || unicode.IsSpace(r) }), " ")
	if r := []rune(s); len(r) > 64 {
		s = string(r[:64])
	}
	return strings.TrimSpace(s)
}

// redirectURL parses a redirect URI: https, or http to this computer.
func redirectURL(s string) (*url.URL, error) {
	u, err := url.Parse(s)
	if err != nil || len(s) > maxURL || u.User != nil || strings.Contains(s, "#") || !validHost.MatchString(u.Hostname()) {
		return nil, errors.New("bad redirect URI")
	}
	if u.Scheme != "https" && (u.Scheme != "http" || !loopback(u)) {
		return nil, errors.New("bad redirect URI")
	}
	return u, nil
}

func loopback(u *url.URL) bool {
	h := strings.ToLower(u.Hostname())
	return h == "localhost" || h == "127.0.0.1"
}

// redirect returns got when the app registered it. It must match exactly,
// except for the port of an http address on this computer, which apps pick
// when they start (RFC 8252, 7.3).
func (c *client) redirect(got string) (*url.URL, bool) {
	u, err := redirectURL(got)
	if err != nil {
		return nil, false
	}
	for _, r := range c.Redirects {
		if r == got {
			return u, true
		}
		want, err := redirectURL(r)
		if err != nil || want.Scheme != "http" || u.Scheme != "http" {
			continue
		}
		a, b := *u, *want
		a.Host, b.Host = a.Hostname(), b.Hostname()
		if a.String() == b.String() {
			return u, true
		}
	}
	return nil, false
}
