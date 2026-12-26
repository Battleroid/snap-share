package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"text/tabwriter"
)

func init() {
	register(command{name: "album", summary: "create albums, add items to them and list them", run: runAlbum})
}

// album is an album in API responses.
type album struct {
	item
	Count int `json:"count"`
}

const albumUsage = `usage: sp album create [flags] <title>
       sp album add <album> <slug|url|id…>
       sp album list`

func runAlbum(ctx context.Context, args []string) error {
	if len(args) > 0 {
		switch args[0] {
		case "create":
			return runAlbumCreate(ctx, args[1:])
		case "add":
			return runAlbumAdd(ctx, args[1:])
		case "list", "ls":
			return runAlbumList(ctx, args[1:])
		}
	}
	return errors.New(albumUsage)
}

// runAlbumCreate: sp album create <title> [--expire 7d] [--private]
// [--password-file f] [--slug name]. Prints the album's URL.
func runAlbumCreate(ctx context.Context, args []string) error {
	e := envFrom(ctx)
	fs := flag.NewFlagSet("album create", flag.ContinueOnError)
	fs.SetOutput(e.stderr)
	var o upOptions
	fs.StringVar(&o.expire, "expire", "", "expiry: never, 1h, 1d, 7d, 30d, 90d or an RFC 3339 time")
	fs.BoolVar(&o.private, "private", false, "only you can open it")
	fs.StringVar(&o.passwordFile, "password-file", "", "read a password visitors must enter from this file")
	fs.StringVar(&o.slug, "slug", "", "a custom name")
	if err := fs.Parse(interleaved(fs, args)); err != nil {
		return err
	}
	title := strings.TrimSpace(strings.Join(fs.Args(), " "))
	if title == "" {
		return errors.New("usage: sp album create [flags] <title>")
	}
	fields, err := o.fields()
	if err != nil {
		return err
	}
	c, err := newClient(ctx)
	if err != nil {
		return err
	}
	al, err := c.createAlbum(ctx, title, fields)
	if err != nil {
		return err
	}
	fprintf(e.stdout, "%s\n", al.URL)
	return nil
}

// runAlbumAdd: sp album add <album> <slug|url|id…>. Prints the album's URL.
func runAlbumAdd(ctx context.Context, args []string) error {
	if len(args) < 2 {
		return errors.New("usage: sp album add <album> <slug|url|id…>")
	}
	e := envFrom(ctx)
	c, err := newClient(ctx)
	if err != nil {
		return err
	}
	al, err := c.findAlbum(ctx, args[0])
	if err != nil {
		return err
	}
	if al == nil {
		return fmt.Errorf("%s: no such album", args[0])
	}
	ids, err := c.itemIDs(ctx, args[1:])
	if err != nil {
		return err
	}
	for i, id := range ids {
		if id == 0 {
			return fmt.Errorf("%s: no such item", args[1+i])
		}
	}
	if err := c.addToAlbum(ctx, al.ID, ids); err != nil {
		return err
	}
	fprintf(e.stdout, "%s\n", al.URL)
	return nil
}

func runAlbumList(ctx context.Context, args []string) error {
	if len(args) > 0 {
		return errors.New("usage: sp album list")
	}
	e := envFrom(ctx)
	c, err := newClient(ctx)
	if err != nil {
		return err
	}
	list, err := c.albums(ctx)
	if err != nil {
		return err
	}
	tw := tabwriter.NewWriter(e.stdout, 0, 4, 2, ' ', 0)
	fprintf(tw, "%s\n", "id\tslug\titems\tcreated\texpires\ttitle")
	for _, al := range list {
		title := al.Name
		if al.Visibility == "private" {
			title += " (private)"
		}
		fprintf(tw, "%d\t%s\t%d\t%s\t%s\t%s\n", al.ID, al.Slug, al.Count, stamp(&al.CreatedAt), stamp(al.ExpiresAt), title)
	}
	return tw.Flush()
}

func (c *client) albums(ctx context.Context) ([]album, error) {
	var out struct {
		Albums []album `json:"albums"`
	}
	err := c.call(ctx, http.MethodGet, "/api/v1/albums", nil, &out)
	return out.Albums, err
}

func (c *client) createAlbum(ctx context.Context, title string, fields [][2]string) (*album, error) {
	in := map[string]any{"title": title}
	for _, f := range fields {
		in[f[0]] = f[1]
	}
	var al album
	if err := c.call(ctx, http.MethodPost, "/api/v1/albums", in, &al); err != nil {
		return nil, err
	}
	return &al, nil
}

func (c *client) addToAlbum(ctx context.Context, id int64, ids []int64) error {
	return c.call(ctx, http.MethodPost, "/api/v1/albums/"+strconv.FormatInt(id, 10)+"/items", map[string]any{"add": ids}, nil)
}

// findAlbum finds one of your albums by link, title (ignoring case), name in
// its link, or id, in that order; nil when there is none.
func (c *client) findAlbum(ctx context.Context, arg string) (*album, error) {
	list, err := c.albums(ctx)
	if err != nil {
		return nil, err
	}
	pick := func(match func(*album) bool) (*album, error) {
		var hits []*album
		for i := range list {
			if match(&list[i]) {
				hits = append(hits, &list[i])
			}
		}
		switch len(hits) {
		case 0:
			return nil, nil
		case 1:
			return hits[0], nil
		}
		urls := make([]string, len(hits))
		for i, h := range hits {
			urls[i] = h.URL
		}
		return nil, fmt.Errorf("%d albums are called %q; use a link instead: %s", len(hits), arg, strings.Join(urls, " "))
	}
	arg = strings.TrimSpace(arg)
	if strings.Contains(arg, "://") {
		slug, err := c.slugOf(arg)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", arg, err)
		}
		return pick(func(a *album) bool { return strings.EqualFold(a.Slug, slug) })
	}
	for _, match := range []func(*album) bool{
		func(a *album) bool { return strings.EqualFold(a.Title, arg) },
		func(a *album) bool { return strings.EqualFold(a.Slug, arg) },
		func(a *album) bool { return strconv.FormatInt(a.ID, 10) == arg },
	} {
		if al, err := pick(match); al != nil || err != nil {
			return al, err
		}
	}
	return nil, nil
}

// albumFor finds the album arg names, or makes one with that title. A new
// album gets the upload's expiry, visibility and password.
func (c *client) albumFor(ctx context.Context, arg string, fields [][2]string) (*album, error) {
	al, err := c.findAlbum(ctx, arg)
	if err != nil || al != nil {
		return al, err
	}
	if strings.Contains(arg, "://") {
		return nil, fmt.Errorf("%s: no such album", arg)
	}
	var own [][2]string
	for _, f := range fields {
		if f[0] == "expires" || f[0] == "visibility" || f[0] == "password" {
			own = append(own, f)
		}
	}
	return c.createAlbum(ctx, strings.TrimSpace(arg), own)
}

// itemIDs turns names, links and ids into item ids, 0 for one that is not
// found.
func (c *client) itemIDs(ctx context.Context, args []string) ([]int64, error) {
	ids := make([]int64, len(args))
	slugs := make([]string, len(args))
	want := map[string]bool{}
	for i, a := range args {
		if id, err := strconv.ParseInt(a, 10, 64); err == nil && id > 0 {
			ids[i] = id
			continue
		}
		slug, err := c.slugOf(a)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", a, err)
		}
		slugs[i] = strings.ToLower(slug)
		want[slugs[i]] = true
	}
	found, err := c.findSlugs(ctx, want)
	if err != nil {
		return nil, err
	}
	for i, s := range slugs {
		if s != "" {
			ids[i] = found[s]
		}
	}
	return ids, nil
}
