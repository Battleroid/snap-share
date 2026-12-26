package admin

import (
	"context"
	"net/http"
	"net/url"
	"strings"

	"github.com/Battleroid/snap-share/internal/listquery"
)

// maxNames is how many usernames the filter suggests.
const maxNames = 200

// listView is the filter and the order of an admin list: what the filter bar
// (list.filter), the column headers (list.th) and the sort select (list.sort)
// show. The filter is ?q=, the order ?sort=.
type listView struct {
	Path     string
	Q        string // the filter as typed
	Problems []string
	Order    listquery.Order
	Filter   filterSchema
	Options  []sortOption

	def    string // the filter without ?q=
	schema *listquery.Schema
	query  listquery.Query
}

// filterSchema is the kit QueryFilter's JSON block.
type filterSchema struct {
	Keys []filterKey `json:"keys"`
}

type filterKey struct {
	Key    string   `json:"key"`
	Desc   string   `json:"desc,omitempty"`
	Type   string   `json:"type"`
	Values []string `json:"values,omitempty"`
}

type sortOption struct {
	Value, Label string
	Selected     bool
}

// oldParam turns a query parameter from before the filter bar into a filter,
// so saved links keep working.
type oldParam struct {
	name string
	to   func(string) string
}

func oldKey(key, op string) func(string) string {
	return func(v string) string { return listquery.Format(key, op, v) }
}

// oldAction reads the audit log's action, where "user." is a prefix.
func oldAction(v string) string {
	if strings.HasSuffix(v, ".") {
		v += "*"
	}
	return listquery.Format("action", ":", v)
}

var oldAuditParams = []oldParam{
	{"action", oldAction}, {"actor", oldKey("actor", ":")}, {"from", oldKey("date", ">=")}, {"to", oldKey("date", "<=")},
}

// filterText is the filter a request asks for: ?q= and what the old
// parameters say. Without either it is def.
func filterText(q url.Values, def string, old []oldParam) string {
	var parts []string
	if s := strings.TrimSpace(q.Get("q")); s != "" {
		parts = append(parts, s)
	}
	for _, o := range old {
		if v := strings.TrimSpace(q.Get(o.name)); v != "" {
			if s := o.to(v); s != "" {
				parts = append(parts, s)
			}
		}
	}
	if len(parts) == 0 && !q.Has("q") && q.Get("show") != "all" {
		return def
	}
	return strings.Join(parts, " ")
}

// sortParam is the order asked for: the last ?sort=, because a header's button
// comes after the select that carries the order there was.
func sortParam(q url.Values) string {
	if v := q["sort"]; len(v) > 0 {
		return v[len(v)-1]
	}
	return ""
}

// newList reads a list's filter and order from r. suggest adds values to the
// keys' suggestions.
func newList(r *http.Request, path string, s *listquery.Schema, def string, old []oldParam, suggest map[string][]string) *listView {
	q := r.URL.Query()
	l := &listView{Path: path, Q: filterText(q, def, old), def: def, schema: s}
	l.query = s.Parse(l.Q)
	l.Problems = l.query.Problems
	l.Order, _ = s.ParseSort(sortParam(q))
	for _, k := range s.Keys {
		fk := filterKey{Key: k.Name, Desc: k.Desc, Type: "text", Values: k.Values}
		switch k.Type {
		case listquery.Enum:
			fk.Type = "enum"
		case listquery.Number, listquery.Size, listquery.Date:
			// The kit's "number" suggests > and takes anything that starts
			// with a digit, so sizes and dates too. A key that also has
			// words ("never") stays text.
			if len(k.Values) == 0 {
				fk.Type = "number"
			}
		}
		fk.Values = append(append([]string(nil), fk.Values...), suggest[k.Name]...)
		l.Filter.Keys = append(l.Filter.Keys, fk)
	}
	cur := l.Order.String()
	for _, o := range s.Sorts {
		up, down := sortOption{Value: o.Key, Label: o.Asc}, sortOption{Value: "-" + o.Key, Label: o.Desc}
		up.Selected, down.Selected = up.Value == cur, down.Value == cur
		if o.DescFirst {
			up, down = down, up
		}
		l.Options = append(l.Options, up, down)
	}
	return l
}

// values are the parameters that show this list again.
func (l *listView) values() url.Values {
	v := url.Values{}
	if l.Q != l.def {
		v.Set("q", l.Q)
	}
	if o, _ := l.schema.ParseSort(""); o.String() != l.Order.String() {
		v.Set("sort", l.Order.String())
	}
	return v
}

// thSort is a sortable column header: its aria-sort and the ?sort= a click asks for.
type thSort struct{ Label, Aria, Next, Class string }

// Th describes the header of the column sorted by key.
func (l *listView) Th(key, label string, num bool) thSort {
	th := thSort{Label: label, Aria: "none", Next: key}
	if num {
		th.Class = "pb-num"
	}
	if l.Order.Key() == key {
		th.Aria = "ascending"
		if l.Order.Desc {
			th.Aria = "descending"
		} else {
			th.Next = "-" + key
		}
		return th
	}
	for _, s := range l.schema.Sorts {
		if s.Key == key && s.DescFirst {
			th.Next = "-" + key
		}
	}
	return th
}

// usernames suggests accounts for the owner, actor and creator keys, after
// the words those keys take. The suggestions are a help: without them the
// filter works the same.
func (a *Admin) usernames(ctx context.Context, words ...string) []string {
	names, err := a.d.Accounts.Store().Usernames(ctx, maxNames)
	if err != nil {
		a.d.Log.Warn("admin: usernames for the filter", "err", err)
	}
	return append(words, names...)
}
