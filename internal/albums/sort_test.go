package albums_test

import (
	"fmt"
	"net/http"
	"reflect"
	"regexp"
	"strings"
	"testing"

	"github.com/Battleroid/snap-share/internal/auth"
)

var memberRe = regexp.MustCompile(`data-member="(\d+)"`)

// shown is the ids of the tiles on an album page, in order.
func shown(body string) string {
	var out []string
	for _, m := range memberRe.FindAllStringSubmatch(body, -1) {
		out = append(out, m[1])
	}
	return strings.Join(out, ",")
}

func idList(ids ...int64) string {
	return strings.Trim(strings.ReplaceAll(fmt.Sprint(ids), " ", ","), "[]")
}

// sortAlbum is an album of ann's whose every order differs: custom order is
// b, d, a, c.
func sortAlbum(t *testing.T) (e *env, al map[string]any, a, b, c, d int64) {
	t.Helper()
	e = newEnv(t)
	e.user("ann", 1)
	e.user("bob", 2)
	a = id(e.put("ann", "Alpha.txt", "four"))
	b = id(e.put("ann", "beta.png", tinyPNG+"padding"))
	c = id(e.put("ann", "gamma.txt", "a longer text than the others have, to be the largest one of them all: "+strings.Repeat("x", 200)))
	_, link := e.json("POST", "/api/v1/links", map[string]any{"url": "https://example.test/", "title": "delta"}, as("ann"))
	d = id(link)
	_, al = e.json("POST", "/api/v1/albums", map[string]any{"title": "Sorted", "items": []int64{b, d, a, c}}, as("ann"))
	// Added in the order c, a, b, d; created in the order d, c, b, a.
	for i, m := range []int64{c, a, b, d} {
		if _, err := e.s.App.DB.W.Exec(`UPDATE album_items SET added_at = ? WHERE item_id = ?`, 1000+i, m); err != nil {
			t.Fatal(err)
		}
	}
	for i, m := range []int64{d, c, b, a} {
		if _, err := e.s.App.DB.W.Exec(`UPDATE items SET created_at = ? WHERE id = ?`, 1000+i, m); err != nil {
			t.Fatal(err)
		}
	}
	return e, al, a, b, c, d
}

const tinyPNG = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x02\x00\x00\x00\x01\x08\x02\x00\x00\x00{@\xe8\xdd"

func TestAlbumSortOrders(t *testing.T) {
	e, al, a, b, c, d := sortAlbum(t)
	page := "/" + str(al, "slug")
	for sort, want := range map[string]string{
		"":             idList(b, d, a, c),
		"custom":       idList(b, d, a, c),
		"custom-desc":  idList(c, a, d, b),
		"added":        idList(c, a, b, d),
		"added-desc":   idList(d, b, a, c),
		"created":      idList(d, c, b, a),
		"created-desc": idList(a, b, c, d),
		"name":         idList(a, b, d, c), // ignoring case
		"name-desc":    idList(c, d, b, a),
		"kind":         idList(b, d, a, c), // image, link, text; ties in custom order
		"kind-desc":    idList(a, c, d, b),
		"size":         idList(d, a, b, c), // a link has none
		"size-desc":    idList(c, b, a, d),
		"bogus":        idList(b, d, a, c),
		"-desc":        idList(b, d, a, c),
	} {
		if _, body := e.do("GET", page+"?sort="+sort, nil); shown(body) != want {
			t.Errorf("?sort=%s: %s, want %s", sort, shown(body), want)
		}
	}
}

// The owner's PUT …/sort sets what visitors get first; ?sort= overrides it.
// It is only for the page: the custom order, and with it the API, the cover
// and the embeds, stays as it was.
func TestAlbumSortDefault(t *testing.T) {
	e, al, a, b, c, d := sortAlbum(t)
	// Two more pictures, so the cover has an order of its own.
	p, q := id(e.put("ann", "aaa.png", tinyPNG)), id(e.put("ann", "zzz.png", tinyPNG+"12"))
	page, api := "/"+str(al, "slug"), fmt.Sprintf("/api/v1/albums/%d", id(al))
	if code, _ := e.json("POST", api+"/items", map[string]any{"add": []int64{q, p}}, as("ann")); code != 200 {
		t.Fatalf("add: %d", code)
	}
	custom, byName := idList(b, d, a, c, q, p), idList(p, a, b, d, c, q)
	coverRe := regexp.MustCompile(`(?s)app-album-cover">(.*?)</div>`)
	ogRe := regexp.MustCompile(`property="og:image" content="([^"]*)"`)
	fixed := func() []any {
		_, body := e.do("GET", page, nil)
		_, m := e.json("GET", api, nil, as("ann"))
		_, oembed := e.do("GET", "/oembed?format=json&url="+str(al, "url"), nil)
		if len(ogRe.FindAllString(body, -1)) < 2 {
			t.Fatal("the album page has no gallery embed to compare")
		}
		return []any{coverRe.FindString(body), ogRe.FindAllString(body, -1), memberNames(m), oembed}
	}
	before := fixed()

	_, body := e.do("GET", page, nil, as("ann"))
	if shown(body) != custom || !strings.Contains(body, `data-album-sort-save="`+api+`/sort"`) || !strings.Contains(body, `data-album-order="`+custom+`"`) {
		t.Error("an album does not start in custom order, or the owner's page cannot save a sort")
	}
	if _, m := e.json("GET", api, nil, as("ann")); str(m, "sort") != "custom" || str(m, "view") != "grid" {
		t.Errorf("api: sort %q view %q", str(m, "sort"), str(m, "view"))
	}

	if code, m := e.json("PUT", api+"/sort", map[string]any{"sort": "name"}, as("ann")); code != 200 || str(m, "sort") != "name" {
		t.Fatalf("set name: %d %v", code, m)
	}
	_, body = e.do("GET", page, nil)
	if shown(body) != byName || !strings.Contains(body, `data-album-sort-default="name"`) {
		t.Errorf("visitors do not start by name: %s", shown(body))
	}
	if strings.Contains(body, "data-album-sort-save") || strings.Contains(body, "data-album-order") {
		t.Error("a visitor's page has the owner's sort tools")
	}
	if _, body := e.do("GET", page+"?sort=custom", nil); shown(body) != custom {
		t.Errorf("?sort=custom over the default: %s", shown(body))
	}
	if _, body := e.do("GET", page, nil, as("ann")); !strings.Contains(body, `data-album-order="`+custom+`"`) {
		t.Error("the sort changed the custom order")
	}
	if after := fixed(); !reflect.DeepEqual(before, after) {
		t.Errorf("the sort reached the cover, embeds or API:\n%v\n%v", before, after)
	}

	// The view and the sort are set apart from each other.
	if code, _ := e.json("PUT", api+"/view", map[string]any{"view": "list"}, as("ann")); code != 200 {
		t.Fatalf("set list: %d", code)
	}
	if _, m := e.json("GET", api, nil, as("ann")); str(m, "sort") != "name" || str(m, "view") != "list" {
		t.Errorf("api: sort %q view %q", str(m, "sort"), str(m, "view"))
	}

	e.s.Auth.Add("writer-key", auth.Principal{UserID: 1, EmailVerified: true, KeyID: 901, Scopes: []auth.Scope{auth.ScopeAlbumsWrite}})
	e.s.Auth.Add("reader-key", auth.Principal{UserID: 1, EmailVerified: true, KeyID: 902, Scopes: []auth.Scope{auth.ScopeAlbumsRead}})
	for _, c := range []struct {
		who  opt
		body map[string]any
		want int
	}{
		{as("ann"), map[string]any{"sort": "views"}, 400},
		{as("ann"), map[string]any{"sort": "-desc"}, 400},
		{as("ann"), map[string]any{}, 400},
		{as("bob"), map[string]any{"sort": "size"}, 404},
		{as("writer-key"), map[string]any{"sort": "size"}, 404}, // not an album it created
		{as("reader-key"), map[string]any{"sort": "size"}, 403},
		{func(*http.Request) {}, map[string]any{"sort": "size"}, 401},
	} {
		if code, _ := e.json("PUT", api+"/sort", c.body, c.who); code != c.want {
			t.Errorf("PUT sort %v: %d want %d", c.body, code, c.want)
		}
	}
	if _, body := e.do("GET", page, nil); shown(body) != byName {
		t.Error("a refused PUT changed the sort")
	}
}

// The tiles come without ordering controls, for the owner too: album.js adds
// them from the templates while rearranging.
func TestAlbumRearrangeControls(t *testing.T) {
	e, al, _, _, _, _ := sortAlbum(t)
	page := "/" + str(al, "slug")
	templates := regexp.MustCompile(`(?s)<template .*?</template>`)
	_, body := e.do("GET", page, nil, as("ann"))
	if !strings.Contains(body, "data-rearrange-handle") || !strings.Contains(body, "data-rearrange-moves") || !strings.Contains(body, "/dashboard?add_to=") {
		t.Error("the owner's page lacks Rearrange's templates or Add items")
	}
	_, visitor := e.do("GET", page, nil)
	for who, b := range map[string]string{"owner": templates.ReplaceAllString(body, ""), "visitor": visitor} {
		for _, no := range []string{"pb-sort__handle", "album-earlier", "album-later"} {
			if strings.Contains(b, no) {
				t.Errorf("%s: %s is on the page before Rearrange", who, no)
			}
		}
	}
	if strings.Contains(visitor, "data-rearrange") || strings.Contains(visitor, "add_to=") {
		t.Error("a visitor gets the owner's tools")
	}
}

// before puts added items in front of a member, which is how files that
// finish out of turn keep the order they were picked in.
func TestAlbumAddBefore(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1)
	var f []int64
	for i := range 6 {
		f = append(f, id(e.put("ann", fmt.Sprintf("%d.txt", i), "x")))
	}
	_, al := e.json("POST", "/api/v1/albums", map[string]any{"title": "Trip", "items": []int64{f[0], f[2]}}, as("ann"))
	api := fmt.Sprintf("/api/v1/albums/%d", id(al))
	for _, c := range []struct {
		body map[string]any
		want []string
	}{
		{map[string]any{"add": []int64{f[1]}, "before": f[2]}, []string{"0.txt", "1.txt", "2.txt"}},
		{map[string]any{"add": []int64{f[4], f[3]}, "before": f[0]}, []string{"4.txt", "3.txt", "0.txt", "1.txt", "2.txt"}},
		{map[string]any{"add": []int64{f[4]}, "before": f[2]}, []string{"4.txt", "3.txt", "0.txt", "1.txt", "2.txt"}}, // already in it: stays
		{map[string]any{"add": []int64{f[5]}, "before": 99999}, []string{"4.txt", "3.txt", "0.txt", "1.txt", "2.txt", "5.txt"}},
	} {
		code, m := e.json("POST", api+"/items", c.body, as("ann"))
		if code != 200 || !reflect.DeepEqual(memberNames(m), c.want) {
			t.Errorf("%v: %d %v, want %v", c.body, code, memberNames(m), c.want)
		}
	}
}
