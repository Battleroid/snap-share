package mediajobs_test

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/media"
	"github.com/Battleroid/snap-share/internal/mediajobs"
)

const mp4Head = "\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2"

// embedJobs counts item id's media.embed jobs in the given states.
func (e *env) embedJobs(id int64, states ...string) int {
	e.t.Helper()
	n := 0
	rows, err := e.s.App.DB.R.Query(`SELECT state FROM jobs WHERE kind = ? AND json_extract(payload, '$.id') = ?`, mediajobs.EmbedJobKind, id)
	if err != nil {
		e.t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			e.t.Fatal(err)
		}
		if len(states) == 0 || slices.Contains(states, s) {
			n++
		}
	}
	if err := rows.Err(); err != nil {
		e.t.Fatal(err)
	}
	return n
}

// tailIndexClip is clip with its index at the end, as recorders write it.
func tailIndexClip(t *testing.T) []byte {
	t.Helper()
	dir := t.TempDir()
	in, out := filepath.Join(dir, "in.mp4"), filepath.Join(dir, "out.mp4")
	if err := os.WriteFile(in, clip(t), 0o600); err != nil {
		t.Fatal(err)
	}
	if b, err := exec.Command("ffmpeg", "-nostdin", "-loglevel", "error", "-i", in, "-c", "copy", out).CombinedOutput(); err != nil { //nolint:gosec // test fixture
		t.Fatalf("ffmpeg: %v: %s", err, b)
	}
	b, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestEmbedJob(t *testing.T) { forBackends(t, testEmbedJob) }

func testEmbedJob(t *testing.T, b backend) {
	e := newEnv(t, b.with(t))
	fine, tail := e.put("fine.mp4", clip(t)), e.put("tail.mp4", tailIndexClip(t))
	if fine["link_preview"] != "pending" || tail["link_preview"] != "pending" {
		t.Errorf("link_preview %v, %v on upload, want pending", fine["link_preview"], tail["link_preview"])
	}
	used := e.usedBytes()
	e.runJobs()
	decided := func(it *items.Item) bool { return it.EmbedState != items.EmbedUnknown }
	if it := e.waitFor(id(fine), decided); it.EmbedState != items.EmbedOriginal || it.EmbedKey != "" {
		t.Errorf("index first: %s %s", it.EmbedState, it.EmbedKey)
	}
	it := e.waitFor(id(tail), decided)
	if it.EmbedState != items.EmbedCopied || it.EmbedMIME != "video/mp4" || it.EmbedWidth != 320 || it.EmbedHeight != 240 {
		t.Fatalf("index last: %+v", it)
	}
	status, ctype, body := e.get("/"+it.Slug+"/embed", false)
	if status != 200 || ctype != "video/mp4" || int64(len(body)) != it.EmbedSize || !media.FastStart(strings.NewReader(string(body)), int64(len(body))) {
		t.Errorf("/embed: %d %s, %d bytes", status, ctype, len(body))
	}
	if n := e.usedBytes(); n != used {
		t.Errorf("used bytes went from %d to %d", used, n)
	}
}

// The plan decides the calls; a failed remux falls back to encoding.
func TestEmbedJobSteps(t *testing.T) {
	boom := errors.New("ffmpeg: exit status 1: boom")
	small := []byte(mp4Head + strings.Repeat("\x00", 200))
	for _, tc := range []struct {
		name         string
		remux, embed error
		calls        []string
		state        items.EmbedState
		fails        bool
	}{
		// The fake probe reports no codec, so every video is encoded.
		{"encode", nil, nil, []string{"probe video/mp4", "embed video/mp4"}, items.EmbedCopied, false},
		{"unsupported", nil, media.ErrUnsupported, []string{"probe video/mp4", "embed video/mp4"}, items.EmbedNone, false},
		{"too large", nil, media.ErrTooLarge, []string{"probe video/mp4", "embed video/mp4"}, items.EmbedNone, false},
		{"broken", nil, boom, []string{"probe video/mp4", "embed video/mp4"}, items.EmbedUnknown, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeRunner{t: t, thumb: pngBytes(t, 40, 30), remuxErr: tc.remux, embedErr: tc.embed}
			e := newEnv(t, withMedia(func(d *mediajobs.Deps) { d.Runner = fake }))
			v := id(e.put("clip.mp4", small))
			before := len(fake.Calls())
			if err := e.s.App.Media.ProcessEmbed(e.ctx, v); (err != nil) != tc.fails {
				t.Fatalf("ProcessEmbed: %v", err)
			}
			if got := fake.Calls()[before:]; !slices.Equal(got, tc.calls) {
				t.Errorf("calls %q, want %q", got, tc.calls)
			}
			if it := e.item(v); it.EmbedState != tc.state {
				t.Errorf("state %q, want %q", it.EmbedState, tc.state)
			}
		})
	}
	t.Run("remux falls back", func(t *testing.T) {
		fake := &fakeRunner{t: t, thumb: pngBytes(t, 40, 30), remuxErr: media.ErrTooLarge, info: &media.Info{
			Width: 320, Height: 240, Duration: 3 * time.Second, HasVideo: true, VideoCodec: "h264", PixFmt: "yuv420p",
		}}
		e := newEnv(t, withMedia(func(d *mediajobs.Deps) { d.Runner = fake }))
		v := id(e.put("clip.mp4", small)) // no index at all: not index first
		before := len(fake.Calls())
		if err := e.s.App.Media.ProcessEmbed(e.ctx, v); err != nil {
			t.Fatal(err)
		}
		if got := fake.Calls()[before:]; !slices.Equal(got, []string{"probe video/mp4", "embed-remux video/mp4", "embed video/mp4"}) {
			t.Errorf("calls %q", got)
		}
	})
}

func TestQueueEmbed(t *testing.T) {
	fake := &fakeRunner{t: t, thumb: pngBytes(t, 40, 30)}
	e := newEnv(t, withMedia(func(d *mediajobs.Deps) { d.Runner = fake }))
	if n := e.embedJobs(id(e.put("pic.png", pngBytes(t, 40, 30)))); n != 0 {
		t.Errorf("a small image queued %d jobs", n)
	}
	v := id(e.put("clip.mp4", []byte(mp4Head+strings.Repeat("\x00", 200))))
	set := func(state string, updated time.Time) {
		t.Helper()
		if _, err := e.s.App.DB.W.Exec(`UPDATE jobs SET state = ?, updated_at = ? WHERE kind = ?`, state, updated.UnixMilli(), mediajobs.EmbedJobKind); err != nil {
			t.Fatal(err)
		}
	}
	queue := func(want int, why string) {
		t.Helper()
		if err := e.s.App.Media.QueueEmbed(e.ctx, v); err != nil {
			t.Fatal(err)
		}
		if n := e.embedJobs(v); n != want {
			t.Errorf("%s: %d jobs, want %d", why, n, want)
		}
	}
	queue(1, "one is waiting")
	set("running", time.Now())
	queue(1, "one is running")
	set("failed", time.Now())
	queue(1, "one just failed")
	set("failed", time.Now().Add(-2*time.Hour))
	queue(2, "one failed long ago")
}

// The last failed attempt gives up on the item, so nothing goes on waiting.
func TestEmbedJobGivesUp(t *testing.T) {
	fake := &fakeRunner{t: t, thumb: pngBytes(t, 40, 30), embedErr: errors.New("ffmpeg: exit status 1: boom")}
	e := newEnv(t, withMedia(func(d *mediajobs.Deps) { d.Runner = fake }))
	v := id(e.put("clip.mp4", []byte(mp4Head+strings.Repeat("\x00", 200))))
	if _, err := e.s.App.DB.W.Exec(`UPDATE jobs SET attempts = 1 WHERE kind = ?`, mediajobs.EmbedJobKind); err != nil {
		t.Fatal(err)
	}
	e.runJobs()
	e.waitFor(v, func(it *items.Item) bool { return it.EmbedState == items.EmbedNone })
}

// The poster is there before the teaser is: a link posted meanwhile needs it.
func TestPosterBeforeTeaser(t *testing.T) {
	run := stepRunner{fakeRunner: &fakeRunner{t: t, thumb: pngBytes(t, 40, 30)}, teaser: errors.New("ffmpeg: boom")}
	e := newEnv(t, withMedia(func(d *mediajobs.Deps) { d.Runner = run }))
	v := id(e.put("clip.mp4", []byte(mp4Head+strings.Repeat("\x00", 200))))
	if err := e.s.App.Media.Process(e.ctx, v); err == nil {
		t.Fatal("no error from the teaser")
	}
	if it := e.item(v); it.ThumbKey == "" || it.PreviewKey != "" || it.Width != 320 {
		t.Errorf("after a failed teaser: %+v", it)
	}
}
