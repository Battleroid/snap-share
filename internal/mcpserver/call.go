package mcpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/Battleroid/snap-share/internal/web"
)

// object is a JSON object from or for the API.
type object = map[string]any

// answer collects a response in memory.
type answer struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (a *answer) Header() http.Header { return a.header }

func (a *answer) WriteHeader(code int) {
	if a.status == 0 {
		a.status = code
	}
}

func (a *answer) Write(b []byte) (int, error) {
	a.WriteHeader(http.StatusOK)
	if a.body.Len()+len(b) > maxAnswer {
		return 0, errors.New("answer too large")
	}
	return a.body.Write(b)
}

// request sends one request to the API as the caller in ctx, and returns the
// JSON object it answers with. Any other status is an error with the API's
// own message.
func (s *Service) request(ctx context.Context, method, path string, contentType string, body []byte, header ...string) (object, error) {
	r, err := http.NewRequestWithContext(web.InProcess(ctx), method, s.d.Origin+path, bytes.NewReader(body))
	if err != nil {
		return nil, errors.New("invalid request")
	}
	r.RequestURI = r.URL.RequestURI()
	r.Header.Set("Accept", "application/json")
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	for i := 0; i+1 < len(header); i += 2 {
		r.Header.Set(header[i], header[i+1])
	}
	a := &answer{header: http.Header{}}
	s.api.ServeHTTP(a, r)
	out := object{}
	if a.body.Len() > 0 {
		dec := json.NewDecoder(&a.body)
		dec.UseNumber()
		if err := dec.Decode(&out); err != nil && a.status < 300 {
			return nil, errors.New("the server gave an answer this tool can't read")
		}
	}
	if a.status < 200 || a.status > 299 {
		if msg, _ := out["error"].(string); msg != "" {
			return nil, errors.New(msg)
		}
		return nil, fmt.Errorf("the server answered %d %s", a.status, http.StatusText(a.status))
	}
	clean(out)
	return out, nil
}

// clean drops deletion links: they delete an item without signing in, and an
// agent might paste them somewhere along with the rest.
func clean(v any) {
	switch v := v.(type) {
	case object:
		delete(v, "deletion_url")
		for _, x := range v {
			clean(x)
		}
	case []any:
		for _, x := range v {
			clean(x)
		}
	}
}

func (s *Service) get(ctx context.Context, path string, q url.Values) (object, error) {
	if e := q.Encode(); e != "" {
		path += "?" + e
	}
	return s.request(ctx, http.MethodGet, path, "", nil)
}

func (s *Service) send(ctx context.Context, method, path string, body any) (object, error) {
	b, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	return s.request(ctx, method, path, "application/json", b)
}

func idOf(o object) int64 {
	n, _ := o["id"].(json.Number)
	id, _ := n.Int64()
	return id
}

func itemPath(id int64) string  { return "/api/v1/items/" + strconv.FormatInt(id, 10) }
func albumPath(id int64) string { return "/api/v1/albums/" + strconv.FormatInt(id, 10) }

// item finds the id of one of the caller's items by id, link or name.
func (s *Service) item(ctx context.Context, r ref) (int64, error) {
	v := strings.TrimSpace(string(r))
	if id, err := strconv.ParseInt(v, 10, 64); err == nil && id > 0 {
		return id, nil
	}
	slug := s.slugOf(v)
	if slug == "" {
		return 0, fmt.Errorf("%q is not an item id or a link to this server", v)
	}
	// A search for a name also finds texts that contain it, so the item may
	// be on a later page.
	const size = 200
	for offset := 0; offset < 10*size; offset += size {
		res, err := s.get(ctx, "/api/v1/items", url.Values{"q": {slug}, "limit": {strconv.Itoa(size)}, "offset": {strconv.Itoa(offset)}})
		if err != nil {
			return 0, err
		}
		list, _ := res["items"].([]any)
		for _, x := range list {
			if it, ok := x.(object); ok {
				if have, _ := it["slug"].(string); strings.EqualFold(have, slug) {
					return idOf(it), nil
				}
			}
		}
		if len(list) < size {
			break
		}
	}
	return 0, fmt.Errorf("you have no item %q", v)
}

func (s *Service) items(ctx context.Context, refs []ref) ([]int64, error) {
	out := make([]int64, 0, len(refs))
	for _, r := range refs {
		id, err := s.item(ctx, r)
		if err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, nil
}

// album finds one of the caller's albums by id, link, title or name. A number
// that is the id of one album and the title of another is refused.
func (s *Service) album(ctx context.Context, r ref) (int64, error) {
	v := strings.TrimSpace(string(r))
	res, err := s.get(ctx, "/api/v1/albums", nil)
	if err != nil {
		return 0, err
	}
	list, _ := res["albums"].([]any)
	slug := s.slugOf(v)
	isLink := strings.Contains(v, "://")
	byID := func(a object) bool { return !isLink && strconv.FormatInt(idOf(a), 10) == v }
	for _, x := range list {
		if a, ok := x.(object); ok && byID(a) {
			for _, y := range list {
				b, _ := y.(object)
				if t, _ := b["title"].(string); idOf(b) != idOf(a) && strings.EqualFold(t, v) {
					return 0, fmt.Errorf("%s is the id of one album and the title of another; use a link instead", v)
				}
			}
			return idOf(a), nil
		}
	}
	for _, match := range []func(object) bool{
		func(a object) bool { t, _ := a["title"].(string); return !isLink && strings.EqualFold(t, v) },
		func(a object) bool { t, _ := a["slug"].(string); return slug != "" && strings.EqualFold(t, slug) },
	} {
		var hits []int64
		for _, x := range list {
			if a, ok := x.(object); ok && match(a) {
				hits = append(hits, idOf(a))
			}
		}
		if len(hits) > 1 {
			return 0, fmt.Errorf("%d albums are called %q; use an id instead: %v", len(hits), v, hits)
		}
		if len(hits) == 1 {
			return hits[0], nil
		}
	}
	return 0, fmt.Errorf("you have no album %q; list_albums shows them", v)
}
