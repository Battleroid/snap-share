package listquery

import (
	"database/sql"
	"slices"
	"strings"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

var testList = &Schema{
	Keys: []Key{
		{Name: "owner", Expr: "owner", Cond: map[string]string{"none": "owner IS NULL"}},
		{Name: "kind", Type: Enum, Values: []string{"image", "video", "media"}, Expr: "kind", Cond: map[string]string{"media": "kind IN ('image', 'video')"}},
		{Name: "size", Type: Size, Expr: "size"},
		{Name: "at", Type: Date, Values: []string{"never", "past"}, Expr: "at", Cond: map[string]string{"never": "at IS NULL", "past": "at <= ?"}},
		{Name: "n", Type: Number, Expr: "n"},
	},
	Text:    []string{"name", "owner"},
	Sorts:   []Sort{{Key: "name", Expr: "name"}, {Key: "size", Expr: "size", DescFirst: true}, {Key: "at", Expr: "at", Nullable: true}},
	Default: "name",
	Tie:     "id",
}

func day(s string) int64 {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		panic(err)
	}
	return t.UnixMilli()
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = db.Close() })
	if _, err := db.Exec(`CREATE TABLE l (id INTEGER PRIMARY KEY, name TEXT, owner TEXT, kind TEXT, size INTEGER, at INTEGER, n INTEGER)`); err != nil {
		t.Fatal(err)
	}
	for _, r := range [][]any{
		{"a", "casey", "image", 100_000_000, day("2026-12-01"), 1},
		{"b", "ann", "video", 200_000_000, day("2026-12-02") + 5000, 2},
		{"c", nil, "other", 0, nil, 3},
		{"d 50%", "bob_x", "video", 1500, day("2026-12-03"), 4},
	} {
		if _, err := db.Exec(`INSERT INTO l (name, owner, kind, size, at, n) VALUES (?, ?, ?, ?, ?, ?)`, r...); err != nil {
			t.Fatal(err)
		}
	}
	return db
}

func names(t *testing.T, db *sql.DB, q Query, o Order) string {
	t.Helper()
	where, args := q.Where(time.UnixMilli(day("2026-12-02")))
	rows, err := db.Query(`SELECT substr(name, 1, 1) FROM l WHERE `+where+o.OrderBy(testList), args...)
	if err != nil {
		t.Fatalf("%s: %v", where, err)
	}
	defer func() { _ = rows.Close() }()
	var out strings.Builder
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		out.WriteString(s)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out.String()
}

func TestFilter(t *testing.T) {
	db := testDB(t)
	for _, c := range []struct{ in, want string }{
		{"", "abcd"},
		{"owner:casey", "a"},
		{"owner:CASEY", "a"},
		{"-owner:casey", "bcd"}, // the row without an owner stays
		{"-owner:casey -owner:ann", "cd"},
		{"owner:casey owner:ann", "ab"},
		{"owner:none", "c"},
		{"-owner:none", "abd"},
		{"owner:bob*", "d"},
		{"owner:bobxx", ""}, // _ is not a wildcard
		{`owner:"casey"`, "a"},
		{"kind:media", "abd"},
		{"kind:vid*", "bd"},
		{"kind:video kind:image -owner:ann", "ad"},
		{"size>100mb", "b"},
		{"size>=100MB", "ab"},
		{"size<1KiB", "c"},
		{"-size>100mb", "acd"},
		{"size:1.5kb", "d"},
		{"n>1 n<4", "bc"},
		{"at:2026-12-02", "b"},
		{"at>2026-12-01", "bd"},
		{"at>=2026-12-01 at<=2026-12-02", "ab"},
		{"at<2026-12-02", "a"},
		{"at:never", "c"},
		{"at:past", "a"},
		{"-at:past", "bcd"},
		{"50%", "d"},
		{"%", "d"},
		{`"d 50"`, "d"},
		{"cas", "a"},
		{"https://x/y", ""}, // not a key: plain text
	} {
		q := testList.Parse(c.in)
		if len(q.Problems) > 0 {
			t.Errorf("%q: %v", c.in, q.Problems)
		}
		if got := names(t, db, q, Order{}); got != c.want {
			t.Errorf("%q: got %q, want %q", c.in, got, c.want)
		}
	}
}

// What can't be used is left out and named; the rest still filters.
func TestProblems(t *testing.T) {
	db := testDB(t)
	for _, in := range []string{"kind:nope", "size>big", "size>1kg", "n>x", "at>soon", "at:2026-13-40", "owner>casey", "size>-1"} {
		q := testList.Parse(in + " owner:casey")
		if len(q.Problems) != 1 || !strings.Contains(q.Problems[0], in) {
			t.Errorf("%q: problems %v", in, q.Problems)
		}
		if got := names(t, db, q, Order{}); got != "a" {
			t.Errorf("%q: got %q", in, got)
		}
	}
	if q := testList.Parse(strings.Repeat("a ", 200)); len(q.Problems) != 1 || len(q.terms) != maxTerms {
		t.Errorf("too many: %d terms, %v", len(q.terms), q.Problems)
	}
	if q := testList.Parse(strings.Repeat("é", 2000)); len(q.Problems) != 1 {
		t.Errorf("too long: %v", q.Problems)
	}
}

// Typed text is only ever an argument.
func TestInjection(t *testing.T) {
	db := testDB(t)
	const evil = `x')OR(1=1)--`
	for _, in := range []string{"owner:" + evil, `owner:"` + evil + ` ; DROP TABLE l"`, evil, "-kind:" + evil, "size>1;DROP", evil + ":1", "n>1)OR(1"} {
		q := testList.Parse(in)
		where, args := q.Where(time.Now())
		if strings.Contains(where, "DROP") || strings.Contains(where, "1=1") || strings.Count(where, "?") != len(args) {
			t.Errorf("%q became %s", in, where)
		}
		names(t, db, q, Order{})
	}
	for _, in := range []string{"name; DROP TABLE l", "-", "id", "name DESC"} {
		if o, ok := testList.ParseSort(in); ok || o.String() != "name" {
			t.Errorf("sort %q: %v %s", in, ok, o)
		}
	}
	if got := names(t, db, Query{}, Order{}); got != "abcd" {
		t.Errorf("table changed: %q", got)
	}
}

func TestOrder(t *testing.T) {
	db := testDB(t)
	for in, want := range map[string]string{"": "abcd", "name": "abcd", "-name": "dcba", "size": "cdab", "-size": "badc", "at": "abdc", "-at": "dbac"} {
		o, ok := testList.ParseSort(in)
		if got := names(t, db, Query{}, o); !ok || got != want {
			t.Errorf("%q: got %q, want %q", in, got, want)
		}
	}
}

func TestFormat(t *testing.T) {
	for _, v := range []string{"casey", "two words", `q"uote`, ""} {
		q := testList.Parse(Format("owner", ":", v))
		if len(q.terms) != 1 || q.terms[0].key != "owner" || len(q.Problems) > 0 {
			t.Errorf("%q: %+v", v, q)
		}
	}
	if got := Format("owner", ":", "two words"); got != `owner:"two words"` {
		t.Error(got)
	}
	if !slices.Contains(testList.Keys[1].Values, "media") {
		t.Error("schema changed by parsing")
	}
}
