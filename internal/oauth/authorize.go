package oauth

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/web"
)

// authRequest is a checked authorization request.
type authRequest struct {
	client    *client
	redirect  *url.URL
	uri       string // the redirect URI as sent
	state     string
	challenge string
	scopes    []auth.Scope // asked for
}

// authError goes back to the app (RFC 6749, 4.1.2.1).
type authError struct{ code, desc string }

func (e authError) Error() string { return e.code + ": " + e.desc }

var challengeRE = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// params are the request parameters the consent form carries along.
var params = []string{"response_type", "client_id", "redirect_uri", "state", "scope", "code_challenge", "code_challenge_method", "resource"}

// parse checks an authorization request. Until the app and its redirect URI
// are known to be good, errors are shown here (clientError) and nothing is
// sent anywhere; after that they are an authError for the app, and the
// returned request says where to send it.
func (s *Service) parse(r *http.Request, v url.Values) (*authRequest, error) {
	for _, p := range params {
		if len(v[p]) > 1 {
			return nil, clientError("The app sent an invalid request.")
		}
	}
	c, err := s.client(r.Context(), auth.FromContext(r.Context()).UserID, v.Get("client_id"))
	if err != nil {
		return nil, err
	}
	req := &authRequest{client: c, uri: v.Get("redirect_uri"), state: v.Get("state"), challenge: v.Get("code_challenge")}
	var ok bool
	if req.redirect, ok = c.redirect(req.uri); !ok {
		return nil, clientError("The app asked to return to an address it has not registered.")
	}
	switch {
	case v.Get("response_type") != "code":
		return req, authError{"unsupported_response_type", "response_type must be code"}
	case v.Get("code_challenge_method") != "S256" || !challengeRE.MatchString(req.challenge):
		return req, authError{"invalid_request", "PKCE with S256 is required"}
	case !s.isResource(v.Get("resource")):
		return req, authError{"invalid_target", "resource must be " + s.Resource()}
	}
	asked := strings.Fields(v.Get("scope"))
	for _, sc := range Scopes() {
		if len(asked) == 0 || slices.Contains(asked, string(sc)) {
			req.scopes = append(req.scopes, sc)
		}
	}
	if len(req.scopes) == 0 {
		return req, authError{"invalid_scope", "none of the scopes can be granted"}
	}
	return req, nil
}

// isResource reports whether res names the MCP endpoint. Tokens are only ever
// for it, so leaving it out is fine.
func (s *Service) isResource(res string) bool {
	return res == "" || strings.TrimSuffix(res, "/") == s.Resource()
}

// sendBack redirects to the app with the answer.
func (s *Service) sendBack(w http.ResponseWriter, r *http.Request, req *authRequest, answer url.Values) {
	if req.state != "" {
		answer.Set("state", req.state)
	}
	answer.Set("iss", s.d.Origin)
	u := *req.redirect
	if u.RawQuery != "" {
		u.RawQuery += "&"
	}
	u.RawQuery += answer.Encode()
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	http.Redirect(w, r, u.String(), http.StatusSeeOther) // #nosec G710 -- a redirect URI the app registered (client.redirect)
}

// refuse answers a request parse did not accept.
func (s *Service) refuse(w http.ResponseWriter, r *http.Request, req *authRequest, err error) {
	var ce clientError
	var ae authError
	switch {
	case errors.As(err, &ce):
		s.d.Errors.Error(w, r, http.StatusBadRequest, ce.Error())
	case errors.As(err, &ae) && req != nil:
		s.sendBack(w, r, req, url.Values{"error": {ae.code}, "error_description": {ae.desc}})
	default:
		s.serverError(w, r, err)
	}
}

type scopeChoice struct {
	Name    auth.Scope
	Hint    string
	Checked bool
}

type field struct{ Name, Value string }

// unticked scopes need a deliberate choice: what they do can't be undone, or
// is more private than the rest.
func unticked(sc auth.Scope) bool {
	return sc == auth.ScopeItemsDelete || strings.HasPrefix(string(sc), "secrets:")
}

// authorizePage handles GET /oauth/authorize: who is asking, and for what.
func (s *Service) authorizePage(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	req, err := s.parse(r, q)
	if err != nil {
		s.refuse(w, r, req, err)
		return
	}
	s.consent(w, r, http.StatusOK, req, q, nil, "")
}

func (s *Service) consent(w http.ResponseWriter, r *http.Request, status int, req *authRequest, v url.Values, picked []auth.Scope, problem string) {
	choices := make([]scopeChoice, 0, len(req.scopes))
	for _, sc := range req.scopes {
		c := scopeChoice{Name: sc, Hint: scopeHint(sc), Checked: !unticked(sc)}
		if problem != "" {
			c.Checked = slices.Contains(picked, sc)
		}
		choices = append(choices, c)
	}
	var fields []field
	for _, p := range params {
		if v.Has(p) {
			fields = append(fields, field{p, v.Get(p)})
		}
	}
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	web.AllowFormTarget(h, req.redirect.Scheme+"://"+req.redirect.Host)
	s.d.Render.Page(w, r, status, "oauth/consent", web.Page{Title: "Connect " + req.client.Name, Data: map[string]any{
		"App": req.client.Name, "Host": req.client.Host, "Local": loopback(req.redirect), "Return": req.redirect.Hostname(),
		"User": auth.FromContext(r.Context()).Username, "Scopes": choices, "Fields": fields, "Error": problem,
	}})
}

// authorizeForm handles POST /oauth/authorize: the user's answer. The request
// is checked again from the start; the form's hidden fields prove nothing.
func (s *Service) authorizeForm(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		s.d.Errors.Error(w, r, http.StatusBadRequest, "Invalid form.")
		return
	}
	req, err := s.parse(r, r.PostForm)
	if err != nil {
		s.refuse(w, r, req, err)
		return
	}
	if r.PostForm.Get("decision") != "allow" {
		s.sendBack(w, r, req, url.Values{"error": {"access_denied"}, "error_description": {"the user refused"}})
		return
	}
	var granted []auth.Scope
	for _, sc := range req.scopes {
		if slices.Contains(r.PostForm["grant"], string(sc)) {
			granted = append(granted, sc)
		}
	}
	if len(granted) == 0 {
		s.consent(w, r, http.StatusBadRequest, req, r.PostForm, nil, "Pick at least one permission, or cancel.")
		return
	}
	ctx := r.Context()
	p := auth.FromContext(ctx)
	apps, err := s.d.Keys.Store().Apps(ctx, p.UserID)
	if err != nil {
		s.serverError(w, r, err)
		return
	}
	if len(apps) >= MaxApps {
		s.consent(w, r, http.StatusConflict, req, r.PostForm, granted, "You have too many connected apps. Disconnect one in Settings first.")
		return
	}
	scopes, err := json.Marshal(scopeList(granted))
	if err != nil {
		s.serverError(w, r, err)
		return
	}
	code := newSecret("")
	err = s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO oauth_codes (code_hash, user_id, client_id, client_name, redirect_uri, challenge, scopes, expires_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, hash(code), p.UserID, req.client.ID, req.client.Name, req.uri, req.challenge, string(scopes),
			db.Millis(s.now().Add(CodeTTL)))
		return err
	})
	if err != nil {
		s.serverError(w, r, err)
		return
	}
	s.sendBack(w, r, req, url.Values{"code": {code}})
}
