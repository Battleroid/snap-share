package mcpserver

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/Battleroid/snap-share/internal/auth"
)

// Limits of single tools.
const (
	maxInline  = 512 << 10 // upload_small_file
	maxDeletes = 50        // delete_items
	readChars  = 40_000    // read_text, per call
)

// ref names an item or album. Agents pass ids as numbers as often as strings.
type ref string

// UnmarshalJSON accepts a string or a number.
func (r *ref) UnmarshalJSON(b []byte) error {
	var n json.Number
	if len(b) > 0 && b[0] != '"' {
		if err := json.Unmarshal(b, &n); err != nil {
			return err
		}
		*r = ref(n)
		return nil
	}
	return json.Unmarshal(b, (*string)(r))
}

var schemas = &jsonschema.ForOptions{TypeSchemas: map[reflect.Type]*jsonschema.Schema{
	reflect.TypeFor[ref](): {Types: []string{"string", "integer"}},
}}

// effect is what a tool does to the account, for the client's prompts.
type effect int

const (
	reads effect = iota
	adds         // makes something new
	edits        // changes what is there
	deletes
)

func add[In any](s *Service, srv *mcp.Server, name, title string, e effect, scopes []auth.Scope, desc string, f func(context.Context, In) (object, error)) {
	in, err := jsonschema.For[In](schemas)
	if err != nil {
		panic("mcpserver: " + name + ": " + err.Error())
	}
	closed, destructive := false, e == edits || e == deletes
	s.scopes[name] = scopes
	mcp.AddTool(srv, &mcp.Tool{Name: name, Title: title, Description: desc, InputSchema: in, Annotations: &mcp.ToolAnnotations{
		Title: title, ReadOnlyHint: e == reads, DestructiveHint: &destructive, IdempotentHint: e == reads || e == edits, OpenWorldHint: &closed,
	}}, func(ctx context.Context, _ *mcp.CallToolRequest, in In) (*mcp.CallToolResult, any, error) {
		ctx, cancel := context.WithTimeout(ctx, callTimeout)
		defer cancel()
		release, err := s.slot(ctx)
		if err != nil {
			return nil, nil, err
		}
		defer release()
		out, err := f(ctx, in)
		if err != nil {
			return nil, nil, err
		}
		var b bytes.Buffer
		enc := json.NewEncoder(&b)
		enc.SetEscapeHTML(false)
		if err := enc.Encode(out); err != nil {
			return nil, nil, err
		}
		return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: strings.TrimSpace(b.String())}}}, nil, nil
	})
}

// share are the options everything new takes.
type share struct {
	Title      string `json:"title,omitempty" jsonschema:"title shown on the page"`
	Visibility string `json:"visibility,omitempty" jsonschema:"unlisted (anyone with the link) or private (only the owner); default from the user's settings"`
	Expires    string `json:"expires,omitempty" jsonschema:"when it expires: a duration such as 1h, 7d or 30d, an RFC 3339 time, or never"`
	Password   string `json:"password,omitempty" jsonschema:"password visitors must enter, at least 8 characters"`
	Slug       string `json:"slug,omitempty" jsonschema:"custom name in the link: letters, digits, - and _"`
}

func (o share) into(m object) object {
	for k, v := range map[string]string{"title": o.Title, "visibility": o.Visibility, "expires": o.Expires, "password": o.Password, "slug": o.Slug} {
		if v != "" {
			m[k] = v
		}
	}
	return m
}

// changes are the options update_item and update_album share. Nil: unchanged.
type changes struct {
	Title        *string `json:"title,omitempty" jsonschema:"new title; empty clears it"`
	Visibility   *string `json:"visibility,omitempty" jsonschema:"unlisted or private"`
	Expires      *string `json:"expires,omitempty" jsonschema:"a duration such as 7d, an RFC 3339 time, or never"`
	ExpiryAction *string `json:"expiry_action,omitempty" jsonschema:"what happens then: delete or private"`
	Password     *string `json:"password,omitempty" jsonschema:"new password, at least 8 characters; empty removes it"`
	Slug         *string `json:"slug,omitempty" jsonschema:"new name in the link; the old link stops working"`
}

func (c changes) into(m object) object {
	for k, v := range map[string]*string{"title": c.Title, "visibility": c.Visibility, "expires": c.Expires, "expiry_action": c.ExpiryAction,
		"password": c.Password, "slug": c.Slug} {
		if v != nil {
			m[k] = *v
		}
	}
	return m
}

type textFile struct {
	Name    string `json:"name" jsonschema:"file name, e.g. main.go"`
	Content string `json:"content" jsonschema:"the whole text"`
	Lang    string `json:"lang,omitempty" jsonschema:"language for highlighting; picked from the name when left out"`
}

type none struct{}

type oneItem struct {
	Item ref `json:"item" jsonschema:"item id or link"`
}

type oneAlbum struct {
	Album ref `json:"album" jsonschema:"album id, link or title"`
}

type albumItems struct {
	Album ref   `json:"album" jsonschema:"album id, link or title"`
	Items []ref `json:"items" jsonschema:"item ids or links"`
}

func (s *Service) addTools(srv *mcp.Server) {
	const (
		ir, iw, id = auth.ScopeItemsRead, auth.ScopeItemsWrite, auth.ScopeItemsDelete
		ar, aw     = auth.ScopeAlbumsRead, auth.ScopeAlbumsWrite
	)
	need := func(sc ...auth.Scope) []auth.Scope { return sc }
	s.readTools(srv, need(ir), need(ar))

	add(s, srv, "create_paste", "Create a paste", adds, need(iw),
		"Shares text, code or Markdown (rendered when the name ends in .md) and returns its link. For several files under one link, give files instead of content.", s.createPaste)
	add(s, srv, "create_link", "Shorten a link", adds, need(iw), "Makes a short link to an http or https address.",
		func(ctx context.Context, in struct {
			URL string `json:"url" jsonschema:"where the link goes"`
			share
		}) (object, error) {
			return s.send(ctx, http.MethodPost, "/api/v1/links", in.into(object{"url": in.URL}))
		})
	add(s, srv, "create_album", "Create an album", adds, need(aw), "Makes an album: one page with a set of items. Returns its link.",
		func(ctx context.Context, in struct {
			share
			Items []ref `json:"items,omitempty" jsonschema:"ids or links of items to put in it, in order"`
		}) (object, error) {
			body := in.into(object{})
			if len(in.Items) > 0 {
				ids, err := s.items(ctx, in.Items)
				if err != nil {
					return nil, err
				}
				body["items"] = ids
			}
			return s.send(ctx, http.MethodPost, "/api/v1/albums", body)
		})
	add(s, srv, "create_upload_link", "Create an upload link", adds, need(iw),
		`Returns a URL that takes one file of any allowed size within 15 minutes. Send the file with curl -T path/to/file "URL" (keep the trailing slash, curl adds the file name); the answer has the item's link. Make one link per file. Anyone with the URL can use it once, so don't publish it.`,
		func(ctx context.Context, in struct {
			share
			Album ref `json:"album,omitempty" jsonschema:"album to put the file in: id, link or title"`
		}) (object, error) {
			body := in.into(object{})
			if in.Album != "" {
				al, err := s.album(ctx, in.Album)
				if err != nil {
					return nil, err
				}
				body["album_id"] = al
			}
			return s.send(ctx, http.MethodPost, "/api/v1/upload-links", body)
		})
	add(s, srv, "upload_small_file", "Upload a small file", adds, need(iw),
		"Uploads a file of up to 512 KB given inline. Prefer create_upload_link when you can run curl.", s.uploadSmall)

	add(s, srv, "update_item", "Change an item", edits, need(iw), "Changes an item's title, visibility, expiry, password, link name, file name or, for short links, target. Only what you give changes.",
		func(ctx context.Context, in struct {
			oneItem
			changes
			Filename  *string `json:"filename,omitempty" jsonschema:"files only: the name it downloads as"`
			TargetURL *string `json:"target_url,omitempty" jsonschema:"short links only: where the link goes"`
		}) (object, error) {
			it, err := s.item(ctx, in.Item)
			if err != nil {
				return nil, err
			}
			body := in.into(object{})
			if in.Filename != nil {
				body["filename"] = *in.Filename
			}
			if in.TargetURL != nil {
				body["target_url"] = *in.TargetURL
			}
			return s.send(ctx, http.MethodPatch, itemPath(it), body)
		})
	add(s, srv, "update_text", "Replace a paste's text", edits, need(iw),
		"Replaces the whole text of a paste (content) or all files of a multi-file paste (files) under the same link. There is no history: read_text first if you change only a part.", s.updateText)
	add(s, srv, "set_tags", "Set an item's tags", edits, need(iw), "Replaces an item's tags; an empty list removes them all.",
		func(ctx context.Context, in struct {
			oneItem
			Tags []string `json:"tags" jsonschema:"the complete new list"`
		}) (object, error) {
			it, err := s.item(ctx, in.Item)
			if err != nil {
				return nil, err
			}
			tags := in.Tags
			if tags == nil {
				tags = []string{}
			}
			return s.send(ctx, http.MethodPut, itemPath(it)+"/tags", object{"tags": tags})
		})
	add(s, srv, "update_album", "Change an album", edits, need(aw), "Changes an album's title, visibility, expiry, password, link name, layout or sort order. Only what you give changes; its items stay as they are.", s.updateAlbum)
	add(s, srv, "add_to_album", "Add to an album", edits, need(aw), "Appends items to an album, in order. Items already in it are skipped.",
		func(ctx context.Context, in albumItems) (object, error) { return s.changeMembers(ctx, in, "add") })
	add(s, srv, "remove_from_album", "Remove from an album", edits, need(aw), "Takes items out of an album. The items themselves stay.",
		func(ctx context.Context, in albumItems) (object, error) { return s.changeMembers(ctx, in, "remove") })

	add(s, srv, "delete_items", "Delete items", deletes, need(id), "Deletes up to 50 items for good; their links stop working. This can't be undone.", s.deleteItems)
	add(s, srv, "delete_album", "Delete an album", deletes, need(aw), "Deletes an album for good. The items in it stay.",
		func(ctx context.Context, in oneAlbum) (object, error) {
			al, err := s.album(ctx, in.Album)
			if err != nil {
				return nil, err
			}
			if _, err := s.request(ctx, http.MethodDelete, albumPath(al), "", nil); err != nil {
				return nil, err
			}
			s.audit(ctx, fmt.Sprintf("item:%d", al), map[string]any{"items": []int64{al}})
			return object{"deleted": al}, nil
		})

	add(s, srv, "create_secret", "Create a one-time secret", adds, need(auth.ScopeSecretsWrite),
		"Stores text behind a link that stops working once it has been opened. The server encrypts it, and you see the text; for something only the recipient may see, the user should make it in the browser instead.",
		func(ctx context.Context, in struct {
			Text    string `json:"text" jsonschema:"the secret text"`
			Views   int    `json:"views,omitempty" jsonschema:"how often it can be opened; default 1"`
			Expires string `json:"expires,omitempty" jsonschema:"a duration such as 1h or 7d"`
		}) (object, error) {
			q := url.Values{}
			if in.Views != 0 {
				q.Set("views", strconv.Itoa(in.Views))
			}
			if in.Expires != "" {
				q.Set("expires", in.Expires)
			}
			return s.request(ctx, http.MethodPost, "/api/v1/secrets/sealed?"+q.Encode(), "text/plain; charset=utf-8", []byte(in.Text))
		})
	add(s, srv, "list_secrets", "List one-time secrets", reads, need(auth.ScopeSecretsRead), "Lists the user's one-time secrets with their state. Never their text or links.",
		func(ctx context.Context, in page) (object, error) { return s.get(ctx, "/api/v1/secrets", in.query(50)) })
	add(s, srv, "revoke_secret", "Revoke a one-time secret", deletes, need(auth.ScopeSecretsWrite), "Destroys a one-time secret before it is opened. This can't be undone.",
		func(ctx context.Context, in struct {
			ID string `json:"id" jsonschema:"the secret's id from list_secrets or create_secret"`
		}) (object, error) {
			if _, err := s.request(ctx, http.MethodDelete, "/api/v1/secrets/"+url.PathEscape(in.ID), "", nil); err != nil {
				return nil, err
			}
			return object{"revoked": in.ID}, nil
		})
}

type page struct {
	Limit  int `json:"limit,omitempty" jsonschema:"how many to return, up to 200"`
	Offset int `json:"offset,omitempty" jsonschema:"how many to skip"`
}

func (p page) query(limit int) url.Values {
	if p.Limit != 0 {
		limit = p.Limit
	}
	return url.Values{"limit": {strconv.Itoa(limit)}, "offset": {strconv.Itoa(p.Offset)}}
}

func (s *Service) readTools(srv *mcp.Server, items, albums []auth.Scope) {
	add(s, srv, "whoami", "Show the account", reads, []auth.Scope{auth.ScopeAccountRead}, "The signed-in user, storage used and allowed, the largest upload, and what this connection may do.",
		func(ctx context.Context, _ none) (object, error) { return s.get(ctx, "/api/v1/me", nil) })
	add(s, srv, "search_items", "Search items", reads, items, "Lists the user's items, newest first, optionally filtered. total counts all matches; use offset for more.",
		func(ctx context.Context, in struct {
			Query      string `json:"query,omitempty" jsonschema:"words to find in titles, file names, text, link targets and tags"`
			Type       string `json:"type,omitempty" jsonschema:"image, video, audio, text, paste, gist, link, album or other"`
			Visibility string `json:"visibility,omitempty" jsonschema:"unlisted, private or password"`
			Tag        string `json:"tag,omitempty" jsonschema:"only items with this tag"`
			Album      ref    `json:"album,omitempty" jsonschema:"only items in this album: id, link or title"`
			From       string `json:"from,omitempty" jsonschema:"created on or after this day, YYYY-MM-DD"`
			To         string `json:"to,omitempty" jsonschema:"created on or before this day, YYYY-MM-DD"`
			Sort       string `json:"sort,omitempty" jsonschema:"new, old, name, size, views, opened or expires"`
			page
		}) (object, error) {
			q := in.query(20)
			for k, v := range map[string]string{"q": in.Query, "type": in.Type, "visibility": in.Visibility, "tag": in.Tag, "from": in.From, "to": in.To, "sort": in.Sort} {
				if v != "" {
					q.Set(k, v)
				}
			}
			if in.Album != "" {
				al, err := s.album(ctx, in.Album)
				if err != nil {
					return nil, err
				}
				q.Set("album", strconv.FormatInt(al, 10))
			}
			return s.get(ctx, "/api/v1/items", q)
		})
	add(s, srv, "get_item", "Show an item", reads, items, "One item's details: links, size, visibility, expiry and how often it was opened.",
		func(ctx context.Context, in oneItem) (object, error) {
			it, err := s.item(ctx, in.Item)
			if err != nil {
				return nil, err
			}
			return s.get(ctx, itemPath(it), nil)
		})
	add(s, srv, "read_text", "Read an item's text", reads, items,
		"The text of a paste or a text file. Long text comes in parts: when next_offset is there, call again with it.", s.readText)
	add(s, srv, "get_stats", "Show stats", reads, items, "Views, downloads and referrers of one item, or of everything when no item is given. Covers the last 30 days unless from and to say otherwise.",
		func(ctx context.Context, in struct {
			Item ref    `json:"item,omitempty" jsonschema:"item id or link; leave out for all items"`
			From string `json:"from,omitempty" jsonschema:"first day, YYYY-MM-DD"`
			To   string `json:"to,omitempty" jsonschema:"last day, YYYY-MM-DD"`
		}) (object, error) {
			q := url.Values{}
			if in.From != "" {
				q.Set("from", in.From)
			}
			if in.To != "" {
				q.Set("to", in.To)
			}
			if in.Item == "" {
				return s.get(ctx, "/api/v1/stats", q)
			}
			it, err := s.item(ctx, in.Item)
			if err != nil {
				return nil, err
			}
			return s.get(ctx, itemPath(it)+"/stats", q)
		})
	add(s, srv, "list_albums", "List albums", reads, albums, "The user's albums with their links and how many items each has.",
		func(ctx context.Context, _ none) (object, error) { return s.get(ctx, "/api/v1/albums", nil) })
	add(s, srv, "get_album", "Show an album", reads, albums, "One album with its items, in order.",
		func(ctx context.Context, in oneAlbum) (object, error) {
			al, err := s.album(ctx, in.Album)
			if err != nil {
				return nil, err
			}
			return s.get(ctx, albumPath(al), nil)
		})
}

type readTextIn struct {
	oneItem
	File   int `json:"file,omitempty" jsonschema:"for a paste with several files: which one, counted from 0"`
	Offset int `json:"offset,omitempty" jsonschema:"where to go on, from next_offset"`
}

func (s *Service) readText(ctx context.Context, in readTextIn) (object, error) {
	it, err := s.item(ctx, in.Item)
	if err != nil {
		return nil, err
	}
	res, err := s.get(ctx, itemPath(it)+"/content", nil)
	if err != nil {
		return nil, err
	}
	if files, ok := res["files"].([]any); ok {
		if in.File < 0 || in.File >= len(files) {
			return nil, fmt.Errorf("this paste has %d files; file counts from 0", len(files))
		}
		names := make([]any, len(files))
		for i, f := range files {
			o, _ := f.(object)
			names[i] = o["name"]
			if i == in.File {
				res = o
			}
		}
		res["files"] = names
	}
	text, _ := res["content"].(string)
	total := utf8.RuneCountInString(text)
	if in.Offset < 0 || in.Offset > total {
		return nil, fmt.Errorf("offset must be 0 to %d", total)
	}
	end := min(in.Offset+readChars, total)
	res["content"] = text[runeIndex(text, in.Offset):runeIndex(text, end)]
	if end < total {
		res["next_offset"], res["total_chars"] = end, total
	}
	return res, nil
}

// runeIndex is the byte offset of the n-th character of s.
func runeIndex(s string, n int) int {
	for i := range s {
		if n == 0 {
			return i
		}
		n--
	}
	return len(s)
}

type pasteIn struct {
	Content string     `json:"content,omitempty" jsonschema:"the text"`
	Name    string     `json:"name,omitempty" jsonschema:"file name, e.g. notes.md; decides the highlighting"`
	Lang    string     `json:"lang,omitempty" jsonschema:"language for highlighting, when the name doesn't tell"`
	Files   []textFile `json:"files,omitempty" jsonschema:"several files under one link, instead of content"`
	share
	Album ref `json:"album,omitempty" jsonschema:"album to put it in: id, link or title"`
}

func (s *Service) createPaste(ctx context.Context, in pasteIn) (object, error) {
	if (in.Content == "") == (len(in.Files) == 0) {
		return nil, errors.New("give either content or files")
	}
	// Found first: a wrong album should not leave a stray paste behind.
	var al int64
	if in.Album != "" {
		var err error
		if al, err = s.album(ctx, in.Album); err != nil {
			return nil, err
		}
	}
	path, body := "/api/v1/pastes", object{"content": in.Content, "name": in.Name, "lang": in.Lang}
	if len(in.Files) > 0 {
		path, body = "/api/v1/gists", object{"files": in.Files}
	}
	res, err := s.send(ctx, http.MethodPost, path, in.into(body))
	if err != nil {
		return nil, err
	}
	return s.placed(ctx, res, al)
}

// placed adds the new item res to album al (0: none). The item exists by
// then, so a failure is reported beside it.
func (s *Service) placed(ctx context.Context, res object, al int64) (object, error) {
	if al == 0 {
		return res, nil
	}
	if _, err := s.send(ctx, http.MethodPost, albumPath(al)+"/items", object{"add": []int64{idOf(res)}}); err != nil {
		res["album_error"] = "Created, but not added to the album: " + err.Error()
		return res, nil //nolint:nilerr // reported in the answer
	}
	res["album_id"] = al
	return res, nil
}

type uploadIn struct {
	Name   string `json:"name" jsonschema:"file name with its extension, e.g. chart.png"`
	Text   string `json:"text,omitempty" jsonschema:"the content of a text file"`
	Base64 string `json:"base64,omitempty" jsonschema:"the content of any other file, in base64"`
	share
	Album ref `json:"album,omitempty" jsonschema:"album to put it in: id, link or title"`
}

func (s *Service) uploadSmall(ctx context.Context, in uploadIn) (object, error) {
	if (in.Text == "") == (in.Base64 == "") {
		return nil, errors.New("give either text or base64")
	}
	if strings.Trim(in.Name, ". ") == "" {
		return nil, errors.New("give a file name")
	}
	data := []byte(in.Text)
	if in.Base64 != "" {
		var err error
		if data, err = base64.StdEncoding.DecodeString(in.Base64); err != nil {
			return nil, errors.New("base64 is not valid")
		}
	}
	if len(data) > maxInline {
		return nil, errors.New("files given inline can be at most 512 KB; use create_upload_link")
	}
	var al int64
	if in.Album != "" {
		var err error
		if al, err = s.album(ctx, in.Album); err != nil {
			return nil, err
		}
	}
	q := url.Values{}
	for k, v := range map[string]string{"title": in.Title, "visibility": in.Visibility, "expires": in.Expires, "slug": in.Slug} {
		if v != "" {
			q.Set(k, v)
		}
	}
	var header []string
	if in.Password != "" {
		header = []string{"X-Snap-Password", in.Password}
	}
	res, err := s.request(ctx, http.MethodPut, "/api/v1/upload/"+url.PathEscape(in.Name)+"?"+q.Encode(), "", data, header...)
	if err != nil {
		return nil, err
	}
	return s.placed(ctx, res, al)
}

type updateTextIn struct {
	oneItem
	Content string     `json:"content,omitempty" jsonschema:"the whole new text of a paste"`
	Name    string     `json:"name,omitempty" jsonschema:"new file name of a paste"`
	Lang    string     `json:"lang,omitempty" jsonschema:"new language of a paste"`
	Files   []textFile `json:"files,omitempty" jsonschema:"every file of a multi-file paste; files left out are removed"`
}

func (s *Service) updateText(ctx context.Context, in updateTextIn) (object, error) {
	if (in.Content == "") == (len(in.Files) == 0) {
		return nil, errors.New("give either content or files")
	}
	it, err := s.item(ctx, in.Item)
	if err != nil {
		return nil, err
	}
	body := object{"files": in.Files}
	if len(in.Files) == 0 {
		body = object{"content": in.Content}
		if in.Name != "" {
			body["name"] = in.Name
		}
		if in.Lang != "" {
			body["lang"] = in.Lang
		}
	}
	return s.send(ctx, http.MethodPut, itemPath(it)+"/content", body)
}

type updateAlbumIn struct {
	oneAlbum
	changes
	View *string `json:"view,omitempty" jsonschema:"layout visitors get first: grid or list"`
	Sort *string `json:"sort,omitempty" jsonschema:"order the page shows first: custom, added, created, name, kind or size, each also with -desc"`
}

func (s *Service) updateAlbum(ctx context.Context, in updateAlbumIn) (object, error) {
	al, err := s.album(ctx, in.Album)
	if err != nil {
		return nil, err
	}
	for name, v := range map[string]*string{"view": in.View, "sort": in.Sort} {
		if v != nil {
			if _, err := s.send(ctx, http.MethodPut, albumPath(al)+"/"+name, object{name: *v}); err != nil {
				return nil, err
			}
		}
	}
	return s.send(ctx, http.MethodPatch, albumPath(al), in.into(object{}))
}

func (s *Service) changeMembers(ctx context.Context, in albumItems, op string) (object, error) {
	al, err := s.album(ctx, in.Album)
	if err != nil {
		return nil, err
	}
	ids, err := s.items(ctx, in.Items)
	if err != nil {
		return nil, err
	}
	return s.send(ctx, http.MethodPost, albumPath(al)+"/items", object{op: ids})
}

func (s *Service) deleteItems(ctx context.Context, in struct {
	Items []ref `json:"items" jsonschema:"item ids or links, up to 50"`
}) (object, error) {
	if len(in.Items) == 0 || len(in.Items) > maxDeletes {
		return nil, fmt.Errorf("give 1 to %d items", maxDeletes)
	}
	deleted, failed := []int64{}, []object{}
	for _, r := range in.Items {
		it, err := s.item(ctx, r)
		if err == nil {
			_, err = s.request(ctx, http.MethodDelete, itemPath(it), "", nil)
		}
		if err != nil {
			failed = append(failed, object{"item": string(r), "error": err.Error()})
			continue
		}
		deleted = append(deleted, it)
	}
	if len(deleted) == 0 {
		return nil, fmt.Errorf("nothing was deleted: %v", failed[0]["error"])
	}
	s.audit(ctx, "", map[string]any{"items": deleted})
	out := object{"deleted": deleted}
	if len(failed) > 0 {
		out["failed"] = failed
	}
	return out, nil
}
