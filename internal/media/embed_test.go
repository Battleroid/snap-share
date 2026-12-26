package media

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestPlanEmbed(t *testing.T) {
	t.Parallel()
	mp4 := Type{"video/mp4", KindVideo, "mov"}
	webm := Type{"video/webm", KindVideo, "matroska"}
	mkv := Type{"video/x-matroska", KindVideo, "matroska"}
	avc := Info{HasVideo: true, HasAudio: true, VideoCodec: "h264", AudioCodec: "aac", PixFmt: "yuv420p"}
	with := func(f func(*Info)) Info { i := avc; f(&i); return i }
	for _, c := range []struct {
		name string
		t    Type
		info Info
		size int64
		fast bool
		want EmbedPlan
	}{
		{"small mp4", mp4, avc, 100, true, EmbedOriginal},
		{"at the limit", mp4, avc, 1000, true, EmbedOriginal},
		{"index at the end", mp4, avc, 100, false, EmbedRemux},
		{"over the limit", mp4, avc, 1001, true, EmbedEncode},
		{"silent mp4", mp4, with(func(i *Info) { i.HasAudio, i.AudioCodec = false, "" }), 100, true, EmbedOriginal},
		{"hevc", mp4, with(func(i *Info) { i.VideoCodec = "hevc" }), 100, true, EmbedEncode},
		{"10-bit", mp4, with(func(i *Info) { i.PixFmt = "yuv420p10le" }), 100, true, EmbedEncode},
		{"pcm sound", mp4, with(func(i *Info) { i.AudioCodec = "pcm_s16le" }), 100, true, EmbedEncode},
		{"quicktime", Type{"video/quicktime", KindVideo, "mov"}, avc, 100, true, EmbedOriginal},
		{"mkv with h264", mkv, avc, 100, true, EmbedRemux},
		{"webm vp9", webm, Info{VideoCodec: "vp9"}, 100, true, EmbedOriginal},
		{"webm av1", webm, Info{VideoCodec: "av1"}, 100, true, EmbedEncode},
		{"gif", Type{"image/gif", KindImage, "gif"}, Info{Animated: true}, 100, true, EmbedEncode},
	} {
		if got := PlanEmbed(c.t, c.info, c.size, 1000, c.fast); got != c.want {
			t.Errorf("%s: plan %d, want %d", c.name, got, c.want)
		}
	}
}

func TestFastStart(t *testing.T) {
	t.Parallel()
	box := func(name string, n int) []byte {
		b := binary.BigEndian.AppendUint32(nil, uint32(8+n)) //nolint:gosec // small
		return append(append(b, name...), make([]byte, n)...)
	}
	big := func(name string, n int) []byte { // 64-bit size
		b := append(binary.BigEndian.AppendUint32(nil, 1), name...)
		return append(binary.BigEndian.AppendUint64(b, uint64(16+n)), make([]byte, n)...) //nolint:gosec // small
	}
	huge := append(binary.BigEndian.AppendUint32(nil, 1), "free\xff\xff\xff\xff\xff\xff\xff\xff"...)
	ftyp, moov, mdat := box("ftyp", 16), box("moov", 40), box("mdat", 100)
	for _, c := range []struct {
		name string
		data []byte
		want bool
	}{
		{"index first", slices.Concat(ftyp, moov, mdat), true},
		{"index last", slices.Concat(ftyp, mdat, moov), false},
		{"free, then index", slices.Concat(ftyp, box("free", 8), big("wide", 8), moov, mdat), true},
		{"64-bit data first", slices.Concat(ftyp, big("mdat", 100), moov), false},
		{"no index", ftyp, false},
		{"empty", nil, false},
		{"box shorter than its header", slices.Concat(ftyp, []byte("\x00\x00\x00\x04free"), moov), false},
		{"box past the end", slices.Concat(ftyp, []byte("\x7f\x00\x00\x00free"), moov), false},
		{"64-bit overflow", slices.Concat(ftyp, huge, moov), false},
		{"endless empty boxes", append(bytes.Repeat(box("free", 0), 1000), moov...), false},
	} {
		if got := FastStart(bytes.NewReader(c.data), int64(len(c.data))); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}

func TestEmbedRate(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		dur  time.Duration
		side int
	}{{10 * time.Second, 1280}, {5 * time.Minute, 1280}, {9 * time.Minute, 854}, {15 * time.Minute, 640}, {time.Hour, 0}, {0, 0}} {
		side, rate := embedRate(Info{Duration: c.dur, HasAudio: true}, 45_000_000)
		if side != c.side {
			t.Errorf("%s: long side %d, want %d", c.dur, side, c.side)
		}
		if side > 0 && float64(rate+embedAudioRate)*c.dur.Seconds()/8 > 45_000_000 {
			t.Errorf("%s: %d bit/s does not fit", c.dur, rate)
		}
	}
	for _, c := range [][5]int{{1920, 1080, 1280, 1280, 720}, {1080, 1920, 1280, 720, 1280}, {321, 181, 1280, 322, 182}, {5000, 2, 640, 640, 2}, {0, 0, 640, 0, 0}} {
		if w, h := fitSide(c[0], c[1], c[2]); w != c[3] || h != c[4] {
			t.Errorf("fitSide(%d, %d, %d) = %d, %d, want %d, %d", c[0], c[1], c[2], w, h, c[3], c[4])
		}
	}
}

func TestEmbedCopyVideo(t *testing.T) {
	t.Parallel()
	r := newTestRunner(t, Config{})
	x264 := []string{"-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"}
	av := func(size, d string, extra ...string) []string {
		return cat(lavfi("testsrc2=s="+size+":r=60:d="+d), lavfi("sine=d="+d), "-shortest", extra)
	}
	small := gen(t, "s.mp4", av("320x240", "3", append(x264, "-c:a", "aac")...)...)
	cases := []struct {
		name  string
		path  string
		remux bool
		max   int64
		w, h  int
		audio bool
	}{
		{"remux moves the index", small, true, 5_000_000, 320, 240, true},
		{"mkv remux", gen(t, "s.mkv", "-i", small, "-c", "copy"), true, 5_000_000, 320, 240, true},
		{"encode 1080p to 720p", gen(t, "hd.mp4", av("1920x1080", "3", append(x264, "-c:a", "aac")...)...), false, 1_500_000, 1280, 720, true},
		{"encode drops to 640", gen(t, "low.mp4", av("1280x720", "6", append(x264, "-c:a", "aac")...)...), false, 300_000, 640, 360, true},
		{"odd mkv", gen(t, "odd.mkv", cat(lavfi("testsrc=s=321x181:r=60:d=2"), lavfi("sine=d=2"), "-shortest", "-c:v", "ffv1", "-c:a", "flac")...), false, 5_000_000, 322, 182, true},
		{"rotated", gen(t, "rot.mp4", "-display_rotation", "90", "-i", small, "-c", "copy"), false, 5_000_000, 240, 320, true},
		{"gif", gen(t, "a.gif", lavfi("testsrc=s=65x48:r=10:d=2")...), false, 5_000_000, 66, 48, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			ctx := testCtx(t)
			typ := sniffPath(t, c.path)
			info, err := r.Probe(ctx, c.path, typ)
			if err != nil {
				t.Fatal(err)
			}
			dst := filepath.Join(t.TempDir(), "copy.mp4")
			mime, err := r.EmbedCopy(ctx, c.path, typ, info, c.remux, c.max, dst)
			if err != nil || mime != "video/mp4" {
				t.Fatalf("EmbedCopy = %q, %v", mime, err)
			}
			fi, err := os.Stat(dst)
			if err != nil || fi.Size() > c.max {
				t.Fatalf("copy: %v, %v; limit %d", fi, err, c.max)
			}
			out := sniffPath(t, dst)
			got, err := r.Probe(ctx, dst, out)
			if err != nil {
				t.Fatal(err)
			}
			if got.Width != c.w || got.Height != c.h || got.HasAudio != c.audio {
				t.Errorf("copy is %+v, want %dx%d, audio %v", got, c.w, c.h, c.audio)
			}
			if w, h := EmbedSize(typ, info, c.remux, c.max); w != c.w || h != c.h {
				t.Errorf("EmbedSize = %dx%d, want %dx%d", w, h, c.w, c.h)
			}
			if d := got.Duration - info.Duration; d.Abs() > 300*time.Millisecond {
				t.Errorf("duration %s, source %s", got.Duration, info.Duration)
			}
			f, err := os.Open(dst)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = f.Close() }()
			// The copy itself is what a chat app can use as it is.
			if plan := PlanEmbed(out, got, fi.Size(), c.max, FastStart(f, fi.Size())); plan != EmbedOriginal {
				t.Errorf("the copy needs a copy: plan %d, %+v", plan, got)
			}
			if !c.remux {
				if fr := probeFile(t, dst).Streams[0].FrameRate; info.Animated && fr != "10/1" || !info.Animated && fr != "30/1" {
					t.Errorf("frame rate %s", fr)
				}
			}
		})
	}
	t.Run("refused", func(t *testing.T) {
		t.Parallel()
		typ := sniffPath(t, small)
		info, err := r.Probe(testCtx(t), small, typ)
		if err != nil {
			t.Fatal(err)
		}
		dst := filepath.Join(t.TempDir(), "copy.mp4")
		if _, err := r.EmbedCopy(testCtx(t), small, typ, info, true, 10_000, dst); !errors.Is(err, ErrTooLarge) {
			t.Errorf("remux over the limit: %v", err)
		}
		long := info
		long.Duration = 10 * time.Hour
		if _, err := r.EmbedCopy(testCtx(t), small, typ, long, false, 45_000_000, dst); !errors.Is(err, ErrUnsupported) {
			t.Errorf("too long: %v", err)
		}
		if _, err := os.Stat(dst); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("a refused copy was left behind: %v", err)
		}
	})
}

func TestEmbedCopyImage(t *testing.T) {
	t.Parallel()
	r := newTestRunner(t, Config{})
	img := image.NewNRGBA(image.Rect(0, 0, 2000, 1000))
	for i := range img.Pix {
		img.Pix[i] = 0xff
	}
	enc := func() []byte {
		var b bytes.Buffer
		if err := png.Encode(&b, img); err != nil {
			t.Fatal(err)
		}
		return b.Bytes()
	}
	opaque := putFile(t, "o.png", enc())
	img.Set(3, 3, color.NRGBA{})
	clear := putFile(t, "c.png", enc())
	for path, want := range map[string]string{opaque: "image/jpeg", clear: "image/png", gen(t, "a.tiff", cat(lavfi("testsrc=s=2000x1000:d=0.04:r=25"), "-pix_fmt", "rgb24")...): "image/jpeg"} {
		typ := sniffPath(t, path)
		info, err := r.Probe(testCtx(t), path, typ)
		if err != nil {
			t.Fatal(err)
		}
		dst := filepath.Join(t.TempDir(), "copy")
		mime, err := r.EmbedCopy(testCtx(t), path, typ, info, false, 5_000_000, dst)
		if err != nil || mime != want {
			t.Errorf("%s: %q, %v, want %s", filepath.Base(path), mime, err, want)
			continue
		}
		got, err := r.Probe(testCtx(t), dst, sniffPath(t, dst))
		if err != nil || got.Width != 1600 || got.Height != 800 {
			t.Errorf("%s: copy %+v, %v", filepath.Base(path), got, err)
		}
	}
}
