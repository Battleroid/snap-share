package items

// Read helpers for the admin pages: items across owners, per-owner counts
// and site totals.

import (
	"context"
	"database/sql"
	"strings"
	"time"

	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/listquery"
)

// ListFilter selects items across owners. Zero fields match everything.
type ListFilter struct {
	Query  listquery.Query // parsed by AdminList
	Order  listquery.Order
	Limit  int
	Offset int
}

const ownerSQL = `(SELECT username FROM users WHERE users.id = items.owner_id)`

// AdminList is what the admin content list filters and sorts by. Its kinds
// are the dashboard's types (Types), and "file" for every uploaded file.
var AdminList = &listquery.Schema{
	Keys: []listquery.Key{
		{Name: "owner", Desc: "username", Expr: ownerSQL},
		{Name: "kind", Desc: "image, video, paste, album…", Type: listquery.Enum, Expr: typeSQL,
			Values: []string{"image", "video", "audio", "text", "other", "file", "paste", "gist", "link", "album"},
			Cond:   map[string]string{"file": "kind = 'file'"}},
		{Name: "visibility", Desc: "unlisted, private, password", Type: listquery.Enum, Expr: "visibility",
			Values: []string{string(Unlisted), string(Private), "password"}, Cond: map[string]string{"password": "password_hash IS NOT NULL"}},
		{Name: "size", Desc: "like 100mb", Type: listquery.Size, Expr: "size"},
		{Name: "views", Desc: "a number", Type: listquery.Number, Expr: "views"},
		{Name: "created", Desc: "a UTC day, 2026-11-22", Type: listquery.Date, Expr: "created_at"},
	},
	Text: []string{"title", "filename", "slug", "target_url"},
	Sorts: []listquery.Sort{
		{Key: "created", Expr: "created_at", DescFirst: true, Asc: "oldest first", Desc: "newest first"},
		{Key: "name", Expr: nameSQL + " COLLATE NOCASE", Asc: "name A–Z", Desc: "name Z–A"},
		{Key: "owner", Expr: ownerSQL + " COLLATE NOCASE", Asc: "owner A–Z", Desc: "owner Z–A"},
		{Key: "kind", Expr: typeSQL, Asc: "kind A–Z", Desc: "kind Z–A"},
		{Key: "size", Expr: "size", DescFirst: true, Asc: "smallest first", Desc: "largest first"},
		{Key: "views", Expr: "views", DescFirst: true, Asc: "fewest views", Desc: "most views"},
		{Key: "expires", Expr: "expires_at", Nullable: true, Asc: "expires first", Desc: "expires last"},
	},
	Default: "-created",
	Tie:     "id DESC",
}

// OwnedItem is an item with its owner's username.
type OwnedItem struct {
	*Item
	OwnerName string
}

// withExtra scans itemCols followed by extra columns.
type withExtra struct {
	sc    scanner
	extra []any
}

func (w withExtra) Scan(dest ...any) error { return w.sc.Scan(append(dest, w.extra...)...) }

// ListAll returns items of every owner, newest first unless f orders them, and the number matching.
func (s *Service) ListAll(ctx context.Context, f ListFilter) ([]OwnedItem, int, error) {
	where, args := f.Query.Where(time.Now())
	var total int
	if err := s.d.DB.R.QueryRowContext(ctx, `SELECT count(*) FROM items WHERE `+where, args...).Scan(&total); err != nil { // #nosec G202 -- where is built from AdminList's constants
		return nil, 0, err
	}
	out, err := queryAll(ctx, s.d.DB.R, `SELECT `+itemCols+`, coalesce(`+ownerSQL+`, '')
		FROM items WHERE `+where+f.Order.OrderBy(AdminList)+` LIMIT ? OFFSET ?`, // #nosec G202 -- where and the order are built from AdminList's constants
		func(rows *sql.Rows) (OwnedItem, error) {
			var o OwnedItem
			var err error
			o.Item, err = scanItem(withExtra{rows, []any{&o.OwnerName}})
			return o, err
		}, append(args, f.Limit, f.Offset)...)
	return out, total, err
}

// CountByOwner returns the number of items each of owners has.
func (s *Service) CountByOwner(ctx context.Context, owners []int64) (map[int64]int, error) {
	out := make(map[int64]int, len(owners))
	if len(owners) == 0 {
		return out, nil
	}
	args := make([]any, len(owners))
	for i, id := range owners {
		args[i] = id
	}
	q := `SELECT owner_id, count(*) FROM items WHERE owner_id IN (?` + strings.Repeat(", ?", len(owners)-1) + `) GROUP BY owner_id` // #nosec G202 -- only placeholders are added
	rows, err := s.d.DB.R.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id int64
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

// Totals returns the number of items and the bytes charged to quotas.
func (s *Service) Totals(ctx context.Context) (count int, bytes int64, err error) {
	err = s.d.DB.R.QueryRowContext(ctx, `SELECT count(*), coalesce(sum(CASE WHEN kind IN ('file', 'paste', 'gist') THEN size END), 0) FROM items`).
		Scan(&count, &bytes)
	return count, bytes, err
}

// CreatedPerDay counts items created on each of the last days UTC days,
// oldest first, ending with today. Deleted items are not counted.
func (s *Service) CreatedPerDay(ctx context.Context, days int, now time.Time) ([]int, error) {
	const day = int64(24 * time.Hour / time.Millisecond)
	today := db.Millis(now) / day
	first := today - int64(days) + 1
	rows, err := s.d.DB.R.QueryContext(ctx, `SELECT created_at / ? AS d, count(*) FROM items WHERE created_at >= ? GROUP BY d`, day, first*day)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := make([]int, days)
	for rows.Next() {
		var d int64
		var n int
		if err := rows.Scan(&d, &n); err != nil {
			return nil, err
		}
		if i := d - first; i >= 0 && i < int64(days) {
			out[i] = n
		}
	}
	return out, rows.Err()
}
