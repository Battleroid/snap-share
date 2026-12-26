package oauth

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/web"
)

func scopeHint(sc auth.Scope) string { return keys.ScopeHint(sc) }

type appRow struct {
	ID         int64
	Name, Host string
	Scopes     []scopeChoice
	CreatedAt  time.Time
	LastUsedAt *time.Time
	LastIP     string
}

// appsPage handles GET /settings/apps: how to connect, and what is connected.
func (s *Service) appsPage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	list, err := s.d.Keys.Store().Apps(ctx, auth.FromContext(ctx).UserID)
	if err != nil {
		s.serverError(w, r, err)
		return
	}
	rows := make([]appRow, 0, len(list))
	for _, k := range list {
		row := appRow{ID: k.ID, Name: k.Name, CreatedAt: k.CreatedAt, LastUsedAt: k.LastUsedAt, LastIP: k.LastUsedIP}
		var client string
		if err := s.d.DB.R.QueryRowContext(ctx, `SELECT client_id FROM oauth_grants WHERE key_id = ?`, k.ID).Scan(&client); err != nil {
			s.serverError(w, r, err)
			return
		}
		if u, err := url.Parse(client); err == nil {
			row.Host = u.Hostname()
		}
		for _, sc := range k.Scopes {
			row.Scopes = append(row.Scopes, scopeChoice{Name: sc, Hint: scopeHint(sc)})
		}
		rows = append(rows, row)
	}
	notice := ""
	if r.URL.Query().Get("done") == "disconnected" {
		notice = "App disconnected."
	}
	w.Header().Set("Cache-Control", "no-store")
	s.d.Render.Page(w, r, http.StatusOK, "oauth/apps", web.Page{Title: "Connected apps", Nav: "settings", Data: map[string]any{
		"Apps": rows, "Enabled": s.d.Enabled(), "URL": s.Resource(), "Notice": notice,
		"Command": "claude mcp add --transport http --scope user snap " + s.Resource(),
	}})
}

// disconnect handles POST /settings/apps/{id}/disconnect.
func (s *Service) disconnect(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		s.d.Errors.NotFound(w, r)
		return
	}
	switch err := s.d.Keys.Store().Revoke(r.Context(), auth.FromContext(r.Context()).UserID, id, accounts.Actor(r)); {
	case errors.Is(err, keys.ErrNotFound):
		s.d.Errors.NotFound(w, r)
	case err != nil:
		s.serverError(w, r, err)
	default:
		http.Redirect(w, r, "/settings/apps?done=disconnected", http.StatusSeeOther)
	}
}
