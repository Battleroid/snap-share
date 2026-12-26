package items_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func contentPath(it map[string]any) string { return fmt.Sprintf("/api/v1/items/%v/content", it["id"]) }

// settled checks that ann is charged for exactly what her items hold and
// that no replaced blob is left behind.
func (e *env) settled(what string, blobs int) {
	e.t.Helper()
	if used, reserved := e.usage(1); used != e.charged(1) || reserved != 0 {
		e.t.Errorf("%s: used %d, items hold %d, reserved %d", what, used, e.charged(1), reserved)
	}
	if n := e.blobs(); n != blobs {
		e.t.Errorf("%s: %d blobs, want %d", what, n, blobs)
	}
}

func TestPasteContent(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	res, it := e.doJSON("POST", "/api/v1/pastes", map[string]any{"content": "package old\n", "name": "main.go", "title": "Notes"}, as("ann"))
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("create: %d %v", res.StatusCode, it)
	}
	path, slug := contentPath(it), it["slug"].(string)
	res, got := e.doJSON("GET", path, nil, as("ann"))
	if res.StatusCode != 200 || got["content"] != "package old\n" || got["name"] != "main.go" || got["lang"] != "Go" {
		t.Fatalf("read: %d %v", res.StatusCode, got)
	}

	// What was read goes back as it was, with the text changed.
	got["content"] = "package fresh\n\nfunc main() {}\n"
	res, put := e.doJSON("PUT", path, got, as("ann"))
	if res.StatusCode != 200 || put["slug"] != slug || put["title"] != "Notes" || put["lang"] != "Go" || put["size"].(float64) != 30 || put["sha256"] == it["sha256"] {
		t.Fatalf("replace: %d %v", res.StatusCode, put)
	}
	e.settled("replace", 2)
	if _, body := e.do("GET", "/"+slug+"/raw", nil); body != "package fresh\n\nfunc main() {}\n" {
		t.Errorf("raw: %q", body)
	}
	if _, page := e.do("GET", "/"+slug, nil); !strings.Contains(page, "fresh") || strings.Contains(page, "old") {
		t.Error("the page still shows the old text")
	}
	for q, want := range map[string]float64{"fresh": 1, "package+old": 0, "main.go": 1} {
		if _, l := e.doJSON("GET", "/api/v1/items?q="+q, nil, as("ann")); l["total"].(float64) != want {
			t.Errorf("search %s: %v", q, l["total"])
		}
	}

	// Plain text keeps the name and language unless they are given.
	if res, body := e.do("PUT", path, strings.NewReader("just text"), as("ann"), header("Content-Type", "text/plain")); res.StatusCode != 200 || !strings.Contains(body, `"lang":"Go"`) {
		t.Errorf("plain: %d %s", res.StatusCode, body)
	}
	if res, body := e.do("PUT", path+"?name=notes.md", strings.NewReader("# Hi"), as("ann"), header("Content-Type", "text/plain")); res.StatusCode != 200 ||
		!strings.Contains(body, `"lang":"markdown"`) || !strings.Contains(body, `"filename":"notes.md"`) {
		t.Errorf("renamed: %d %s", res.StatusCode, body)
	}
	e.settled("text", 2)
}

func TestGistContent(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	it := e.gist("ann", gf{"title": "Repro", "files": []gf{{"name": "a.go", "content": "package a"}, {"name": "b.txt", "content": "bee"}}})
	path := contentPath(it)
	res, got := e.doJSON("GET", path, nil, as("ann"))
	if fs := files(got); res.StatusCode != 200 || len(fs) != 2 || fs[0]["content"] != "package a" || fs[1]["name"] != "b.txt" {
		t.Fatalf("read: %d %v", res.StatusCode, got)
	}
	if res, back := e.doJSON("PUT", path, got, as("ann")); res.StatusCode != 200 || len(files(back)) != 2 || files(back)[0]["lang"] != "Go" {
		t.Fatalf("send back: %d %v", res.StatusCode, back)
	}
	e.settled("same", 4)
	res, put := e.doJSON("PUT", path, gf{"files": []gf{{"name": "c.md", "content": "# See"}}}, as("ann"))
	if fs := files(put); res.StatusCode != 200 || put["slug"] != it["slug"] || put["title"] != "Repro" || len(fs) != 1 || fs[0]["name"] != "c.md" || put["size"].(float64) != 5 {
		t.Fatalf("replace: %d %v", res.StatusCode, put)
	}
	e.settled("fewer", 2)
	if res, _ := e.do("GET", "/"+it["slug"].(string)+"/raw?f=1", nil); res.StatusCode != 404 {
		t.Errorf("removed file: %d", res.StatusCode)
	}
	if _, l := e.doJSON("GET", "/api/v1/items?q=b.txt", nil, as("ann")); l["total"].(float64) != 0 {
		t.Error("search finds a removed file")
	}
	if res, _ := e.doJSON("PUT", path, gf{"files": []gf{}}, as("ann")); res.StatusCode != 400 {
		t.Errorf("no files: %d", res.StatusCode)
	}
	e.settled("refused", 2)
}

func TestContentRefusals(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	e.user("bob", 2, true)
	e.user("eve", 3, false)
	_, it := e.doJSON("POST", "/api/v1/pastes", map[string]any{"content": strings.Repeat("a", 500)}, as("ann"))
	path := contentPath(it)
	file := e.put("ann", "f.bin", "\x00\x01", "")
	before := e.blobs()
	ok := map[string]any{"content": "new"}
	if res, _ := e.doJSON("GET", path, nil, as("bob")); res.StatusCode != 404 {
		t.Errorf("read by bob: %d", res.StatusCode)
	}
	if res, _ := e.doJSON("PUT", path, ok, as("bob")); res.StatusCode != 404 {
		t.Errorf("write by bob: %d", res.StatusCode)
	}
	for _, m := range []string{"GET", "PUT"} {
		if res, _ := e.doJSON(m, contentPath(file), ok, as("ann")); res.StatusCode != 400 {
			t.Errorf("%s of a file: %d", m, res.StatusCode)
		}
	}
	e.setting("uploads.blocked_extensions", []string{"exe"})
	for what, c := range map[string]struct {
		body map[string]any
		code int
	}{
		"empty":   {map[string]any{"content": " \n"}, 400},
		"blocked": {map[string]any{"content": "x", "name": "a.exe"}, 415},
		"unknown": {map[string]any{"content": "x", "title": "t"}, 400},
	} {
		if res, m := e.doJSON("PUT", path, c.body, as("ann")); res.StatusCode != c.code {
			t.Errorf("%s: %d %v", what, res.StatusCode, m)
		}
	}
	// Over a lowered quota, text may shrink but not grow.
	e.exec(`UPDATE users SET quota_bytes = 10 WHERE id = 1`)
	if res, m := e.doJSON("PUT", path, map[string]any{"content": strings.Repeat("b", 501)}, as("ann")); res.StatusCode != 413 {
		t.Errorf("grew over quota: %d %v", res.StatusCode, m)
	}
	e.settled("refused", before)
	if res, m := e.doJSON("PUT", path, map[string]any{"content": strings.Repeat("b", 400)}, as("ann")); res.StatusCode != 200 {
		t.Errorf("shrink over quota: %d %v", res.StatusCode, m)
	}
	e.settled("shrunk", before-1) // the render does not fit and is left out
}

func TestPatchLinkTarget(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	_, it := e.doJSON("POST", "/api/v1/links", map[string]any{"url": "https://old.example/a"}, as("ann"))
	path := fmt.Sprintf("/api/v1/items/%v", it["id"])
	res, got := e.doJSON("PATCH", path, map[string]any{"target_url": "HTTPS://New.example:443/b"}, as("ann"))
	if res.StatusCode != 200 || got["target_url"] != "https://new.example/b" || got["slug"] != it["slug"] {
		t.Fatalf("patch: %d %v", res.StatusCode, got)
	}
	if res, _ := e.do("GET", "/"+it["slug"].(string), nil); res.Header.Get("Location") != "https://new.example/b" {
		t.Errorf("goes to %q", res.Header.Get("Location"))
	}
	if _, l := e.doJSON("GET", "/api/v1/items?q=new.example", nil, as("ann")); l["total"].(float64) != 1 {
		t.Error("search does not find the new target")
	}
	if res, _ := e.doJSON("PATCH", path, map[string]any{"target_url": "javascript:alert(1)"}, as("ann")); res.StatusCode != 400 {
		t.Errorf("bad scheme: %d", res.StatusCode)
	}
	p := e.put("ann", "f.txt", "x", "")
	if res, _ := e.doJSON("PATCH", fmt.Sprintf("/api/v1/items/%v", p["id"]), map[string]any{"target_url": "https://x.example"}, as("ann")); res.StatusCode != 400 {
		t.Errorf("a file's target: %d", res.StatusCode)
	}
}
