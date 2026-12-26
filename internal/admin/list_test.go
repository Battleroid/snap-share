package admin_test

import (
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Battleroid/snap-share/internal/auth"
)

// find returns what re's group matches in the page at path, in order.
func (e *env) find(path, re string) []string {
	e.t.Helper()
	res, body := e.get(path, as("root"))
	if res.StatusCode != http.StatusOK {
		e.t.Fatalf("%s: %d", path, res.StatusCode)
	}
	var out []string
	for _, m := range regexp.MustCompile(re).FindAllStringSubmatch(body, -1) {
		out = append(out, m[1])
	}
	return out
}

func filtered(path, q, sort string) string {
	return path + "?" + url.Values{"q": {q}, "sort": {sort}}.Encode()
}

func TestContentListFilterAndSort(t *testing.T) {
	e := newEnv(t)
	e.user("bob", auth.RoleUser)
	small, big, bobs := e.paste("ann", "small"), e.paste("ann", "big"), e.paste("bob", "bobs")
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := e.s.App.DB.W.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE items SET size = 10, views = 7, visibility = 'private' WHERE id = ?`, small)
	exec(`UPDATE items SET size = 5000000, views = 1, kind = 'file', mime = 'video/mp4' WHERE id = ?`, big)
	exec(`UPDATE items SET size = 2000, views = 3, created_at = ? WHERE id = ?`, time.Date(2020, 1, 2, 0, 0, 0, 0, time.UTC).UnixMilli(), bobs)
	id := itoa
	for _, c := range []struct {
		q, sort string
		want    []string
	}{
		{"", "-created", []string{id(big), id(small), id(bobs)}},
		{"-owner:ann", "", []string{id(bobs)}},
		{"owner:ann owner:bob", "size", []string{id(small), id(bobs), id(big)}},
		{"", "-size", []string{id(big), id(bobs), id(small)}},
		{"", "-views", []string{id(small), id(bobs), id(big)}},
		{"", "-owner", []string{id(bobs), id(big), id(small)}},
		{"kind:video", "", []string{id(big)}},
		{"kind:file size>1mb", "", []string{id(big)}},
		{"visibility:private", "", []string{id(small)}},
		{"created<2021-01-01", "", []string{id(bobs)}},
		{"views>=3 -owner:bob", "", []string{id(small)}},
	} {
		if got := e.find(filtered("/admin/content", c.q, c.sort), `name="id" value="(\d+)"`); !slices.Equal(got, c.want) {
			t.Errorf("%q by %q: %v, want %v", c.q, c.sort, got, c.want)
		}
	}
	// A header asks for the other direction, and marks its own.
	if got := e.find("/admin/content?sort=-size", `aria-sort="descending"><button class="pb-th-sort" type="submit" form="list-form" name="sort" value="([^"]+)"`); !slices.Equal(got, []string{"size"}) {
		t.Errorf("size header: %v", got)
	}
	// The header's button comes after the select in the form: the last wins.
	if got := e.find("/admin/content?sort=-created&sort=size", `name="id" value="(\d+)"`); got[0] != id(small) {
		t.Errorf("two sorts: %v", got)
	}
	if _, body := e.get("/admin/content?q=kind:nope", as("root")); !strings.Contains(body, "Ignored kind:nope") {
		t.Error("nothing says the filter was ignored")
	}
}

// Sorting covers every page, and paging keeps the filter and the order.
func TestListSortsAcrossPages(t *testing.T) {
	e := newEnv(t)
	for i := range 60 {
		if _, err := e.s.App.DB.W.Exec(`INSERT INTO items (owner_id, kind, slug, title, size, created_at, updated_at) VALUES (?, 'paste', ?, 'bulk', ?, 1, 1)`,
			e.ann.ID, "bulk-"+itoa(int64(i)), (i*37)%60); err != nil {
			t.Fatal(err)
		}
	}
	const row = `<td class="pb-num app-nowrap app-list-wide">(\d+) B</td>`
	first := e.find("/admin/content?q=bulk&sort=-size", row)
	next := e.find("/admin/content?q=bulk&sort=-size", `href="(/admin/content\?[^"]*page=2)"`)
	if len(first) != 50 || first[0] != "59" || first[49] != "10" || len(next) == 0 {
		t.Fatalf("first page: %v %v", first, next)
	}
	second := e.find(strings.ReplaceAll(next[0], "&amp;", "&"), row)
	if len(second) != 10 || second[0] != "9" || second[9] != "0" {
		t.Errorf("second page: %v", second)
	}
	// Past the end (the last page was just deleted) leads to the last page.
	res, _ := e.get("/admin/content?q=bulk&page=9&done=items_deleted", as("root"))
	if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != "/admin/content?q=bulk&page=2&done=items_deleted" {
		t.Errorf("past the end: %d %q", res.StatusCode, res.Header.Get("Location"))
	}
}

func TestUsersListFilterAndSort(t *testing.T) {
	e := newEnv(t)
	bob := e.user("bob", auth.RoleUser)
	e.paste("ann", "one")
	if _, err := e.s.App.DB.W.Exec(`UPDATE users SET status = 'disabled', used_bytes = 5000000, last_login_at = 1000 WHERE id = ?`, bob.ID); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		q, sort string
		want    []string
	}{
		{"", "", []string{"ann", "bob", "root"}},
		{"role:admin", "", []string{"root"}},
		{"-status:disabled", "-user", []string{"root", "ann"}},
		{"signin:never", "", []string{"ann", "root"}},
		{"signin<2000-01-01", "", []string{"bob"}},
		{"storage>1mb", "", []string{"bob"}},
		{"example.com -role:admin", "", []string{"ann", "bob"}},
	} {
		if got := e.find(filtered("/admin/users", c.q, c.sort), `data-user="([^"]+)"`); !slices.Equal(got, c.want) {
			t.Errorf("%q by %q: %v, want %v", c.q, c.sort, got, c.want)
		}
	}
	for sort, want := range map[string]string{"-storage": "bob", "-items": "ann", "-signin": "bob", "signin": "bob"} {
		if got := e.find(filtered("/admin/users", "", sort), `data-user="([^"]+)"`); got[0] != want {
			t.Errorf("%s: %v", sort, got)
		}
	}
	res, out := e.json("GET", "/api/v1/admin/users?q=-role:admin&sort=-storage", nil, bearer("root-key"))
	if list, _ := out["users"].([]any); res.StatusCode != http.StatusOK || len(list) != 2 || list[0].(map[string]any)["username"] != "bob" {
		t.Errorf("API: %d %v", res.StatusCode, out)
	}
	for _, q := range []string{"q=role:nope", "sort=password_hash"} {
		if res, _ := e.json("GET", "/api/v1/admin/users?"+q, nil, bearer("root-key")); res.StatusCode != http.StatusBadRequest {
			t.Errorf("API %s: %d", q, res.StatusCode)
		}
	}
}

// Leaving someone out keeps what nobody owns: anonymous secrets, invites
// from the CLI and audit entries without an actor.
func TestExcludingKeepsUnowned(t *testing.T) {
	e := newEnv(t)
	_, anns := e.secret("ann", "text")
	_, anon := e.secret("ann", "text")
	if _, err := e.s.App.DB.W.Exec(`UPDATE secrets SET owner_id = NULL WHERE id = ?`, anon); err != nil {
		t.Fatal(err)
	}
	const secretRow = `<span class="pb-truncate" title="([^"]+)">`
	if got := e.find("/admin/secrets?q=-owner:ann", secretRow); !slices.Equal(got, []string{anon}) {
		t.Errorf("secrets without ann's: %v", got)
	}
	if got := e.find("/admin/secrets?q=owner:anonymous", secretRow); !slices.Equal(got, []string{anon}) {
		t.Errorf("anonymous secrets: %v", got)
	}
	if got := e.find("/admin/secrets?q=-owner:anonymous", secretRow); !slices.Equal(got, []string{anns}) {
		t.Errorf("owned secrets: %v", got)
	}

	for i, by := range []any{nil, e.root.ID} {
		if _, err := e.s.App.DB.W.Exec(`INSERT INTO invites (hash, created_by, label, created_at, expires_at) VALUES (?, ?, ?, 1, ?)`,
			[]byte{byte(i)}, by, []string{"from-cli", "from-root"}[i], time.Now().Add(time.Hour).UnixMilli()); err != nil {
			t.Fatal(err)
		}
	}
	const inviteRow = `title="(from-[a-z]+)"`
	if got := e.find("/admin/invites?q=-creator:root", inviteRow); !slices.Equal(got, []string{"from-cli"}) {
		t.Errorf("invites without root's: %v", got)
	}
	if got := e.find("/admin/invites?q=creator:cli", inviteRow); !slices.Equal(got, []string{"from-cli"}) {
		t.Errorf("invites from the CLI: %v", got)
	}
	if got := e.find("/admin/invites?q=state:expired", inviteRow); got != nil {
		t.Errorf("expired invites: %v", got)
	}

	if _, err := e.s.App.DB.W.Exec(`INSERT INTO audit_log (at, action, details, actor_user_id) VALUES (1, 'x.cli', '{"via":"cli"}', NULL), (2, 'x.none', '{}', NULL), (3, 'x.root', '{}', ?)`, e.root.ID); err != nil {
		t.Fatal(err)
	}
	for q, want := range map[string]string{"action:x.* -actor:root": "x.none x.cli", "action:x.* actor:cli": "x.cli", "action:x.* actor:none": "x.none", "action:x.* -actor:cli": "x.root x.none"} {
		_, body := e.get("/admin/audit?q="+url.QueryEscape(q), as("root"))
		var got []string
		for _, r := range auditBlock(t, body).Rows {
			got = append(got, r.Action)
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%s: %v, want %s", q, got, want)
		}
	}
}

func TestInvitesArePaged(t *testing.T) {
	e := newEnv(t)
	for i := range 120 {
		if _, err := e.s.App.DB.W.Exec(`INSERT INTO invites (hash, label, created_at, expires_at) VALUES (?, 'inv', ?, ?)`,
			[]byte{byte(i), 1}, i, time.Now().Add(time.Hour).UnixMilli()); err != nil {
			t.Fatal(err)
		}
	}
	if _, body := e.get("/admin/invites", as("root")); !strings.Contains(body, "1–50 of 120") {
		t.Error("first page")
	}
	if _, body := e.get("/admin/invites?page=3", as("root")); !strings.Contains(body, "101–120 of 120") {
		t.Error("last page")
	}
}

func TestBulkDelete(t *testing.T) {
	e := newEnv(t)
	a, b, keep := e.paste("ann", "a"), e.paste("ann", "b"), e.paste("ann", "keep")
	left := func() int { return e.count(`SELECT count(*) FROM items`) }
	const path = "/admin/content/delete"
	for name, form := range map[string]url.Values{
		"unconfirmed": {"id": {itoa(a)}},
		"nothing":     {"confirm": {"1"}},
		"bad id":      {"confirm": {"1"}, "id": {itoa(a), "x"}},
		"too many":    {"confirm": {"1"}, "id": slices.Repeat([]string{itoa(a)}, 51)},
	} {
		if res, _ := e.post(path, form, as("root")); res.StatusCode != http.StatusUnprocessableEntity || left() != 3 {
			t.Errorf("%s: %d, %d items left", name, res.StatusCode, left())
		}
	}
	form := url.Values{"confirm": {"1"}, "id": {itoa(a), "9999", itoa(b)}, "back": {"/admin/content?q=owner%3Aann"}}
	if res, _ := e.post(path, form, as("ann")); res.StatusCode == http.StatusSeeOther || left() != 3 {
		t.Errorf("not an admin: %d", res.StatusCode)
	}
	res, _ := e.post(path, form, as("root"))
	if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != "/admin/content?done=items_deleted&q=owner%3Aann" {
		t.Fatalf("delete: %d %q", res.StatusCode, res.Header.Get("Location"))
	}
	if left() != 1 || e.count(`SELECT count(*) FROM items WHERE id = ?`, keep) != 1 || e.audits("moderation.delete") != 2 {
		t.Errorf("%d items left, %d audited", left(), e.audits("moderation.delete"))
	}
}
