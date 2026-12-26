package oauth

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/clientip"
	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/web"
)

var verifierRE = regexp.MustCompile(`^[A-Za-z0-9._~-]{43,128}$`)

// grantError answers a token request (RFC 6749, 5.2).
type grantError struct{ code, desc string }

func (e *grantError) Error() string { return e.code + ": " + e.desc }

var (
	errGrant  = &grantError{"invalid_grant", "the code or token is not valid, has expired or was already used"}
	errTarget = &grantError{"invalid_target", "tokens are for the MCP endpoint only"}
)

type tokenResponse struct {
	Access    string `json:"access_token"`
	Type      string `json:"token_type"`
	ExpiresIn int64  `json:"expires_in"`
	Refresh   string `json:"refresh_token"`
	Scope     string `json:"scope"`
}

// form reads a token or revocation request. It answers the request itself
// when it returns false.
func (s *Service) form(w http.ResponseWriter, r *http.Request) bool {
	w.Header().Set("Cache-Control", "no-store")
	if ok, wait := s.tokens.Allow("ip:" + clientip.LimitKey(clientip.From(r.Context()))); !ok {
		w.Header().Set("Retry-After", fmt.Sprint(int(wait.Seconds())+1))
		oauthError(w, http.StatusTooManyRequests, &grantError{"temporarily_unavailable", "too many requests"})
		return false
	}
	if mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mt != "application/x-www-form-urlencoded" || r.ParseForm() != nil {
		oauthError(w, http.StatusBadRequest, &grantError{"invalid_request", "send a form"})
		return false
	}
	for _, v := range r.PostForm {
		if len(v) > 1 {
			oauthError(w, http.StatusBadRequest, &grantError{"invalid_request", "a parameter is repeated"})
			return false
		}
	}
	return true
}

func oauthError(w http.ResponseWriter, status int, e *grantError) {
	web.JSON(w, status, map[string]string{"error": e.code, "error_description": e.desc})
}

// token handles POST /oauth/token.
func (s *Service) token(w http.ResponseWriter, r *http.Request) {
	if !s.form(w, r) {
		return
	}
	var (
		out *tokenResponse
		err error
	)
	switch {
	case !s.isResource(r.PostForm.Get("resource")):
		err = errTarget
	case r.PostForm.Get("grant_type") == "authorization_code":
		out, err = s.exchange(r)
	case r.PostForm.Get("grant_type") == "refresh_token":
		out, err = s.refresh(r)
	default:
		err = &grantError{"unsupported_grant_type", "use authorization_code or refresh_token"}
	}
	var ge *grantError
	switch {
	case errors.As(err, &ge):
		oauthError(w, http.StatusBadRequest, ge)
	case err != nil:
		s.log.ErrorContext(r.Context(), "oauth token", "err", err)
		oauthError(w, http.StatusInternalServerError, &grantError{"server_error", "something went wrong"})
	default:
		web.JSON(w, http.StatusOK, out)
	}
}

// exchange turns a code into a connection and its first tokens. A code works
// once: a second try, or a wrong verifier, ends it and what it made.
func (s *Service) exchange(r *http.Request) (*tokenResponse, error) {
	ctx, f := r.Context(), r.PostForm
	if err := s.known(ctx, `SELECT 1 FROM oauth_codes WHERE code_hash = ?`, f.Get("code")); err != nil {
		return nil, err
	}
	var (
		out     *tokenResponse
		refused error // returned after the transaction commits what it ended
	)
	err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		out, refused = nil, nil
		var (
			user                                          int64
			clientID, name, redirect, challenge, scopeSet string
			expires                                       int64
			used, key                                     sql.NullInt64
		)
		h := hash(f.Get("code"))
		err := tx.QueryRowContext(ctx, `SELECT user_id, client_id, client_name, redirect_uri, challenge, scopes, expires_at, used_at, key_id
			FROM oauth_codes WHERE code_hash = ?`, h).Scan(&user, &clientID, &name, &redirect, &challenge, &scopeSet, &expires, &used, &key)
		if errors.Is(err, sql.ErrNoRows) {
			return errGrant
		}
		if err != nil {
			return err
		}
		now := s.now()
		if used.Valid {
			refused = errGrant
			return s.endTx(ctx, tx, r, user, key.Int64, "code_reuse")
		}
		if _, err := tx.ExecContext(ctx, `UPDATE oauth_codes SET used_at = ? WHERE code_hash = ?`, db.Millis(now), h); err != nil {
			return err
		}
		if expires <= db.Millis(now) || clientID != f.Get("client_id") || redirect != f.Get("redirect_uri") || !verify(challenge, f.Get("code_verifier")) {
			refused = errGrant
			return nil
		}
		if err := s.usable(ctx, user, 0); err != nil {
			return err
		}
		var apps int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM api_keys WHERE user_id = ? AND kind = 'oauth' AND revoked_at IS NULL`, user).Scan(&apps); err != nil {
			return err
		}
		if apps >= MaxApps {
			return &grantError{"invalid_grant", "too many connected apps"}
		}
		var scopes []auth.Scope
		if err := json.Unmarshal([]byte(scopeSet), &scopes); err != nil {
			return err
		}
		actor := s.actor(r, user, map[string]any{"client_id": clientID})
		id, err := s.d.Keys.Store().CreateAppTx(ctx, tx, user, keys.NewKey{Name: name, Scopes: scopes}, actor)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO oauth_grants (key_id, client_id) VALUES (?, ?)`, id, clientID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE oauth_codes SET key_id = ? WHERE code_hash = ?`, id, h); err != nil {
			return err
		}
		out, err = s.issueTx(ctx, tx, id, scopes)
		return err
	})
	if err == nil {
		err = refused
	}
	if err != nil {
		return nil, err
	}
	return out, nil
}

// known looks a secret up before a write transaction is opened for it, so
// made-up ones never hold up the single writer.
func (s *Service) known(ctx context.Context, query, secret string) error {
	var one int
	err := s.d.DB.R.QueryRowContext(ctx, query, hash(secret)).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return errGrant
	}
	return err
}

// usable checks that user, through the connection key (0: none yet), may
// still sign in.
func (s *Service) usable(ctx context.Context, user, key int64) error {
	_, err := s.d.Keys.PrincipalFor(ctx, user, key)
	if errors.Is(err, auth.ErrInvalidCredentials) || errors.Is(err, auth.ErrForbiddenNetwork) {
		return errGrant
	}
	return err
}

// refresh exchanges a refresh token for new tokens. Each works once: seeing
// an exchanged one again means two parties hold it, so the connection ends.
// Within retryWindow it is taken for a retry, or for another session of the
// same app that refreshed at the same moment, and gets tokens of its own.
func (s *Service) refresh(r *http.Request) (*tokenResponse, error) {
	ctx, f := r.Context(), r.PostForm
	if err := s.known(ctx, `SELECT 1 FROM oauth_tokens WHERE token_hash = ? AND kind = 'refresh'`, f.Get("refresh_token")); err != nil {
		return nil, err
	}
	var (
		out     *tokenResponse
		refused error
	)
	err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		out, refused = nil, nil
		var (
			key, user, expires int64
			used, revoked      sql.NullInt64
			clientID, set      string
		)
		h := hash(f.Get("refresh_token"))
		err := tx.QueryRowContext(ctx, `SELECT t.key_id, t.expires_at, t.used_at, k.user_id, k.revoked_at, k.scopes, g.client_id
			FROM oauth_tokens t JOIN api_keys k ON k.id = t.key_id JOIN oauth_grants g ON g.key_id = k.id
			WHERE t.token_hash = ? AND t.kind = 'refresh'`, h).Scan(&key, &expires, &used, &user, &revoked, &set, &clientID)
		if errors.Is(err, sql.ErrNoRows) {
			return errGrant
		}
		if err != nil {
			return err
		}
		now := s.now()
		if revoked.Valid || expires <= db.Millis(now) || clientID != f.Get("client_id") {
			return errGrant
		}
		// A disabled account keeps no connection.
		if err := s.usable(ctx, user, key); err != nil {
			return err
		}
		if used.Valid {
			if now.Sub(db.Time(used.Int64)) > retryWindow {
				refused = errGrant
				return s.endTx(ctx, tx, r, user, key, "refresh_reuse")
			}
			var live int
			if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM oauth_tokens WHERE key_id = ? AND kind = 'refresh' AND used_at IS NULL`, key).Scan(&live); err != nil {
				return err
			}
			if live >= maxSessions {
				return errGrant
			}
		} else if _, err := tx.ExecContext(ctx, `UPDATE oauth_tokens SET used_at = ? WHERE token_hash = ?`, db.Millis(now), h); err != nil {
			return err
		}
		var scopes []auth.Scope
		if err := json.Unmarshal([]byte(set), &scopes); err != nil {
			return err
		}
		out, err = s.issueTx(ctx, tx, key, scopes)
		return err
	})
	if err == nil {
		err = refused
	}
	if err != nil {
		return nil, err
	}
	return out, nil
}

// issueTx makes an access and a refresh token for the connection key.
func (s *Service) issueTx(ctx context.Context, tx *sql.Tx, key int64, scopes []auth.Scope) (*tokenResponse, error) {
	access, refresh := newSecret(AccessPrefix), newSecret(refreshPrefix)
	now := s.now()
	for _, t := range []struct {
		token, kind string
		ttl         time.Duration
	}{{access, "access", AccessTTL}, {refresh, "refresh", RefreshTTL}} {
		if _, err := tx.ExecContext(ctx, `INSERT INTO oauth_tokens (token_hash, key_id, kind, expires_at) VALUES (?, ?, ?, ?)`,
			hash(t.token), key, t.kind, db.Millis(now.Add(t.ttl))); err != nil {
			return nil, err
		}
	}
	return &tokenResponse{Access: access, Type: "Bearer", ExpiresIn: int64(AccessTTL / time.Second), Refresh: refresh,
		Scope: strings.Join(scopeList(scopes), " ")}, nil
}

// endTx ends user's connection key (0: none was made).
func (s *Service) endTx(ctx context.Context, tx *sql.Tx, r *http.Request, user, key int64, reason string) error {
	if key == 0 {
		return nil
	}
	err := s.d.Keys.Store().RevokeTx(ctx, tx, user, key, s.actor(r, user, map[string]any{"reason": reason}))
	if errors.Is(err, keys.ErrNotFound) {
		return nil
	}
	return err
}

// actor is the audit actor of a request that carries no principal.
func (s *Service) actor(r *http.Request, user int64, details map[string]any) accounts.AuditEntry {
	a := accounts.Actor(r)
	a.ActorUserID, a.Details = user, details
	return a
}

// verify checks a PKCE verifier against its S256 challenge.
func verify(challenge, verifier string) bool {
	if !verifierRE.MatchString(verifier) {
		return false
	}
	h := sha256.Sum256([]byte(verifier))
	return subtle.ConstantTimeCompare([]byte(base64.RawURLEncoding.EncodeToString(h[:])), []byte(challenge)) == 1
}

// revoke handles POST /oauth/revoke (RFC 7009): the app disconnects itself.
// Every token it doesn't know gets the same 200.
func (s *Service) revoke(w http.ResponseWriter, r *http.Request) {
	if !s.form(w, r) {
		return
	}
	ctx := r.Context()
	err := s.known(ctx, `SELECT 1 FROM oauth_tokens WHERE token_hash = ?`, r.PostForm.Get("token"))
	if errors.Is(err, errGrant) {
		w.WriteHeader(http.StatusOK)
		return
	}
	if err == nil {
		err = s.revokeToken(r)
	}
	if err != nil {
		s.log.ErrorContext(ctx, "oauth revoke", "err", err)
		oauthError(w, http.StatusInternalServerError, &grantError{"server_error", "something went wrong"})
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Service) revokeToken(r *http.Request) error {
	ctx := r.Context()
	return s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		var user, key int64
		err := tx.QueryRowContext(ctx, `SELECT k.user_id, k.id FROM oauth_tokens t JOIN api_keys k ON k.id = t.key_id
			WHERE t.token_hash = ?`, hash(r.PostForm.Get("token"))).Scan(&user, &key)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		return s.endTx(ctx, tx, r, user, key, "app")
	})
}
