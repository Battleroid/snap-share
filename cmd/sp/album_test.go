package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Battleroid/snap-share/internal/auth"
)

func (e *cliEnv) members(title string) string {
	e.t.Helper()
	rows, err := e.s.App.DB.R.Query(`SELECT i.filename FROM album_items a JOIN items i ON i.id = a.item_id JOIN items al ON al.id = a.album_id
		WHERE al.title = ? ORDER BY a.position`, title)
	if err != nil {
		e.t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		e.t.Fatal(err)
	}
	return strings.Join(out, " ")
}

func TestUpToAlbum(t *testing.T) {
	e := newCLIEnv(t)
	dir := t.TempDir()
	path := func(name string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(name), 0o600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	a, b, c := path("a.txt"), path("b.txt"), path("c.txt")

	// A new title makes the album, with the upload's options; only its link is printed.
	out := e.mustSP("", "up", "--album", "Release 1.2", a, b, "--private")
	url := strings.TrimSpace(out)
	if strings.Contains(url, "\n") {
		t.Fatalf("printed %q", out)
	}
	if al := e.item(url); al.kind != "album" || al.title != "Release 1.2" || al.visibility != "private" {
		t.Errorf("album %+v", al)
	}
	// The same title, in any case, or its link adds to it; one missing file does not stop the rest.
	got, errOut, err := e.sp("", "up", "--album", "release 1.2", c, filepath.Join(dir, "missing.txt"))
	if err == nil || !strings.Contains(errOut, "missing.txt") || strings.TrimSpace(got) != url {
		t.Errorf("again: %q %q %v", got, errOut, err)
	}
	if m := e.members("Release 1.2"); m != "a.txt b.txt c.txt" {
		t.Errorf("members %q", m)
	}
	if _, _, err := e.sp("", "up", "--album", e.s.URL+"/nope", a); err == nil || !strings.Contains(err.Error(), "no such album") {
		t.Errorf("unknown link: %v", err)
	}

	// Without album scopes nothing is uploaded.
	var before, after int
	count := func(n *int) {
		if err := e.s.App.DB.R.QueryRow(`SELECT count(*) FROM items`).Scan(n); err != nil {
			t.Fatal(err)
		}
	}
	count(&before)
	t.Setenv("SNAP_KEY", e.mint(auth.ScopeItemsRead, auth.ScopeItemsWrite))
	if _, _, err := e.sp("", "up", "--album", "Other", a); err == nil || !strings.Contains(err.Error(), "albums:read") {
		t.Errorf("without the scope: %v", err)
	}
	if count(&after); after != before {
		t.Errorf("%d items uploaded anyway", after-before)
	}
}

func TestAlbumCommands(t *testing.T) {
	e := newCLIEnv(t)
	url := strings.TrimSpace(e.mustSP("", "album", "create", "Field", "notes", "--expire", "7d", "--slug", "field"))
	if al := e.item(url); al.kind != "album" || al.title != "Field notes" || !al.expires.Valid || !strings.HasSuffix(url, "/field") {
		t.Errorf("created %s %+v", url, al)
	}
	paste := strings.TrimSpace(e.mustSP("hello", "paste", "--name", "x.txt"))
	if out := e.mustSP("", "album", "add", "field", paste); strings.TrimSpace(out) != url {
		t.Errorf("add printed %q", out)
	}
	if m := e.members("Field notes"); m != "x.txt" {
		t.Errorf("members %q", m)
	}
	if out := e.mustSP("", "album", "list"); !strings.Contains(out, "Field notes") || !strings.Contains(out, "field") {
		t.Errorf("list %q", out)
	}
	e.mustSP("", "album", "create", "field NOTES")
	for args, want := range map[string]string{
		"add|Field notes|" + paste: "2 albums are called",
		"add|nothing|" + paste:     "no such album",
		"add|field|nothing":        "no such item",
		"create":                   "usage",
		"bogus":                    "usage",
		"":                         "usage",
	} {
		if _, _, err := e.sp("", append([]string{"album"}, strings.Split(args, "|")...)...); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("album %s: %v, want %q", args, err, want)
		}
	}
}
