package admin

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/albums"
	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/web"
)

type contentRow struct {
	ID                           int64
	Owner, Name, URL, Kind, Size string
	Visibility                   string
	CreatedAt                    time.Time
	ExpiresAt                    *time.Time
	Views                        int
	Password                     bool
	Picture                      string // a thumbnail anyone with the link may load, or ""
	Icon                         string // the type icon, as on the dashboard (albums.Icon)
}

type contentData struct {
	base
	List  *listView
	Rows  []contentRow
	Pager pager
}

var oldContentParams = []oldParam{{"owner", oldKey("owner", ":")}, {"kind", oldKey("kind", ":")}}

func (a *Admin) contentPage(w http.ResponseWriter, r *http.Request) {
	l := newList(r, "/admin/content", items.AdminList, "", oldContentParams, map[string][]string{"owner": a.usernames(r.Context())})
	d := contentData{base: a.base(r, "/admin/content"), List: l}
	page, offset := pageOf(r)
	list, total, err := a.d.Items.ListAll(r.Context(), items.ListFilter{Query: l.query, Order: l.Order, Limit: perPage, Offset: offset})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	if len(list) == 0 && total > 0 {
		// Past the end, such as after deleting everything on the last page.
		to := newPager("/admin/content", l.values(), page, total, 0)
		redirect(w, r, to.Href+strconv.Itoa(to.Pages)+done(r))
		return
	}
	for _, it := range list {
		row := contentRow{
			ID: it.ID, Owner: dash(it.OwnerName), Name: it.Name(), URL: a.d.Items.PublicURL(it.Slug), Kind: items.TypeOf(it.Item),
			Size: web.HumanBytes(it.Size), Visibility: string(it.Visibility), CreatedAt: it.CreatedAt,
			ExpiresAt: it.ExpiresAt, Views: int(it.Views), Password: it.PasswordHash != "", Icon: albums.Icon(it.Item),
		}
		// A private or locked item's thumbnail is its owner's only, and an
		// expired one is gone. Thumbnails record no event (items.eventKind).
		if it.ThumbKey != "" && it.Visibility != items.Private && !row.Password && !it.Expired(time.Now()) {
			row.Picture = "/" + it.Slug + "/thumb"
		}
		if it.Kind == items.KindLink || it.Kind == items.KindAlbum {
			row.Size = "—"
		}
		d.Rows = append(d.Rows, row)
	}
	d.Pager = newPager("/admin/content", l.values(), page, total, len(list))
	a.page(w, r, http.StatusOK, "admin/content", "Content", d)
}

// deleteItem handles POST /admin/content/{id}/delete: a moderation delete,
// audited with the owner and the item's slug.
func (a *Admin) deleteItem(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, ok := pathID(r)
	if !ok {
		a.d.Errors.NotFound(w, r)
		return
	}
	err := a.moderate(ctx, r, id)
	if errors.Is(err, items.ErrNotFound) {
		a.d.Errors.NotFound(w, r)
		return
	}
	if err != nil {
		a.fail(w, r, err)
		return
	}
	redirect(w, r, back(r, "/admin/content", "item_deleted"))
}

// moderate deletes one item and audits it.
func (a *Admin) moderate(ctx context.Context, r *http.Request, id int64) error {
	it, err := a.d.Items.Get(ctx, id)
	if err != nil {
		return err
	}
	if err := a.d.Items.Delete(ctx, id); err != nil && !errors.Is(err, items.ErrNotFound) {
		return err
	}
	e := accounts.Actor(r)
	e.Action, e.Target = "moderation.delete", fmt.Sprintf("item:%d", id)
	e.Details = map[string]any{"owner_id": it.OwnerID, "slug": it.Slug, "kind": it.Kind, "size": it.Size}
	return a.d.Accounts.Store().Audit(ctx, e)
}

// deleteItems handles POST /admin/content/delete: the rows checked on one
// page (id, repeated), each deleted and audited like deleteItem. Items that
// are already gone are skipped. Only the confirmation dialog's button sends
// confirm=1.
func (a *Admin) deleteItems(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		a.d.Errors.Error(w, r, http.StatusBadRequest, "That form could not be read.")
		return
	}
	raw := r.PostForm["id"]
	if len(raw) == 0 || len(raw) > perPage || r.PostFormValue("confirm") != "1" {
		a.d.Errors.Error(w, r, http.StatusUnprocessableEntity, "Pick the items to delete, then confirm in the dialog.")
		return
	}
	ids := make([]int64, 0, len(raw))
	for _, s := range raw {
		id, err := strconv.ParseInt(s, 10, 64)
		if err != nil || id <= 0 {
			a.d.Errors.Error(w, r, http.StatusUnprocessableEntity, "That is not an item id.")
			return
		}
		ids = append(ids, id)
	}
	for _, id := range ids {
		if err := a.moderate(r.Context(), r, id); err != nil && !errors.Is(err, items.ErrNotFound) {
			a.fail(w, r, err)
			return
		}
	}
	redirect(w, r, back(r, "/admin/content", "items_deleted"))
}
