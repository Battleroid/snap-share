package items_test

import (
	"context"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/testutil"
)

// blob stores data and returns its key.
func (e *env) blob(data string) string {
	e.t.Helper()
	w, err := e.s.App.Files.Create(e.ctx)
	if err != nil {
		e.t.Fatal(err)
	}
	_, _ = io.WriteString(w, data)
	key, err := w.Commit()
	if err != nil {
		e.t.Fatal(err)
	}
	return key
}

// head is the <head> a preview crawler gets for an item's page.
func (e *env) head(slug string) string {
	e.t.Helper()
	_, body := e.do("GET", "/"+slug, nil, header("User-Agent", uaDiscord))
	h, _, _ := strings.Cut(body, "</head>")
	return h
}

func (e *env) setCopy(slug string, c items.EmbedCopy) {
	e.t.Helper()
	it := e.item(slug)
	if err := e.svc.SetEmbedCopy(e.ctx, it.ID, it.BlobKey, c); err != nil {
		e.t.Fatal(err)
	}
}

func ogMeta(prop, content string) string {
	return `<meta property="` + prop + `" content="` + content + `">`
}

func wantHead(t *testing.T, name, h string, want, not []string) {
	t.Helper()
	for _, w := range want {
		if !strings.Contains(h, w) {
			t.Errorf("%s: head lacks %s\n%s", name, w, h)
		}
	}
	for _, n := range not {
		if strings.Contains(h, n) {
			t.Errorf("%s: head has %s\n%s", name, n, h)
		}
	}
}

// With a separate raw domain, the card's URLs must answer there: a redirect
// to the app comes straight back, and the chat app gives up.
func TestEmbedCopyRawOrigin(t *testing.T) {
	e := newEnv(t, testutil.Env("RAW_URL", "https://raw.test"))
	e.user("ann", 1, true)
	e.svc.SetEmbedJobs(func(context.Context, int64) error { return nil })
	vid := e.put("ann", "capture.mp4", fakeMP4, "")
	slug := str(vid, "slug")
	e.thumb(num(vid, "id"))
	e.exec(`UPDATE items SET size = 324396519 WHERE slug = ?`, slug)
	e.setCopy(slug, items.EmbedCopy{State: items.EmbedCopied, Key: e.blob("copy"), MIME: "video/mp4", Size: 4, Width: 1280, Height: 720})
	wantHead(t, "copy", e.head(slug), []string{ogMeta("og:video", "https://raw.test/"+slug+"/embed")}, nil)
	res, body := e.do("GET", "/"+slug+"/embed", nil, func(r *http.Request) { r.Host = "raw.test" })
	if res.StatusCode != http.StatusOK || body != "copy" {
		t.Errorf("copy on the raw origin: %d %q to %q", res.StatusCode, body, res.Header.Get("Location"))
	}
}

func TestEmbedCopyCards(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	e.svc.SetEmbedJobs(func(context.Context, int64) error { return nil })
	vid := e.put("ann", "capture.mp4", fakeMP4, "")
	slug := str(vid, "slug")
	base := e.s.URL + "/" + slug
	e.exec(`UPDATE items SET size = 324396519 WHERE slug = ?`, slug)

	// Before the poster and the copy: the fallback card, and no video that
	// a chat app would give up on.
	_, body := e.do("GET", "/"+slug, nil)
	h, _, _ := strings.Cut(body, "</head>")
	wantHead(t, "new large video", h,
		[]string{`/static/img/video-card.`, ogMeta("og:image:width", "1280"), ogMeta("og:image:type", "image/png"), "summary_large_image", "324 MB"},
		[]string{"og:video", "twitter:player", `content="` + base + `.mp4"`})

	// With them: the poster and the copy, at the copy's size.
	e.thumb(num(vid, "id"))
	key := e.blob("\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2 the copy")
	cp := items.EmbedCopy{State: items.EmbedCopied, Key: key, MIME: "video/mp4", Size: 40_000_000, Width: 1280, Height: 720}
	e.setCopy(slug, cp)
	wantHead(t, "large video with a copy", e.head(slug), []string{
		ogMeta("og:image", base+"/thumb"), ogMeta("og:video", base+"/embed"), ogMeta("og:video:type", "video/mp4"),
		ogMeta("og:video:width", "1280"), ogMeta("og:video:height", "720"), ogMeta("og:image:alt", "capture.mp4"),
		`<meta name="twitter:player" content="` + base + `/player">`, ogMeta("og:type", "video.other"),
	}, []string{base + ".mp4", "video-card"})
	res, body := e.do("GET", "/"+slug+"/embed", nil, header("User-Agent", uaDiscord))
	if res.StatusCode != 200 || res.Header.Get("Content-Type") != "video/mp4" || !strings.HasSuffix(body, "the copy") ||
		!strings.Contains(res.Header.Get("Content-Disposition"), "capture.mp4") {
		t.Errorf("/embed: %d %v %q", res.StatusCode, res.Header, body)
	}
	if _, body := e.do("GET", "/"+slug+"/player", nil); !strings.Contains(body, `src="`+base+`/embed"`) {
		t.Errorf("player does not play the copy:\n%s", body)
	}
	// The page itself, raw and download stay the original.
	if _, body := e.do("GET", "/"+slug+"/raw", nil); body != fakeMP4 {
		t.Error("raw is not the original")
	}
	if used, _ := e.usage(1); used != int64(len(fakeMP4)) {
		t.Errorf("the copy counts against the quota: %d bytes used", used)
	}

	// The copy is as private as the item.
	for name, q := range map[string]string{
		"private": `UPDATE items SET visibility = 'private' WHERE slug = ?`,
		"expired": `UPDATE items SET visibility = 'unlisted', expires_at = 1 WHERE slug = ?`,
	} {
		e.exec(q, slug)
		if res, _ := e.do("GET", "/"+slug+"/embed", nil); res.StatusCode != 404 {
			t.Errorf("%s: /embed %d", name, res.StatusCode)
		}
	}
	e.exec(`UPDATE items SET visibility = 'unlisted', expires_at = NULL WHERE slug = ?`, slug)

	// A lower limit rules the copy out until there is a smaller one.
	if err := items.EmbedMaxBytes.Set(e.ctx, e.s.App.Settings, 10_000_000); err != nil {
		t.Fatal(err)
	}
	if h := e.head(slug); strings.Contains(h, "og:video") || !e.svc.NeedsEmbedCopy(e.item(slug)) {
		t.Errorf("a copy over the limit is still offered:\n%s", h)
	}
	// Replacing the copy deletes the old one; so does deleting the item.
	cp.Key, cp.Size = e.blob("smaller"), 9_000_000
	e.setCopy(slug, cp)
	if _, err := e.s.App.Files.Open(e.ctx, key); err == nil {
		t.Error("the replaced copy is still stored")
	}
	if res, _ := e.do("DELETE", itemPath(num(vid, "id")), nil, as("ann")); res.StatusCode/100 != 2 {
		t.Fatalf("delete: %d", res.StatusCode)
	}
	if _, err := e.s.App.Files.Open(e.ctx, cp.Key); err == nil {
		t.Error("the copy outlived its item")
	}
	// A copy finished after that is dropped.
	late := e.blob("late")
	if err := e.svc.SetEmbedCopy(e.ctx, num(vid, "id"), "x", items.EmbedCopy{State: items.EmbedCopied, Key: late}); err == nil {
		t.Error("recorded a copy for a deleted item")
	}
	if _, err := e.s.App.Files.Open(e.ctx, late); err == nil {
		t.Error("the late copy is still stored")
	}
}

// A copy of a password-protected item needs the password like the rest.
func TestEmbedCopyLocked(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	pw := e.put("ann", "locked.mp4", fakeMP4, "", header(items.PasswordHeader, "hunter22"))
	e.setCopy(str(pw, "slug"), items.EmbedCopy{State: items.EmbedCopied, Key: e.blob("the copy"), MIME: "video/mp4", Size: 8})
	res, body := e.do("GET", "/"+str(pw, "slug")+"/embed", nil)
	if res.StatusCode == 200 || strings.Contains(body, "the copy") {
		t.Errorf("/embed without the password: %d %q", res.StatusCode, body)
	}
}

func TestEmbedPictures(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	for _, c := range []struct {
		name, mime string
		size       int64
		w, h       int
		original   bool // the file itself is og:image
	}{
		{"photo.jpg", "image/jpeg", 4_000_000, 4000, 3000, true},
		{"heavy.jpg", "image/jpeg", 5_000_001, 4000, 3000, false},
		{"wide.png", "image/png", 1000, 4097, 10, false},
		{"small.gif", "image/gif", 9_000_000, 400, 300, true},
		{"large.gif", "image/gif", 10_000_001, 400, 300, false},
		{"phone.heic", "image/heic", 1000, 4000, 3000, false},
		{"scan.tiff", "image/tiff", 1000, 800, 600, false},
		{"new.avif", "image/avif", 1000, 800, 600, false},
	} {
		j := e.put("ann", c.name, string(pixelPNG), "")
		slug := str(j, "slug")
		base := e.s.URL + "/" + slug
		e.thumb(num(j, "id"))
		e.exec(`UPDATE items SET mime = ?, size = ?, width = ?, height = ? WHERE slug = ?`, c.mime, c.size, c.w, c.h, slug)
		if need := e.svc.NeedsEmbedCopy(e.item(slug)); need == c.original {
			t.Errorf("%s: NeedsEmbedCopy = %v", c.name, need)
		}
		h := e.head(slug)
		if c.original {
			wantHead(t, c.name, h, []string{ogMeta("og:image:type", c.mime)}, []string{base + "/thumb"})
			continue
		}
		// The thumbnail until there is a copy, then the copy.
		wantHead(t, c.name, h, []string{ogMeta("og:image", base+"/thumb"), ogMeta("og:image:width", strconv.Itoa(min(c.w, 640)))}, nil)
		if c.mime == "image/gif" { // a large GIF plays as a video
			e.setCopy(slug, items.EmbedCopy{State: items.EmbedCopied, Key: e.blob("x"), MIME: "video/mp4", Size: 1, Width: 400, Height: 300})
			wantHead(t, c.name, e.head(slug), []string{ogMeta("og:image", base+"/thumb"), ogMeta("og:video", base+"/embed")}, nil)
			continue
		}
		e.setCopy(slug, items.EmbedCopy{State: items.EmbedCopied, Key: e.blob("x"), MIME: "image/jpeg", Size: 1, Width: 1600, Height: 1200})
		wantHead(t, c.name, e.head(slug), []string{ogMeta("og:image", base+"/embed"), ogMeta("og:image:type", "image/jpeg"), ogMeta("og:image:width", "1600")},
			[]string{base + "/thumb", "og:video"})
	}

	// Videos no chat app plays: the poster alone, never the file.
	mkv := e.put("ann", "clip.mkv", fakeMP4, "")
	e.thumb(num(mkv, "id"))
	e.exec(`UPDATE items SET mime = 'video/x-matroska' WHERE id = ?`, num(mkv, "id"))
	wantHead(t, "mkv", e.head(str(mkv, "slug")), []string{"/thumb", "summary_large_image"}, []string{"og:video", "twitter:player"})
	// A video too long for a copy likewise, and it isn't asked for again.
	long := e.put("ann", "long.mp4", fakeMP4, "")
	e.thumb(num(long, "id"))
	e.exec(`UPDATE items SET size = 900000000 WHERE id = ?`, num(long, "id"))
	e.setCopy(str(long, "slug"), items.EmbedCopy{State: items.EmbedNone, Size: e.svc.EmbedLimit()})
	wantHead(t, "too long", e.head(str(long, "slug")), []string{"/thumb"}, []string{"og:video"})
	if e.svc.NeedsEmbedCopy(e.item(str(long, "slug"))) {
		t.Error("a video that can't have a copy still wants one")
	}
	if err := items.EmbedMaxBytes.Set(e.ctx, e.s.App.Settings, 500_000_000); err != nil {
		t.Fatal(err)
	}
	if !e.svc.NeedsEmbedCopy(e.item(str(long, "slug"))) {
		t.Error("a higher limit doesn't try again")
	}
}

// Only a preview crawler waits, only for a public item, and it gets what
// was finished meanwhile.
func TestEmbedCrawlerWaits(t *testing.T) {
	e := newEnv(t)
	e.user("ann", 1, true)
	vid := e.put("ann", "fresh.mp4", fakeMP4, "")
	priv := e.put("ann", "own.mp4", fakeMP4, "visibility=private")
	slug, id := str(vid, "slug"), num(vid, "id")
	var asked atomic.Int64
	e.svc.SetEmbedJobs(func(_ context.Context, got int64) error {
		if got != id {
			t.Errorf("asked for a copy of item %d", got)
		}
		asked.Add(1)
		return nil
	})

	start := time.Now()
	if res, _ := e.do("GET", "/"+slug, nil); res.StatusCode != 200 || time.Since(start) > 2*time.Second {
		t.Errorf("a browser waited %s", time.Since(start))
	}
	if asked.Load() == 0 {
		t.Error("viewing the page did not ask for the copy")
	}
	if _, j := e.doJSON("GET", itemPath(id), nil, as("ann")); j["link_preview"] != "pending" {
		t.Errorf("link_preview %v, want pending", j["link_preview"])
	}
	start = time.Now()
	e.do("GET", "/"+str(priv, "slug"), nil, as("ann"), header("User-Agent", uaDiscord))
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("a private item waited %s", d)
	}

	// Never finished: the page as it is, after the wait.
	start = time.Now()
	h := e.head(slug)
	if d := time.Since(start); d < 2500*time.Millisecond || d > 8*time.Second {
		t.Errorf("the crawler waited %s, want about 3 s", d)
	}
	wantHead(t, "unfinished", h, []string{"video-card"}, nil)

	done := make(chan struct{})
	go func() {
		defer close(done)
		time.Sleep(300 * time.Millisecond)
		e.thumb(id)
		e.setCopy(slug, items.EmbedCopy{State: items.EmbedOriginal})
	}()
	h = e.head(slug)
	<-done
	wantHead(t, "finished meanwhile", h, []string{e.s.URL + "/" + slug + "/thumb", ogMeta("og:video", e.s.URL+"/"+slug+".mp4")}, []string{"video-card"})
	if _, j := e.doJSON("GET", itemPath(id), nil, as("ann")); j["link_preview"] != nil {
		t.Errorf("link_preview %v after the copy", j["link_preview"])
	}
}
