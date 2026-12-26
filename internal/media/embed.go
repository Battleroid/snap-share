package media

// Copies of media made for link previews: chat apps fetch og:video and
// og:image themselves, under size and time limits, so a large file, one with
// its index at the end or one in a format they don't read shows no preview.

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"image/jpeg"
	"image/png"
	"io"
	"math"
	"os"
	"strconv"
	"time"
)

const (
	// EmbedImageWidth is the widest still image EmbedCopy writes.
	EmbedImageWidth = 1600
	// embedAudioRate and embedMaxVideoRate are bits per second.
	embedAudioRate    = 96_000
	embedMaxVideoRate = 4_000_000
	embedFPS          = 30
)

// embedSizes are the sizes a video copy may have, by the long side, and
// the lowest video bit rate each still looks acceptable at. A clip too long
// for the last one gets no copy.
var embedSizes = []struct {
	side int
	rate int64
}{{1280, 900_000}, {854, 450_000}, {640, 250_000}}

// EmbedPlan is what a chat app needs to preview a video.
type EmbedPlan int

// Plans.
const (
	EmbedOriginal EmbedPlan = iota // the file is fine as it is
	EmbedRemux                     // only its index has to move to the front
	EmbedEncode                    // it needs a smaller H.264 copy
)

// PlanEmbed decides how a video of size bytes is previewed under a limit of
// maxBytes. fast says its index comes before its data (FastStart).
func PlanEmbed(t Type, info Info, size, maxBytes int64, fast bool) EmbedPlan {
	if size > maxBytes || t.Kind != KindVideo {
		return EmbedEncode
	}
	switch t.MIME {
	case "video/webm":
		switch info.VideoCodec {
		case "vp8", "vp9":
			return EmbedOriginal
		}
		return EmbedEncode
	case "video/mp4", "video/quicktime":
		if h264(info) && fast {
			return EmbedOriginal
		}
	}
	if h264(info) {
		return EmbedRemux
	}
	return EmbedEncode
}

// h264 reports 8-bit 4:2:0 H.264 with AAC or no audio, which every chat app
// that plays video can decode.
func h264(info Info) bool {
	return info.VideoCodec == "h264" && (info.PixFmt == "yuv420p" || info.PixFmt == "yuvj420p") &&
		(!info.HasAudio || info.AudioCodec == "aac")
}

// FastStart reports whether an MP4 or QuickTime file has its index (moov)
// before its media data, so that a player can start before it has read the
// whole file. It reads box headers only.
func FastStart(r io.ReaderAt, size int64) bool {
	var hdr [16]byte
	for pos, n := int64(0), 0; pos+8 <= size && n < 64; n++ {
		if _, err := r.ReadAt(hdr[:8], pos); err != nil {
			return false
		}
		box := int64(binary.BigEndian.Uint32(hdr[:4]))
		switch string(hdr[4:8]) {
		case "moov":
			return true
		case "mdat":
			return false
		}
		if box == 1 { // a 64-bit size follows
			if _, err := r.ReadAt(hdr[8:], pos+8); err != nil {
				return false
			}
			big := binary.BigEndian.Uint64(hdr[8:])
			if big > math.MaxInt64 {
				return false
			}
			box = int64(big)
		}
		if box < 8 || box > size-pos { // 0: the box runs to the end of the file
			return false
		}
		pos += box
	}
	return false
}

// EmbedCopy writes the link preview copy of a video or image to dst
// (absolute path) and returns its MIME type. info is what Probe found.
//
//   - A video, or an animated image ffmpeg reads, becomes an MP4 of at most
//     maxBytes with its index first. With remux the streams are copied;
//     otherwise they are encoded as H.264 and AAC, at most 1280 pixels on the
//     long side and 30 fps, at the bit rate that fits.
//   - A still image becomes a JPEG, or a PNG if it is transparent, at most
//     EmbedImageWidth wide.
//
// A clip too long to look acceptable in maxBytes is ErrUnsupported.
func (r *Runner) EmbedCopy(ctx context.Context, src string, t Type, info Info, remux bool, maxBytes int64, dst string) (string, error) {
	if err := checkPath(dst); err != nil {
		return "", err
	}
	if maxBytes <= 0 {
		return "", errors.New("media: embed copy needs a size limit")
	}
	if t.Kind == KindImage && !info.Animated {
		return r.embedImage(ctx, src, t, maxBytes, dst)
	}
	if (t.Kind != KindVideo || !info.HasVideo) && t.Kind != KindImage || !demuxers[t.Container] {
		return "", fmt.Errorf("%w: no preview copy for %s", ErrUnsupported, t.MIME)
	}
	args := []string{"-map", "0:V:0", "-map", "0:a:0?", "-c", "copy"}
	if !remux {
		var err error
		if args, err = embedEncode(t, info, maxBytes); err != nil {
			return "", err
		}
	}
	args = append(args,
		"-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1",
		"-movflags", "+faststart", "-fs", strconv.FormatInt(maxBytes+1, 10), "-f", "mp4")
	err := r.run(ctx, job{
		tool: toolFFmpeg, inputs: []input{{path: src, typ: t}}, args: args, output: dst,
		long: true, maxOutput: maxBytes,
	})
	if err == nil {
		err = checkOutput("preview copy", dst, maxBytes)
	}
	if err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return "video/mp4", nil
}

// embedEncode is the encoder side of a video copy: the largest of embedSizes
// whose bit rate fits maxBytes.
func embedEncode(t Type, info Info, maxBytes int64) ([]string, error) {
	if info.Duration <= 0 {
		return nil, fmt.Errorf("%w: unknown duration", ErrUnsupported)
	}
	side, rate := embedRate(info, maxBytes)
	if side == 0 {
		return nil, fmt.Errorf("%w: %s is too long for a preview copy of %d bytes", ErrUnsupported, info.Duration.Round(time.Second), maxBytes)
	}
	rate = min(rate, embedMaxVideoRate)
	w, h := fitSide(info.Width, info.Height, side)
	if w == 0 {
		return nil, fmt.Errorf("%w: unknown frame size", ErrUnsupported)
	}
	chain := fmt.Sprintf("fps=fps='min(%d,source_fps)',scale=%d:%d:flags=bicubic,setsar=1,format=yuv420p", embedFPS, w, h)
	if t.Kind == KindImage {
		chain = "format=rgba,premultiply=inplace=1," + chain
	}
	return []string{
		"-map", "0:V:0", "-map", "0:a:0?", "-vf", chain,
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
		"-maxrate", strconv.FormatInt(rate, 10), "-bufsize", strconv.FormatInt(2*rate, 10),
		"-c:a", "aac", "-ac", "2", "-b:a", strconv.Itoa(embedAudioRate),
	}, nil
}

// embedRate is the long side and video bit rate that fit info's duration
// into maxBytes, or 0 when none of embedSizes does.
func embedRate(info Info, maxBytes int64) (side int, rate int64) {
	secs := info.Duration.Seconds()
	if secs <= 0 {
		return 0, 0
	}
	// A tenth is left for the container and for rate control overshoot.
	rate = int64(float64(maxBytes) * 8 * 0.9 / secs)
	if info.HasAudio {
		rate -= embedAudioRate
	}
	for _, s := range embedSizes {
		if rate >= s.rate {
			return s.side, rate
		}
	}
	return 0, 0
}

// EmbedSize is the frame size of the copy EmbedCopy makes with the same
// arguments.
func EmbedSize(t Type, info Info, remux bool, maxBytes int64) (w, h int) {
	switch {
	case remux:
		return info.Width, info.Height
	case t.Kind == KindImage && !info.Animated:
		return fitWidth(info.Width, info.Height, EmbedImageWidth)
	}
	side, _ := embedRate(info, maxBytes)
	return fitSide(info.Width, info.Height, side)
}

// fitSide scales w×h down so that its long side is at most side, to even
// numbers. It returns 0, 0 for an unknown size.
func fitSide(w, h, side int) (int, int) {
	if w <= 0 || h <= 0 || side <= 0 {
		return 0, 0
	}
	k := min(1, float64(side)/float64(max(w, h)))
	even := func(n int) int { return max(2, int(math.Round(float64(n)*k/2))*2) }
	return even(w), even(h)
}

func (r *Runner) embedImage(ctx context.Context, src string, t Type, maxBytes int64, dst string) (string, error) {
	img, opaque, err := r.still(ctx, src, t, EmbedImageWidth)
	if err != nil {
		return "", err
	}
	mime := "image/jpeg"
	err = writeFile(dst, func(w io.Writer) error {
		if opaque {
			return jpeg.Encode(w, img, &jpeg.Options{Quality: 85})
		}
		mime = "image/png"
		return png.Encode(w, img)
	})
	if err == nil {
		err = checkOutput("preview copy", dst, maxBytes)
	}
	if err != nil {
		_ = os.Remove(dst)
		return "", err
	}
	return mime, nil
}
