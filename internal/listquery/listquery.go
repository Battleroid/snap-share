// Package listquery reads the filter and the order of an admin list, such as
// "-owner:ann kind:video size>100mb" sorted by "-size", and builds the SQL
// for them. The syntax is the kit's QueryFilter (docs/dev/patchbay), so the
// chips in the browser and the server agree on what a filter means.
//
// Each list declares a Schema: its keys, what free text searches and what it
// sorts by, each with a constant SQL expression. What a person typed only
// ever picks one of those or becomes a bound argument; it is never part of
// the SQL.
package listquery

import (
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Battleroid/snap-share/internal/db"
)

// Type is how a key's values are read.
type Type int

// Key types. Text and Enum compare with ":" (and * matches anything); Number,
// Size ("100mb", "1.5 GB") and Date ("2026-12-26", a UTC day) also with
// >, >=, < and <=.
const (
	Text Type = iota
	Enum
	Number
	Size
	Date
)

// Key is one filter key of a list.
type Key struct {
	Name string
	Desc string // shown beside the key in the suggestions
	Type Type
	// Values are an Enum's values, or a Text key's suggestions.
	Values []string
	// Expr is the constant SQL expression compared with the value. It may be NULL.
	Expr string
	// Cond maps a value to a constant SQL condition used instead of comparing
	// Expr, e.g. "none" to "owner_id IS NULL". Each ? in it is the current time.
	Cond map[string]string
}

// Sort is one order of a list.
type Sort struct {
	Key       string
	Expr      string // constant SQL expression
	Nullable  bool   // rows without a value go last either way
	DescFirst bool   // the first click on its header sorts down (numbers, dates)
	Asc, Desc string // the names of both directions in the sort select
}

// Schema is what a list can be filtered and sorted by.
type Schema struct {
	Keys    []Key
	Text    []string // constant SQL expressions free text is looked for in
	Sorts   []Sort
	Default string // the default order, e.g. "-created"
	Tie     string // the last ORDER BY term, for a stable order, e.g. "id DESC"
}

// Limits on what one filter may hold.
const (
	maxLen   = 2000
	maxTerms = 50
)

// nowArg stands for the current time among a term's arguments.
type nowArg struct{}

type term struct {
	key  string // "" for free text
	op   string
	not  bool
	sql  string
	args []any
}

// Query is a parsed filter. The zero Query matches everything.
type Query struct {
	terms []term
	// Problems says what was ignored and why, one sentence each. An ignored
	// part does not filter.
	Problems []string
}

// Empty reports whether nothing filters.
func (q Query) Empty() bool { return len(q.terms) == 0 }

// These two are the kit's own expressions (pbQuery), so both split alike.
var (
	partRE = regexp.MustCompile(`(?i)-?[a-z][\w.-]*(?::|>=|<=|>|<)(?:"[^"]*"|\S+)|"[^"]*"|\S+`)
	termRE = regexp.MustCompile(`(?i)^(-?)([a-z][\w.-]*)(:|>=|<=|>|<)(.+)$`)
)

// Parse reads a filter. It never fails: what it can't use is left out and
// named in Problems.
func (s *Schema) Parse(in string) Query {
	var q Query
	if len(in) > maxLen {
		in = strings.ToValidUTF8(in[:maxLen], "")
		q.Problems = append(q.Problems, "The filter is too long; its end was ignored.")
	}
	for _, part := range partRE.FindAllString(in, -1) {
		if len(q.terms) == maxTerms {
			q.Problems = append(q.Problems, "Only the first "+strconv.Itoa(maxTerms)+" filters are used.")
			break
		}
		if m := termRE.FindStringSubmatch(part); m != nil {
			if k := s.key(m[2]); k != nil {
				t := term{key: k.Name, op: m[3], not: m[1] != ""}
				var why string
				if t.sql, t.args, why = k.compare(m[3], unquote(m[4])); why != "" {
					q.Problems = append(q.Problems, "Ignored "+part+": "+why)
					continue
				}
				q.terms = append(q.terms, t)
				continue
			}
		}
		if text := unquote(part); text != "" && len(s.Text) > 0 {
			t := term{}
			for i, e := range s.Text {
				if i > 0 {
					t.sql += " OR "
				}
				t.sql += "coalesce(" + e + `, '') LIKE ? ESCAPE '\'`
				t.args = append(t.args, "%"+escapeLike(text)+"%")
			}
			q.terms = append(q.terms, t)
		}
	}
	return q
}

// Where returns the condition for q ("1" when it is empty) and its arguments.
// Repeating a key with ":" matches any of its values; everything else must
// hold. A row without a value (no owner, no actor) never matches a value, so
// excluding one keeps that row.
func (q Query) Where(now time.Time) (string, []any) {
	var conds []string
	var args []any
	done := map[string]bool{}
	bind := func(as []any) {
		for _, a := range as {
			if _, ok := a.(nowArg); ok {
				a = db.Millis(now)
			}
			args = append(args, a)
		}
	}
	for _, t := range q.terms {
		switch {
		case t.not:
			conds = append(conds, "NOT coalesce(("+t.sql+"), 0)")
			bind(t.args)
		case t.key != "" && t.op == ":":
			if done[t.key] {
				continue
			}
			done[t.key] = true
			var alts []string
			for _, o := range q.terms {
				if o.key == t.key && o.op == ":" && !o.not {
					alts = append(alts, "("+o.sql+")")
					bind(o.args)
				}
			}
			conds = append(conds, "("+strings.Join(alts, " OR ")+")")
		default:
			conds = append(conds, "("+t.sql+")")
			bind(t.args)
		}
	}
	if len(conds) == 0 {
		return "1", nil
	}
	return strings.Join(conds, " AND "), args
}

func (s *Schema) key(name string) *Key {
	i := slices.IndexFunc(s.Keys, func(k Key) bool { return strings.EqualFold(k.Name, name) })
	if i < 0 {
		return nil
	}
	return &s.Keys[i]
}

// compare builds the condition for one "key op value", or says why not.
func (k *Key) compare(op, v string) (sql string, args []any, why string) {
	if op == ":" {
		if c, ok := k.Cond[strings.ToLower(v)]; ok {
			return c, nows(c), ""
		}
	}
	switch k.Type {
	case Text, Enum:
		if op != ":" {
			return "", nil, "use " + k.Name + ":value."
		}
		if k.Type == Text {
			sql, args = match(k.Expr, v)
			return sql, args, ""
		}
		return k.enum(v)
	case Number:
		n, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, "use a whole number."
		}
		return k.Expr + " " + sqlOp(op) + " ?", []any{n}, ""
	case Size:
		n, ok := parseSize(v)
		if !ok {
			return "", nil, "use a size like 100mb."
		}
		return k.Expr + " " + sqlOp(op) + " ?", []any{n}, ""
	case Date:
		day, err := time.Parse(time.DateOnly, v)
		if err != nil {
			return "", nil, "use a date like 2026-11-22."
		}
		from, to := db.Millis(day), db.Millis(day.AddDate(0, 0, 1))
		switch op {
		case ">":
			return k.Expr + " >= ?", []any{to}, ""
		case ">=":
			return k.Expr + " >= ?", []any{from}, ""
		case "<":
			return k.Expr + " < ?", []any{from}, ""
		case "<=":
			return k.Expr + " < ?", []any{to}, ""
		}
		return k.Expr + " >= ? AND " + k.Expr + " < ?", []any{from, to}, ""
	}
	return "", nil, "it can't be filtered."
}

// enum matches the values v names: one, or several with *.
func (k *Key) enum(v string) (sql string, args []any, why string) {
	var conds []string
	for _, name := range k.Values {
		if !wildcard(v, name) {
			continue
		}
		if c, ok := k.Cond[name]; ok {
			conds, args = append(conds, "("+c+")"), append(args, nows(c)...)
		} else {
			conds, args = append(conds, k.Expr+" = ?"), append(args, name)
		}
	}
	if len(conds) == 0 {
		return "", nil, "use " + strings.Join(k.Values, ", ") + "."
	}
	return strings.Join(conds, " OR "), args, ""
}

func nows(cond string) []any {
	args := make([]any, strings.Count(cond, "?"))
	for i := range args {
		args[i] = nowArg{}
	}
	return args
}

// match compares expr with v, ignoring ASCII case; * in v matches anything.
func match(expr, v string) (string, []any) {
	return expr + ` LIKE ? ESCAPE '\'`, []any{strings.ReplaceAll(escapeLike(v), "*", "%")}
}

func wildcard(pattern, s string) bool {
	parts := strings.Split(regexp.QuoteMeta(pattern), `\*`)
	re, err := regexp.Compile("(?is)^" + strings.Join(parts, ".*") + "$")
	return err == nil && re.MatchString(s)
}

func sqlOp(op string) string {
	switch op {
	case ">", ">=", "<", "<=":
		return op
	}
	return "="
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func escapeLike(s string) string { return likeEscaper.Replace(s) }

func unquote(s string) string {
	return strings.TrimSuffix(strings.TrimPrefix(s, `"`), `"`)
}

// parseSize reads "100mb", "1.5GB", "512 KiB" or a number of bytes. Units
// count in 1000s, as sizes are shown, and KiB, MiB and so on in 1024s.
func parseSize(s string) (int64, bool) {
	s = strings.ToLower(strings.ReplaceAll(s, " ", ""))
	num := strings.TrimRight(s, "abcdefghijklmnopqrstuvwxyz")
	unit := strings.TrimSuffix(s[len(num):], "b")
	base := 1000.0
	if u, ok := strings.CutSuffix(unit, "i"); ok {
		unit, base = u, 1024
	}
	exp := strings.Index("kmgtp", unit) + 1
	if unit == "" {
		exp = 0
	}
	v, err := strconv.ParseFloat(num, 64)
	if err != nil || len(unit) > 1 || (unit != "" && exp == 0) || v < 0 || math.IsNaN(v) {
		return 0, false
	}
	n := v * math.Pow(base, float64(exp))
	if n > math.MaxInt64/2 {
		return 0, false
	}
	return int64(math.Round(n)), true
}

// Format writes one filter, quoting the value when it needs it.
func Format(key, op, value string) string {
	value = strings.ReplaceAll(value, `"`, "")
	if value == "" || strings.ContainsFunc(value, func(r rune) bool { return r == ' ' || r == '\t' || r == '\n' || r == '\r' || r > 127 }) {
		value = `"` + value + `"`
	}
	return key + op + value
}

// Order is the order of a list. The zero Order has no ORDER BY terms of its own.
type Order struct {
	s    *Schema
	sort *Sort
	Desc bool
}

// ParseSort reads "size" (up) or "-size" (down). Anything else gives the
// schema's default, and ok is false unless in was empty.
func (s *Schema) ParseSort(in string) (o Order, ok bool) {
	if in != "" {
		if o, ok = s.order(in); ok {
			return o, true
		}
	}
	o, _ = s.order(s.Default)
	return o, in == ""
}

func (s *Schema) order(in string) (Order, bool) {
	name, desc := strings.CutPrefix(in, "-")
	i := slices.IndexFunc(s.Sorts, func(x Sort) bool { return x.Key == name })
	if i < 0 {
		return Order{}, false
	}
	return Order{s: s, sort: &s.Sorts[i], Desc: desc}, true
}

// Key is the sorted column's key, or "".
func (o Order) Key() string {
	if o.sort == nil {
		return ""
	}
	return o.sort.Key
}

// String is the order as ParseSort reads it.
func (o Order) String() string {
	if o.Desc {
		return "-" + o.Key()
	}
	return o.Key()
}

// OrderBy returns the ORDER BY clause. The zero Order uses def's default.
func (o Order) OrderBy(def *Schema) string {
	if o.sort == nil {
		o, _ = def.ParseSort("")
	}
	dir := " ASC"
	if o.Desc {
		dir = " DESC"
	}
	out := " ORDER BY "
	if o.sort.Nullable {
		out += o.sort.Expr + " IS NULL, "
	}
	return out + o.sort.Expr + dir + ", " + o.s.Tie
}
