package items

// Link preview copies: which file a chat app is given for og:image and
// og:video. Apps fetch these themselves and give up on a file that is too
// large or slow to start, so such items get a smaller copy, made by the
// mediajobs package.

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"

	"github.com/Battleroid/snap-share/internal/settings"
	"github.com/Battleroid/snap-share/internal/stats"
)

// EmbedMaxBytes is the largest video a link preview points at, and the size
// limit of the copies made for previews.
var EmbedMaxBytes = settings.Define("media.embed_max_bytes", int64(45_000_000), settings.Range[int64](1_000_000, 1_000_000_000))

// Limits for using an image itself as og:image.
const (
	embedImageBytes = 5_000_000
	embedGIFBytes   = 10_000_000 // still animates in chat, which a copy does only in apps that play video
	embedImageSide  = 4096
)

// EmbedState says which file link previews use.
type EmbedState string

// Embed states.
const (
	EmbedUnknown  EmbedState = ""         // not decided yet
	EmbedOriginal EmbedState = "original" // the file itself
	EmbedCopied   EmbedState = "copy"     // the copy under EmbedKey
	EmbedNone     EmbedState = "none"     // no copy can be made
)

// EmbedCopy is what the media package records about an item's preview copy.
type EmbedCopy struct {
	State         EmbedState
	Key, MIME     string // EmbedCopied
	Size          int64  // the copy's size; for EmbedNone the limit it was tried under
	Width, Height int64
}

// SetEmbedJobs installs the function that queues the job making an item's
// preview copy (a no-op while one is queued). Call it before serving;
// without one no copies are made.
func (s *Service) SetEmbedJobs(f func(ctx context.Context, id int64) error) { s.hooks.embedJob = f }

// EmbedLimit is the size limit for videos in link previews.
func (s *Service) EmbedLimit() int64 { return EmbedMaxBytes.Get(s.d.Settings) }

// embedImageFits reports whether it is an image chat apps can fetch and
// show as it is.
func embedImageFits(it *Item) bool {
	if it.Kind != KindFile || !embedImageTypes[it.MIME] || max(it.Width, it.Height) > embedImageSide {
		return false
	}
	if it.MIME == "image/gif" {
		return it.Size <= embedGIFBytes
	}
	return it.Size <= embedImageBytes
}

// NeedsEmbedCopy reports whether the media package still has to decide on,
// or make, a preview copy of it. Only public images and videos get one.
func (s *Service) NeedsEmbedCopy(it *Item) bool {
	if it.Kind != KindFile || it.BlobKey == "" || !s.public(it) {
		return false
	}
	switch TypeOf(it) {
	case "image":
		if embedImageFits(it) || it.MIME == "image/svg+xml" {
			return false
		}
	case "video":
	default:
		return false
	}
	limit := s.EmbedLimit()
	switch it.EmbedState {
	case EmbedOriginal:
		return it.Size > limit
	case EmbedCopied:
		return it.EmbedSize > limit
	case EmbedNone:
		return it.EmbedSize < limit // it may fit now
	}
	return true
}

// wantEmbedCopy queues the job for it if it needs one, and reports whether
// a copy is on its way.
func (s *Service) wantEmbedCopy(ctx context.Context, it *Item) bool {
	if s.hooks.embedJob == nil || !s.NeedsEmbedCopy(it) {
		return false
	}
	if err := s.hooks.embedJob(context.WithoutCancel(ctx), it.ID); err != nil {
		s.log.Warn("queue preview copy", "item", it.ID, "err", err)
		return false
	}
	return true
}

// SetEmbedCopy records c for the item whose content is still blobKey, and
// deletes the copy it replaces. If the item is gone or its content changed,
// the new copy is deleted and ErrNotFound returned.
func (s *Service) SetEmbedCopy(ctx context.Context, id int64, blobKey string, c EmbedCopy) error {
	var old *Item
	err := s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		var err error
		if old, err = getItem(ctx, tx, `id = ? AND blob_key = ?`, id, blobKey); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE items SET embed_state = ?, embed_key = ?, embed_mime = ?, embed_size = ?,
			embed_width = ?, embed_height = ? WHERE id = ?`,
			string(c.State), nullStr(c.Key), nullStr(c.MIME), nullInt(c.Size), nullInt(c.Width), nullInt(c.Height), id)
		return err
	})
	if err != nil {
		if c.Key != "" {
			_ = s.d.Blobs.Delete(ctx, c.Key)
		}
		return err
	}
	if old.EmbedKey != "" && old.EmbedKey != c.Key {
		_ = s.d.Blobs.Delete(ctx, old.EmbedKey)
	}
	return nil
}

// embedVideo is the video a link preview of it plays.
type embedVideo struct {
	url, mime string
	w, h      int64
}

func (s *Service) embedVideo(it *Item) (embedVideo, bool) {
	limit := s.EmbedLimit()
	switch {
	case it.Kind != KindFile:
		return embedVideo{}, false
	case it.EmbedState == EmbedCopied && strings.HasPrefix(it.EmbedMIME, "video/") && it.EmbedSize <= limit:
		return embedVideo{s.contentURL(it, modeEmbed, false), it.EmbedMIME, it.EmbedWidth, it.EmbedHeight}, true
	case it.EmbedState != EmbedNone && embedVideoTypes[it.MIME] && it.Size <= limit:
		// Undecided counts as fine: without ffmpeg nothing ever decides.
		return embedVideo{s.contentURL(it, modeRaw, false), it.MIME, it.Width, it.Height}, true
	}
	return embedVideo{}, false
}

// How long a preview crawler's request for a new item waits for its poster
// and preview copy. Discord allows 10 s for the page and its media together.
const (
	embedWait     = 3 * time.Second
	embedWaitPoll = 150 * time.Millisecond
	embedWaiters  = 16 // requests waiting at once; more get the page as it is
)

// awaitEmbed gives a chat app that fetches a link right after the upload
// the finished card: apps cache what they saw first, so a page without its
// poster would stay without one. Anyone else gets it unchanged at once.
func (s *Service) awaitEmbed(r *http.Request, it *Item) *Item {
	if !s.public(it) || !stats.Classify(r).Preview {
		return it
	}
	ctx := r.Context()
	waiting := func(it *Item) bool {
		return s.wantEmbedCopy(ctx, it) || (TypeOf(it) == "video" && s.MediaState(ctx, it) == MediaPending)
	}
	if !waiting(it) {
		return it
	}
	select {
	case s.embedWait <- struct{}{}:
		defer func() { <-s.embedWait }()
	default:
		return it
	}
	stop := time.NewTimer(embedWait)
	defer stop.Stop()
	tick := time.NewTicker(embedWaitPoll)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return it
		case <-stop.C:
			return it
		case <-tick.C:
		}
		fresh, err := s.Get(ctx, it.ID)
		if err != nil || !s.public(fresh) {
			return it
		}
		if it = fresh; !s.NeedsEmbedCopy(it) && (it.ThumbKey != "" || !waiting(it)) {
			return it
		}
	}
}
