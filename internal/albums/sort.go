package albums

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/web"
)

// SortCustom is the owner's own order (album_items.position), the default.
const SortCustom = "custom"

// descSuffix after a sort key reverses it ("name-desc").
const descSuffix = "-desc"

// sortKeys are the orders an album page can show its members in, with the
// labels its select shows. Each may carry descSuffix. The CHECK in
// 0702_album_sort.sql lists the same values.
var sortKeys = []struct{ Key, Label string }{
	{SortCustom, "custom order"},
	{"added", "date added"},
	{"created", "date created"},
	{"name", "name"},
	{"kind", "kind"},
	{"size", "size"},
}

var errSort = web.Errorf(http.StatusBadRequest, "Sort must be custom, added, created, name, kind or size, or one of them with -desc.")

func splitSort(s string) (key string, desc bool) { return strings.CutSuffix(s, descSuffix) }

func validSort(s string) bool {
	key, _ := splitSort(s)
	for _, k := range sortKeys {
		if k.Key == key {
			return true
		}
	}
	return false
}

// DefaultSort is the order visitors get first: the owner's choice
// (album_prefs), else the custom order.
func DefaultSort(ctx context.Context, q items.Querier, albumID int64) (string, error) {
	var v string
	err := q.QueryRowContext(ctx, `SELECT sort FROM album_prefs WHERE album_id = ?`, albumID).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !validSort(v)) {
		return SortCustom, nil
	}
	return v, err
}

// sortFor is the order a page request asks for (?sort=name-desc), else def.
func sortFor(r *http.Request, def string) string {
	if v := r.URL.Query().Get("sort"); validSort(v) {
		return v
	}
	return def
}

// sorted returns members (in custom order) in the order sort asks for,
// leaving members itself alone. Members that tie on name, kind or size keep
// their custom order either way.
func sorted(ctx context.Context, q items.Querier, albumID int64, members []*items.Item, sort string) ([]*items.Item, error) {
	out := slices.Clone(members)
	key, desc := splitSort(sort)
	var by func(a, b *items.Item) int
	switch key {
	case "added":
		// Ties (added in one go) are in custom order, and reverse with it.
		at, err := addedAt(ctx, q, albumID)
		if err != nil {
			return nil, err
		}
		slices.SortStableFunc(out, func(a, b *items.Item) int { return cmp.Compare(at[a.ID], at[b.ID]) })
	case "created":
		slices.SortStableFunc(out, func(a, b *items.Item) int {
			return cmp.Or(a.CreatedAt.Compare(b.CreatedAt), cmp.Compare(a.ID, b.ID))
		})
	case "name":
		by = func(a, b *items.Item) int { return cmp.Compare(strings.ToLower(a.Name()), strings.ToLower(b.Name())) }
	case "kind":
		by = func(a, b *items.Item) int { return cmp.Compare(items.TypeOf(a), items.TypeOf(b)) }
	case "size":
		by = func(a, b *items.Item) int { return cmp.Compare(shownSize(a), shownSize(b)) }
	}
	switch {
	case by != nil && desc:
		slices.SortStableFunc(out, func(a, b *items.Item) int { return by(b, a) })
	case by != nil:
		slices.SortStableFunc(out, by)
	case desc:
		slices.Reverse(out)
	}
	return out, nil
}

// addedAt maps an album's member ids to when they joined it.
func addedAt(ctx context.Context, q items.Querier, albumID int64) (map[int64]int64, error) {
	rows, err := q.QueryContext(ctx, `SELECT item_id, added_at FROM album_items WHERE album_id = ?`, albumID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := map[int64]int64{}
	for rows.Next() {
		var id, at int64
		if err := rows.Scan(&id, &at); err != nil {
			return nil, err
		}
		out[id] = at
	}
	return out, rows.Err()
}

// apiSort handles PUT /api/v1/albums/{id}/sort {"sort": "name-desc"}: the
// order visitors get by default. The custom order itself does not change.
// It answers {"sort": …}.
func (s *Service) apiSort(w http.ResponseWriter, r *http.Request) error {
	al, err := s.editable(r)
	if err != nil {
		return err
	}
	var req struct {
		Sort string `json:"sort"`
	}
	if err := web.DecodeJSON(w, r, 1<<10, &req); err != nil {
		return err
	}
	if !validSort(req.Sort) {
		return errSort
	}
	err = s.d.DB.Tx(r.Context(), func(tx *sql.Tx) error {
		_, err := tx.ExecContext(r.Context(), `INSERT INTO album_prefs (album_id, view, sort) VALUES (?, ?, ?)
			ON CONFLICT (album_id) DO UPDATE SET sort = excluded.sort`, al.ID, ViewGrid, req.Sort)
		return err
	})
	if err != nil {
		return err
	}
	web.JSON(w, http.StatusOK, map[string]string{"sort": req.Sort})
	return nil
}
