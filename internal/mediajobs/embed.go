package mediajobs

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/Battleroid/snap-share/internal/db"
	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/jobs"
	"github.com/Battleroid/snap-share/internal/media"
)

// EmbedJobKind is the durable job that makes one item's link preview copy.
// It is apart from media.process so that encoding a long video never holds
// up posters and thumbnails.
const EmbedJobKind = "media.embed"

const (
	// embedJobTimeout is longer than the media worker's own limit
	// (mediaworker.DefaultEmbedTimeout), so the worker gives up first.
	embedJobTimeout = 18 * time.Minute
	// embedRetryAfter is how long a failed job keeps page requests from
	// queueing another.
	embedRetryAfter = time.Hour
	embedAttempts   = 2
)

// QueueEmbed queues the preview copy of item id, unless a job for it is
// waiting, running or failed within the last hour. It is items.SetEmbedJobs'
// function.
func (s *Service) QueueEmbed(ctx context.Context, id int64) error {
	const active = `SELECT 1 FROM jobs WHERE kind = ? AND json_extract(payload, '$.id') = ?
		AND (state IN ('queued', 'running') OR (state = 'failed' AND updated_at > ?)) LIMIT 1`
	since := db.Millis(time.Now().Add(-embedRetryAfter))
	// Pages ask on every view while a copy is being made: look without the
	// write lock first.
	var one int
	err := s.d.DB.R.QueryRowContext(ctx, active, EmbedJobKind, id, since).Scan(&one)
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	return s.d.DB.Tx(ctx, func(tx *sql.Tx) error {
		err := tx.QueryRowContext(ctx, active, EmbedJobKind, id, since).Scan(&one)
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		_, err = s.d.Jobs.EnqueueTx(ctx, tx, EmbedJobKind, payload{ID: id}, jobs.MaxAttempts(embedAttempts))
		return err
	})
}

// queueEmbedFor queues the copy of a new item if it needs one.
func (s *Service) queueEmbedFor(ctx context.Context, id int64) {
	if !s.ffmpeg || s.d.Jobs == nil {
		return
	}
	it, err := s.d.Items.Get(ctx, id)
	if err != nil || !s.d.Items.NeedsEmbedCopy(it) {
		return
	}
	if err := s.QueueEmbed(ctx, id); err != nil {
		s.log.Error("media: enqueue preview copy", "item", id, "err", err)
	}
}

func (s *Service) handleEmbed(ctx context.Context, raw json.RawMessage) error {
	var p payload
	if err := json.Unmarshal(raw, &p); err != nil || p.ID <= 0 {
		return jobs.Permanent(fmt.Errorf("embed job: bad payload %q", raw))
	}
	return s.ProcessEmbed(ctx, p.ID)
}

// ProcessEmbed decides which file link previews of item id use, and makes
// the copy if the original won't do. An item that can't have one (too long,
// or a format ffmpeg can't read) is recorded as such, so it isn't tried
// again until the size limit is raised.
func (s *Service) ProcessEmbed(ctx context.Context, id int64) error {
	it, err := s.d.Items.Get(ctx, id)
	if errors.Is(err, items.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if !s.ffmpeg || !s.d.Items.NeedsEmbedCopy(it) {
		return nil
	}
	limit := s.d.Items.EmbedLimit()
	c, err := s.embedCopy(ctx, it, limit)
	switch {
	case err == nil:
	case errors.Is(err, media.ErrUnsupported), errors.Is(err, media.ErrTooLarge), errors.Is(err, media.ErrTimeout):
		s.log.Info("media: no preview copy", "item", it.ID, "mime", it.MIME, "err", err)
		c = items.EmbedCopy{State: items.EmbedNone, Size: limit}
	default:
		// ffmpeg failed on it, or something here did: the last attempt gives
		// up on the item, so that nothing goes on waiting for a copy.
		run, ok := jobs.Current(ctx)
		if !ok || run.Attempt < embedAttempts || ctx.Err() != nil || jobs.IsDeferred(err) {
			return err
		}
		s.log.Warn("media: no preview copy", "item", it.ID, "mime", it.MIME, "err", err)
		c = items.EmbedCopy{State: items.EmbedNone, Size: limit}
	}
	err = s.d.Items.SetEmbedCopy(context.WithoutCancel(ctx), it.ID, it.BlobKey, c)
	if errors.Is(err, items.ErrNotFound) {
		return nil
	}
	return err
}

func (s *Service) embedCopy(ctx context.Context, it *items.Item, limit int64) (items.EmbedCopy, error) {
	var none items.EmbedCopy
	t, err := s.sniff(ctx, it.BlobKey, it.Filename)
	if err != nil {
		return none, err
	}
	if t.Container == "" && !goImage(t) {
		return none, fmt.Errorf("%w: ffmpeg may not read %s", media.ErrUnsupported, t.MIME)
	}
	src, err := s.path(it.BlobKey)
	if err != nil {
		return none, err
	}
	info, err := s.probe(ctx, src, t)
	if err != nil {
		return none, err
	}
	plan := media.EmbedEncode
	if t.Kind == media.KindVideo {
		fast, err := s.fastStart(ctx, it.BlobKey, t)
		if err != nil {
			return none, err
		}
		plan = media.PlanEmbed(t, info, it.Size, limit, fast)
	}
	if plan == media.EmbedOriginal {
		return items.EmbedCopy{State: items.EmbedOriginal}, nil
	}

	dir, err := os.MkdirTemp(s.d.WorkDir, "embed-")
	if err != nil {
		return none, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	dst := filepath.Join(dir, "copy")
	remux := plan == media.EmbedRemux
	mime, err := s.runEmbed(ctx, src, t, info, remux, limit, dst)
	if err != nil && remux && ctx.Err() == nil && !jobs.IsDeferred(err) {
		// Streams MP4 won't take as they are, or a copy just over the limit.
		remux = false
		mime, err = s.runEmbed(ctx, src, t, info, remux, limit, dst)
	}
	if err != nil {
		return none, err
	}
	fi, err := os.Stat(dst)
	if err != nil {
		return none, err
	}
	key, err := s.storeFile(ctx, dst)
	if err != nil {
		return none, err
	}
	w, h := media.EmbedSize(t, info, remux, limit)
	return items.EmbedCopy{State: items.EmbedCopied, Key: key, MIME: mime, Size: fi.Size(), Width: int64(w), Height: int64(h)}, nil
}

func (s *Service) runEmbed(ctx context.Context, src string, t media.Type, info media.Info, remux bool, limit int64, dst string) (string, error) {
	var mime string
	err := s.timed("embed", func() error {
		var err error
		mime, err = s.run.EmbedCopy(ctx, src, t, info, remux, limit, dst)
		return err
	})
	return mime, err
}

// fastStart is media.FastStart for a blob; containers other than MP4 and
// QuickTime have no index to move.
func (s *Service) fastStart(ctx context.Context, key string, t media.Type) (bool, error) {
	if t.Container != "mov" {
		return true, nil
	}
	f, err := s.d.Blobs.Open(ctx, key)
	if err != nil {
		return false, err
	}
	defer func() { _ = f.Close() }()
	return media.FastStart(f, f.Size()), nil
}
