# Media processing

`internal/media` sniffs uploads, reads their size and duration, and makes thumbnails, posters, hover teasers and copies for link previews. It also strips location data from JPEGs.

## What is generated

| Output | From | Format | When |
|---|---|---|---|
| Thumbnail | images | JPEG q82, or PNG if the image has transparency; at most 640 px wide | at upload, synchronously |
| Poster | video, animated images | JPEG q82, at most 640 px wide; frame at 10% of the duration (first frame under 2 s) | media job |
| Teaser | video, animated GIF/APNG/WebP | MP4, H.264 (libx264, CRF 30, veryfast), 24 fps, yuv420p, at most 480 px wide, no audio, `+faststart` | media job |
| Link preview copy | public videos and images that chat apps can't fetch or show as they are | MP4, H.264 and AAC, or a JPEG/PNG at most 1600 px wide; see [link preview copies](#link-preview-copies) | its own job, at upload or when the page is next viewed |

Nothing is upscaled. Thumbnails apply EXIF orientation and use the first frame of animations. Posters and teasers show transparent areas as black.

Teasers: clips of 8 s or longer get five 1.5 s segments from 10, 30, 50, 70 and 90% of the duration, joined with ffmpeg's concat filter (7.5 s total). Shorter clips are used whole. Output is capped at 8 s and at the byte limit (default 1 MiB); a larger result is deleted and the job fails. The encoder also gets a bitrate cap derived from the byte limit, so few clips reach it.

Sniffing uses magic bytes first, then `http.DetectContentType`. The filename extension only breaks ties between media types (for example `.m4a` versus `.mp4` for the same brand). Text is always `text/plain`, so a playlist (HLS, ffconcat, SDP) renamed to `.mp4` is never given to ffmpeg.

## Decoders

- In process (Go): JPEG, PNG, GIF, WebP (still and animated), BMP, TIFF. Before anything is decoded, the header is checked against the pixel limit (default 100 million) and the decode's peak memory is estimated from it (see [memory budget](#memory-budget)). Images over the memory budget are decoded by ffmpeg instead (`jpeg_pipe`, `png_pipe`, `bmp_pipe`, `tiff_pipe`, `webp_pipe`, `gif`, `apng` demuxers, under `RLIMIT_AS`), or refused when ffmpeg is missing or cannot decode them (animated WebP).
- Animated WebP: every frame must lie on the canvas, and its bitstream header must match the frame size (checked before decoding the frame). One composite decodes at most 10,000 frames and 2 billion pixels.
- ffmpeg: AVIF and HEIC/HEIF (including tile grids), all video, and audio probing. AVIF and HEIC are probed with ffprobe and checked against the pixel limit before decoding.
- Animated WebP teasers: ffmpeg 8.1 cannot decode animated WebP, so frames are composited in Go and piped to ffmpeg as raw RGBA.
- Not thumbnailed: ICO, JPEG XL, SVG (SVG is treated as text), PDF, audio cover art.

## Location stripping

`StripJPEGLocation` copies the JPEG byte for byte, without re-encoding pixels, except that it:

- drops every Exif APP1 segment, and if it had an orientation, writes a new Exif segment holding only that tag
- drops XMP and extended XMP (APP1), Photoshop/IPTC (APP13) and MPF (APP2)
- drops everything after the end-of-image marker (MPF secondary images, motion-photo videos)

Other Exif fields (camera, date, colour-space hints) are lost with the Exif segment. ICC profiles, JFIF and comments are kept. On malformed input it returns an error; keep the original in that case.

## How ffmpeg is constrained

Every ffmpeg and ffprobe call goes through one function, which:

- forces the demuxer from the sniffed type (`-f mov`, `matroska`, `avi`, `mpegts`, `mpeg`, `flv`, `asf`, `ogg`, `mp3`, `flac`, `wav`, `aac`, `aiff`, `gif` or `apng`) and sets `-format_whitelist` to that one demuxer. Playlist and script demuxers (hls, concat, sdp, image2, ...) cannot be selected.
- sets `-protocol_whitelist file`. For mov it also sets `-enable_drefs 0 -use_absolute_path 0`, which turns off external track references.
- passes inputs and outputs as absolute `file:` paths
- adds `-nostdin -hide_banner -loglevel error -nostats`
- bounds decoder, filter and encoder threads (default 2)
- runs the child with an empty environment and `/` as its working directory, in its own process group. The whole group gets SIGKILL on timeout or cancellation, and ffmpeg itself gets SIGKILL if the server dies.
- applies rlimits:
  - `RLIMIT_AS` (default 1 GiB)
  - `RLIMIT_CPU` (default 120 s; 45 minutes for a link preview copy)
  - `RLIMIT_FSIZE` (64 MiB, 4× the teaser cap or, for a link preview copy, its size limit plus an eighth, whichever is largest)
  - `RLIMIT_NOFILE` 64
  - no core dumps
  - `no_new_privs`
- caps stdout (ffprobe JSON 1 MiB, still frames 32 MiB)
- runs at most `MaxParallel` children at once (default 2), plus one that makes a link preview copy, so a long encode never holds up posters. The same number separately bounds in-process image decodes, which also share the memory budget below.

The wall-clock timeout is 60 s per call by default, and 15 minutes for a link preview copy. When an allocation fails under `RLIMIT_AS`, ffmpeg 8.1 sometimes spins instead of exiting; the CPU and time limits end it.

Go cannot set rlimits between fork and exec. Instead, the runner starts its own executable with a private first argument. `media.MaybeRunLimited()` sees that argument, applies the limits and execs ffmpeg. **`snap-server`'s `main` must call `media.MaybeRunLimited()` before anything else.** Without it, the helper invocation would start a second server.

A Go process maps more address space at start (about 1.2 GiB) than `RLIMIT_AS` allows, so once that limit is set, any memory the Go runtime maps fails and crashes the helper. The helper therefore runs with `GOGC=off GOMAXPROCS=1 GODEBUG=updatemaxprocs=0,asyncpreemptoff=1`, which keeps the runtime idle, and sets `RLIMIT_AS` last, immediately followed by `execve` with no Go code in between. ffmpeg still starts with an empty environment.

`Config.Direct` skips the helper and execs ffmpeg itself, so the rlimits and `no_new_privs` above don't apply. It is for running inside a container that sets those limits already: a cgroup memory, CPU and pids limit, `ulimits` and `no-new-privileges`. The arguments, the process group and its kill, Pdeathsig, the empty environment and `/` as the working directory stay the same.

A SIGKILL that the runner didn't send, which in practice is the kernel or cgroup OOM killer, fails the call with `ErrTooLarge`, so the media job doesn't retry it. This applies in both modes. The runner's own timeout still counts as `ErrTimeout`.

## Running ffmpeg in a separate container

By default snap runs ffmpeg itself, under the helper and rlimits above. With `SNAP_MEDIA_WORKER` set, the ffmpeg steps of the `media.process` and `media.embed` jobs (probe, poster, teaser, link preview copy, and the thumbnails ffmpeg makes) go to a media worker instead, and snap never starts ffmpeg or ffprobe. The worker is the same image run as `snap-server media-worker`, ideally in a container with no network, the files directory read-only and real cgroup limits.

On the snap side:

```sh
SNAP_MEDIA_WORKER=unix:///run/snap-media/media.sock    # or http://host:port
SNAP_MEDIA_WORKER_TOKEN_FILE=/run/secrets/snap_media_worker_token   # the worker's token
```

The worker gets `SNAP_MEDIA_WORKER_LISTEN` with the same socket, the same token and the files directory ([configuration.md](configuration.md#media-worker)). A Unix socket needs a directory shared by both containers and the same user (uid 10001 in the image), since the worker makes the directory `0700` and the socket `0600`.

**With compose**, `deploy/compose.media.yml` is an override that does all of this ([deployment.md](deployment.md#media-worker)). Its `media` service runs `${SNAP_IMAGE}` with `network_mode: none`, a read-only root, a 64 MiB tmpfs `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, `pids_limit` 64, `mem_limit` and `memswap_limit` 2 GiB, 2 CPUs and ulimits `core` 0, `nofile` 256 and `fsize` 64 MiB, which ffmpeg inherits. It mounts `files/` read-only and the socket volume (a tmpfs owned by uid 10001), and gets only `SNAP_MEDIA_WORKER_LISTEN`, the token and the log level. The cgroup takes the place of the in-process `RLIMIT_AS` and `RLIMIT_CPU`: an input that makes ffmpeg exceed `mem_limit` is OOM-killed and fails as `too_large`, and the per-call timeout (60 s, or 15 minutes for a link preview copy) times `cpus` bounds CPU. The tmpfs and `fsize` also bound link preview copies: raise both before raising `media.embed_max_bytes` over 60 MB. snap starts once the worker's healthcheck (`snap-server media-worker healthcheck`) passes. `make e2e-isolated-media` runs the e2e suite against the same setup (`deploy/e2e/compose.media.yml`) and checks the worker's log for a poster it made.

What changes in worker mode:

- **Uploads.** Images Go decodes still get their thumbnail before the upload response, from a Go-only runner. An image over the [memory budget](#memory-budget) is no longer sent to ffmpeg there: it is queued, and its thumbnail arrives asynchronously when the job has run (the owner sees "processing" until then).
- **Health.** snap checks `GET /v1/health` at startup and every 30 s (the `media.worker.health` task). A worker that can't be reached, is still starting, refuses the token or speaks another protocol counts as down: the check logs an error and `snap_media_worker_up` is 0 ([observability.md](observability.md#alerts)). snap starts unhealthy until a check passes.
- **Upgrades.** Run the worker from the same image as snap. A worker with another protocol counts as down until it is upgraded too.
- **Worker down.** While the worker is down, `media.process` and `media.embed` jobs wait a minute at a time without spending attempts, and items keep showing "processing". A job checks a down worker again itself if the last check is 5 s old, so work resumes soon after the worker comes back. A request that fails once the worker was reached (an input that crashed it, say) counts as an attempt as usual.
- **ffmpeg available** means a worker is configured, whether or not it is up, so videos are queued either way.
- Each request carries `X-Request-Id: job-<job id>-<attempt>`, which the worker logs.

## Media worker

`snap-server media-worker` runs the ffmpeg steps in a process of its own, meant for a locked-down container: no network, the files directory mounted read-only, no database and no secret key. It runs a `media.Runner` with `Direct`, so the container's cgroup and ulimits bound ffmpeg. snap calls it from the `media.process` and `media.embed` jobs when `SNAP_MEDIA_WORKER` is set (above).

Configuration is in [configuration.md](configuration.md#media-worker). `snap-server media-worker healthcheck` exits 0 when the worker answers `/v1/health` with the same protocol, for the container's healthcheck.

**Protocol.** HTTP over the Unix socket (or `host:port`). Every request, health included, needs `Authorization: Bearer <SNAP_MEDIA_WORKER_TOKEN>`, compared in constant time; a missing or wrong token is `401`.

| Request | Body | Answer |
|---|---|---|
| `POST /v1/probe` | `{"key", "type"}` | JSON: `width`, `height`, `duration_ns`, `has_video`, `has_audio`, `animated`, `orientation`, `video_codec`, `audio_codec`, `pix_fmt` |
| `POST /v1/thumbnail` | `{"key", "type"}` | the image; `Content-Type` `image/jpeg` or `image/png`, size in `X-Media-Width` and `X-Media-Height` |
| `POST /v1/poster` | `{"key", "type"}` | `image/jpeg` |
| `POST /v1/teaser` | `{"key", "type", "info"}` (`info` is the probe's answer) | `video/mp4`, at most the teaser byte limit |
| `POST /v1/embed` | `{"key", "type", "info", "max_bytes", "remux"}` (`remux` true copies the streams instead of encoding) | the link preview copy: `video/mp4`, `image/jpeg` or `image/png`, at most `max_bytes` (up to 1 GiB) |
| `GET /v1/health` | — | `{"protocol": 2, "version", "ffmpeg"}` |

`key` is the blob key (32 lowercase hex digits) and `type` is `{"mime", "kind", "container"}` as snap's sniff found it. Nothing else is accepted: an unknown field, a second object or a body over 64 KiB is `400`, so no ffmpeg argument, filter or path can be passed. The worker:

- checks the key and opens the blob through an `os.Root` of the files directory, refusing anything but a regular file with no symlink on the way (`404` otherwise)
- sniffs the file itself and refuses a type that differs from the claimed one (`422`). The claimed type's extension is used for the tie-breaks snap's sniff takes from the filename (`.m4a`, `.mp3` and so on), which never turn text into media.
- runs the operation with the sniffed type, so the forced demuxer, its whitelist and `-protocol_whitelist file` above apply unchanged
- writes the output to a temp directory of its own for the request, removed afterwards (the whole scratch directory is emptied at start), and sends it only once the operation has finished
- caps each request at 4 minutes (16 for `embed`); a closed connection cancels it and kills ffmpeg

Errors are JSON `{"code", "message"}`: `unsupported` 422, `too_large` 413 (also an OOM kill), `timeout` 504, `internal` 500, `bad_request` 400, `not_found` 404, `unauthorized` 401, and `starting` 503 until the worker has found ffmpeg.

**Client.** `mediaworker.Client` implements the `mediajobs` Runner. It maps the codes back to `media.ErrUnsupported`, `ErrTooLarge` and `ErrTimeout`, so the job classifies them as before. A worker it cannot dial, or one that answers `starting`, defers the job by a minute without spending an attempt. A connection that drops mid-request counts as a failed attempt, so an input that crashes the worker runs out of retries. Responses are capped at 32 MiB for thumbnails and posters and at the teaser byte limit for teasers and at `max_bytes` for link preview copies (`ErrTooLarge` past that). Each call sends an `X-Request-Id`.

The worker logs one JSON line per request: `request_id`, `op`, `mime`, `ms`, `result` and, on failure, the error with the tail of ffmpeg's stderr. It never logs the token or the `Authorization` header.

## Limits and tuning

`media.Config` fields, zero means default:

| Field | Default | Notes |
|---|---|---|
| `FFmpeg`, `FFprobe` | `ffmpeg`, `ffprobe` from `PATH` | |
| `Timeout` | 60 s | per ffmpeg/ffprobe call |
| `EmbedTimeout` | 15 min | per link preview copy |
| `MemLimit` | 1 GiB | ffmpeg 8.1 needs about 200 MiB just to start. 4K video fits; 8K may not. Ignored with `Direct`. |
| `CPULimit` | 120 s | summed over threads. Ignored with `Direct`. |
| `EmbedCPULimit` | 45 min | the same for a link preview copy. Ignored with `Direct`. |
| `Direct` | off | exec ffmpeg without the rlimit helper, inside a limited container; see above |
| `Threads` | 2 | |
| `MaxParallel` | 2 | |
| `MaxPixels` | 100,000,000 | checked on images, animation canvases and frames |
| `DecodeMemory` | 256 MiB | estimated peak memory of in-process decodes running at once; see below |
| `ThumbWidth`, `PosterWidth` | 640 | |
| `TeaserWidth` | 480 | |
| `TeaserMaxBytes` | 1 MiB | |

### Memory budget

A pixel count does not bound decode memory: a baseline grey JPEG needs 1 byte per pixel, a progressive CMYK JPEG about 28 (image/jpeg keeps a 64 × int32 coefficient block per 8×8 block of each component), a 16-bit RGBA PNG 8, and the thumbnail scaler adds 32 bytes per output column per source row. So before decoding, the runner estimates the peak from the header:

- JPEG: components, sampling factors, progressive or baseline, Adobe/JFIF colour model
- PNG: colour type, bit depth, `tRNS`, interlacing
- GIF: frame plus canvas (6 bytes per pixel); BMP: 1 or 4; TIFF: the image plus one decompressed strip (up to 8 bytes per pixel); WebP: 2 (lossy), 11 (lossy with alpha), 8 (lossless); animated WebP: the canvas plus the largest frame
- the scaler, the thumbnail and its rotated copy

An image whose estimate is over `DecodeMemory` is not decoded in process. A decode starts only when its estimate fits in what the running decodes leave of `DecodeMemory`, so parallel uploads wait rather than add up. ffmpeg's output frame is decoded under the same budget (12 bytes per output pixel). For orientation: a 48 MP baseline photo needs about 190 MiB, a 24 MP progressive one about 250 MiB; a 4000×4000 progressive CMYK JPEG needs 445 MiB and goes to ffmpeg.

The runtime image must use the same Alpine ffmpeg package as the dev image (8.1 with libx264, libdav1d and the native HEVC decoder). The tests depend on it.

## How uploads are processed

`internal/mediajobs` runs these steps for file items (never pastes, links or secrets). The type always comes from `media.Sniff` on the stored bytes; ffmpeg only ever reads a file whose sniffed type has a `Container`.

**At upload, before the response** (the items `OnCreate` hook):

1. JPEG location stripping, if the owner's **Strip JPEG location** default is on. The stripped copy is written to a new blob; the item's blob, size and SHA-256 are swapped in one transaction and the owner's usage moves by the size difference (the stripped file is smaller). On any error the original stays as uploaded.
2. For images Go decodes (JPEG, PNG, GIF, WebP, BMP, TIFF): dimensions, duration of animations, and the thumbnail (made by ffmpeg, still before the response, for images over the memory budget). The upload response's `thumbnail_url` (ShareX) therefore already points at `/{slug}/thumb`.
3. If ffmpeg has more to do, a `media.process` job is queued.

**The `media.process` job** (durable, 2 workers, the same bound as ffmpeg children; 5 minutes per job):

| Item | What the job stores |
|---|---|
| video | dimensions, duration, the poster as the thumbnail, the teaser |
| audio | duration |
| AVIF, HEIC | dimensions and the thumbnail |
| animated GIF, APNG, WebP | the teaser (animated WebP is decoded in Go; ffmpeg only encodes) |
| still image over the memory budget, when uploads use a separate Go-only runner | the thumbnail, which then arrives after the upload |

In the default setup the upload and the job share one runner, so an image over the memory budget already gets its ffmpeg thumbnail at upload and queues nothing. With a [media worker](#running-ffmpeg-in-a-separate-container), uploads use a Go-only runner, so such images are queued and their thumbnails arrive asynchronously.

A video's poster is saved before its teaser is made, so a link pasted right after the upload has one. Partial results are kept: a video whose teaser fails still gets its poster. Unsupported input, outputs over a limit and ffmpeg timeouts fail the job without retries; other errors retry up to three times. A job for an item deleted in the meantime does nothing, and blobs made for it are removed.

Thumbnails, posters and teasers are blobs referenced by `thumb_key` and `preview_key`. They are deleted with the item and when replaced, and do not count towards the owner's quota.

**Without ffmpeg** (`ffmpeg` or `ffprobe` not on `PATH` at startup): the server logs a warning, images still get Go thumbnails (through `media.NewImageRunner`, whose ffmpeg steps return `ErrUnsupported`), and nothing is queued for video, audio, AVIF, HEIC or teasers. Video share pages then have no poster.

Settings:

| Key | Default | Label | Notes |
|---|---|---|---|
| `media.teasers` | `true` | Video hover previews | Off: new uploads get no teaser; existing ones stay. |

Change it with `snap-server admin settings set media.teasers false`.

| `media.embed_max_bytes` | `45000000` | Max size in link previews | The largest video a link preview points at, and the size limit of the copies made for previews. |

## Link preview copies

Chat apps fetch the image and video of a card themselves and show nothing if a file is too large, starts too slowly or is in a format they don't read. Discord documents 50 MB and 10 s for everything on a card. So `og:image` and `og:video` point at the original only when it is fine as it is, and at a copy (`/{slug}/embed`) otherwise:

| Item | Preview uses |
|---|---|
| MP4 or MOV with H.264 and AAC (or no sound) and its index first, or WebM with VP8/VP9, within `media.embed_max_bytes` | the original |
| H.264 and AAC within the limit, but with the index at the end of the file, or in MKV and the like | a copy with the index first; nothing is re-encoded |
| any other video | an H.264 and AAC MP4 of at most 30 fps, at most 1280, 854 or 640 px on the long side: the largest whose bit rate fits the limit |
| a video too long for that (over about 15 minutes with sound at the default limit) | the poster only |
| JPEG, PNG or WebP up to 5 MB, or GIF up to 10 MB, and at most 4096 px on a side | the original |
| a larger GIF | an MP4 of it, with the poster |
| any other image, such as AVIF, HEIC or TIFF, or a larger one | a JPEG at most 1600 px wide (PNG if transparent) |

The `media.embed` job (durable, one at a time, up to 18 minutes) decides this and makes the copy. It is queued at upload, and when the page of an item without a decision is viewed, which is how items from before this feature get theirs. Only public items get one. An item that can't have a copy is recorded as such and tried again only when the limit is raised; lowering the limit makes smaller copies as pages are viewed. Copies are deleted with the item, don't count towards the quota, and never replace the original for viewing or download. Without ffmpeg none are made.

Apps keep the first card they see. So when a known preview crawler asks for the page of a video whose poster or copy isn't ready, or of an image whose copy isn't, the answer waits for it for up to 3 s. A video that still has no poster gets a fixed play-button image, since Discord shows no video without an image. The uploader sees "Preparing link preview…" on the upload's row until the copy is there; `link_preview` in the item JSON says the same.

## Processing state

A video (or an image that needs ffmpeg) has no thumbnail until its `media.process` job has run. While the job is queued or running, the owner sees a quiet "processing" marker (a loading skeleton and the word) where the thumbnail or poster will be: in the dashboard table and grid, the composer's Recent list and the upload result rows, the album page and, as a line under the media, the item's own share page. The marker polls `GET /dashboard/items/{id}/media` every 5 s and is replaced by the thumbnail once it exists. If the job fails for good and left no thumbnail, it becomes the type icon with "no preview" (the file still downloads); that holds for a week, until the job row is cleaned up, after which the item shows the plain icon. On a share page the marker only goes away when the job ends; the poster appears on the next load, so playing never gets interrupted.

The state is derived: a thumbnail means ready, otherwise the item's newest `media.process` job decides (`queued` or `running` is pending, `failed` is failed, `done` or none is nothing to show). Audio never gets a thumbnail, so it never shows a marker. The endpoint answers 204 while the job still runs, and 404 for anything that is not the signed-in owner's own item, so it never reveals another user's state. Visitors, other users and API keys see the plain type icon, as before.

## Share pages

Video pages use the poster and load nothing until played (`preload="none"`); without a poster they load metadata only. The meta list shows dimensions and duration after the type, e.g. `mp4 · 1920×1080 · 1:02`.

**Embeds.** Share and album pages carry OpenGraph and Twitter tags, and an oEmbed link, so chat apps can build a card. Discord and Slack are the targets; Telegram, Mattermost and others read the same tags.

- Public items (unlisted, unexpired, no password) get the full card: `og:site_name` (the owner's **embed title**, else the site name), `og:title` and `twitter:title` (title or filename), `og:type`, `og:url`, `twitter:card`, `theme-color` (the owner's **embed color**, if set) and `<link rel="alternate" type="application/json+oembed">`.
  - **Images:** `og:image` and `twitter:image` are the file itself, its [link preview copy](#link-preview-copies), or its thumbnail until there is a copy, with `og:image:width`/`height`, `og:image:type` and `og:image:alt`. `twitter:card` is `summary_large_image`.
  - **Video:** `og:image` is the poster. A video with a playable file (the original or its copy) also gets `og:type` `video.other`, `og:video` (that file), `og:video:secure_url` (https only), `og:video:type`, `og:video:width`/`height`, `twitter:card` `player`, `twitter:player` (the player page below) with its size, and `twitter:player:stream`. Discord plays `og:video` inline; it needs the poster and https. Slack plays the player page in an iframe.
  - **Text, code and Markdown:** `og:description` is the start of the text: up to 12 lines and 300 bytes (Discord shows 350), cut on a character boundary with `…`.
  - **Gists:** `og:description` names the files and starts the first one.
  - **Media and other files:** `og:description` is the type and size, with dimensions and duration for media, e.g. `zip · 12 MB`.
  - **Albums:** up to four `og:image` tags, the first public members' images (or video posters) in album order, which Discord shows as a gallery and Slack as the first image. `og:description` counts the public members, e.g. `12 images · 2 videos · 1 file`. Private, password-protected and expired members are left out, whoever is viewing.
- Private items (seen by their owner), password-protected items (the unlock page, and the page after unlocking) and anything else get a generic card: the site name as `og:site_name` and `og:title`, and nothing about the item: no media, title, filename or URL. Expired and other people's private items are 404s.

URLs are absolute and use `SNAP_RAW_URL` for files and thumbnails when it is set.

**Player.** `/{slug}/player` is a page with only the video (no scripts), for apps that play videos in an iframe (Slack's `twitter:player`, oEmbed). It is the one page other sites may frame (`frame-ancestors *`, no `X-Frame-Options`); every other page refuses framing. It plays the file the link preview uses, so only public items whose preview has a video have one; anything else is a 404. It counts as an embed in the item's stats.

**oEmbed.** `GET /oembed?url=<share page>&format=json` describes a public item or album ([oEmbed](https://oembed.com)): `photo` for images (`url`, `width`, `height`), `video` for videos (`html` is an iframe of the player; `maxwidth`/`maxheight` scale it), `link` for the rest, each with the title, `provider_name` and a thumbnail when there is one. Anything else, including URLs on other hosts, is a 404; `format=xml` gets 501.

**Checking a card.** Chat apps cache previews (Discord for about 30 minutes); add a query such as `?v=2` to a link to see a change. `curl -sA Discordbot <link> | head -40` shows the tags. `robots.txt` lets the known preview crawlers in by name, since some of them obey it, and keeps everyone else out; every page also says `noindex`. Discord's [embed debugger](https://discord.com/developers/embeds) checks a public link. Previews need the site reachable from the internet: a LAN demo can't be fetched by Discord or Slack.

## Hover previews

The kit's teaser plays a short muted video over a poster. Put `data-teaser="/slug/preview"` on an element that holds the poster `<img>`; the image's parent is the frame the video covers. `pbInit` binds it (app.js does on load and after every htmx swap), so no page loads a module of its own.

After 250 ms of a mouse pointer on the element, or keyboard focus inside it, the teaser plays with a thin progress line along the bottom. Leaving, blur, Esc or a hidden tab stops it and restores the poster. One plays at a time. Touch and pen pointers are ignored, so a tap opens the item as usual. Under `prefers-reduced-motion` it still plays (it only starts on a hover or focus) but without the fade. Nothing happens with Save-Data, or when the teaser fails to load (the poster stays). Only set `data-teaser` when the item has a `preview_key`.

The composer's Recent list, the dashboard grid and the album gallery use it.

