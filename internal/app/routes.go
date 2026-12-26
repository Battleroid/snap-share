package app

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/Battleroid/snap-share/internal/accounts"
	"github.com/Battleroid/snap-share/internal/admin"
	"github.com/Battleroid/snap-share/internal/albums"
	"github.com/Battleroid/snap-share/internal/auth"
	"github.com/Battleroid/snap-share/internal/blob/local"
	"github.com/Battleroid/snap-share/internal/dashboard"
	"github.com/Battleroid/snap-share/internal/items"
	"github.com/Battleroid/snap-share/internal/keys"
	"github.com/Battleroid/snap-share/internal/secrets"
)

// registerRoutes wires every feature package. Feature packages expose New(Deps)
// and Register(*web.Router); each package's wiring lives in its own block here.
func registerRoutes(a *App) error {
	// items (before core: the composer replaces core's signed-in home)
	if err := registerItems(a); err != nil {
		return err
	}
	registerCore(a)

	// accounts
	if err := registerAccounts(a); err != nil {
		return err
	}

	// statsui+notify: notifications before secrets (its Notifier)
	if err := registerNotify(a); err != nil {
		return err
	}

	// secrets
	if err := registerSecrets(a); err != nil {
		return err
	}

	// keys
	if err := registerKeys(a); err != nil {
		return err
	}

	// dashboard
	if err := registerDashboard(a); err != nil {
		return err
	}
	// statsui+notify
	if err := registerStatsUI(a); err != nil {
		return err
	}
	// mcp (needs keys)
	if err := registerMCP(a); err != nil {
		return err
	}
	// admin (needs items, secrets and keys)
	registerAdmin(a)
	return nil
}

// dashboard: albums (API and the album share page, which the items
// dispatcher hands album slugs to) and the dashboard (filters, bulk actions,
// zip downloads, "Send link", tags). Needs the items and accounts services.
func registerDashboard(a *App) error {
	al, err := albums.New(albums.Deps{
		Log: a.Log, DB: a.DB, Items: a.Items, Render: a.Render, Errors: a.Errors, Assets: a.Assets,
	})
	if err != nil {
		return err
	}
	al.Register(a.Router)
	a.Items.SetAlbumPage(al.Page)
	a.Items.SetAlbumMembers(func(ctx context.Context, id int64) ([]*items.Item, error) { return albums.Members(ctx, a.DB.R, id) })
	a.Albums = al
	dash, err := dashboard.New(dashboard.Deps{
		Cfg: a.Cfg, Log: a.Log, DB: a.DB, Settings: a.Settings, Items: a.Items, Albums: al, Blobs: a.Files,
		Users: a.Accounts.Store(), Mail: a.Mail, Render: a.Render, Errors: a.Errors,
		SiteName: func() string { return SiteName.Get(a.Settings) },
	})
	if err != nil {
		return err
	}
	dash.Register(a.Router)
	a.Dashboard = dash
	a.Items.SetLinkHooks(items.LinkHooks{Principal: a.Keys.PrincipalFor, MayAdd: al.MayAdd, Add: al.Add}) // upload links
	return nil
}

// admin: the admin area (overview, users, invites, moderation,
// settings, audit) and /api/v1/admin.
func registerAdmin(a *App) {
	admin.New(admin.Deps{
		Cfg: a.Cfg, Log: a.Log, DB: a.DB, Settings: a.Settings, Render: a.Render, Errors: a.Errors,
		Accounts: a.Accounts, Items: a.Items, Secrets: a.Secrets,
	}).Register(a.Router)
}

// keys: API keys (the accounts Authenticator's bearer verifier), the key
// and integration settings pages, /api/v1/keys, /api/v1/me and /dl/.
func registerKeys(a *App) error {
	k, err := keys.New(keys.Deps{
		Cfg: a.Cfg, Log: a.Log, DB: a.DB, Settings: a.Settings, Jobs: a.Jobs, Owners: a.Accounts.Store(), Metrics: a.Obs,
		Owner:  a.Accounts, // admin-scope keys need confirm it's you with 2FA
		Render: a.Render, Errors: a.Errors, SiteName: func() string { return SiteName.Get(a.Settings) },
	})
	if err != nil {
		return fmt.Errorf("keys: %w", err)
	}
	k.Register(a.Router)
	a.Accounts.SetBearerVerifier(k)
	a.Accounts.SetKeyRevoker(k.Store()) // keys end on reset, sign-out everywhere, disable
	a.Keys = k
	return nil
}

// keys: the per-key rate limit runs after authentication.
func (a *App) keyRateLimit(next http.Handler) http.Handler {
	if a.Keys == nil {
		return next
	}
	return a.Keys.RateLimit(next)
}

// accounts: accounts (sign-in, sessions, sign-up, SSO, account settings).
func registerAccounts(a *App) error {
	acc, err := accounts.New(accounts.Deps{
		Cfg: a.Cfg, Log: a.Log, DB: a.DB, Settings: a.Settings, Jobs: a.Jobs, Mail: a.Mail,
		Render: a.Render, Errors: a.Errors, SiteName: func() string { return SiteName.Get(a.Settings) },
		OIDCClient: a.oidcClient,
		Usage:      a.profileUsage, // Settings › Profile › Usage (usage.go)
		Metrics:    a.Obs,
	})
	if err != nil {
		return err
	}
	acc.Register(a.Router)
	a.Accounts = acc
	if a.Auth == nil {
		a.Auth = acc
	}
	return nil
}

// itemPasswords adapts the accounts package's Argon2id hasher (same PHC format,
// shared hashing semaphore) to items.PasswordHasher.
type itemPasswords struct{}

func (itemPasswords) Hash(pw string) (string, error) {
	return auth.HashPassword(context.Background(), pw)
}

func (itemPasswords) Verify(hash, pw string) (bool, error) {
	ok, _, err := auth.VerifyPassword(context.Background(), hash, pw)
	return ok, err
}

// items: the files blob store, its temp reaper, and the items service
// (uploads, share pages, slug dispatcher; the composer is the signed-in home).
func registerItems(a *App) error {
	files, err := local.New(a.Cfg.FilesDir, local.Options{MinFree: func() int64 { return local.MinFreeBytes.Get(a.Settings) }})
	if err != nil {
		return err
	}
	a.Files = files
	a.Jobs.Every("blob.files.reap", time.Hour, files.Reap)
	statsKey, err := visitorSecret(a.Cfg.SecretKey) // media+stats
	if err != nil {
		return err
	}
	videoCard, err := a.Assets.URL("img/video-card.png")
	if err != nil {
		return err
	}
	a.Items, err = items.New(items.Deps{
		Cfg: a.Cfg, Log: a.Log, DB: a.DB, Settings: a.Settings, Jobs: a.Jobs, Blobs: files,
		Render: a.Render, Errors: a.Errors, Passwords: itemPasswords{},
		OnCreate: a.onItemCreated, Stats: a.statsRecorder(), StatsKey: statsKey, Metrics: a.Obs, // media+stats
		OnOpened: a.onItemsOpened, OnExpired: a.onItemExpired, // statsui+notify
		SiteName:  func() string { return SiteName.Get(a.Settings) },
		VideoCard: videoCard,
		Now:       a.itemsNow,
	})
	if err != nil {
		return fmt.Errorf("items: %w", err)
	}
	a.Items.Register(a.Router)
	a.Home = a.Items.Home
	a.Render.SetQuota(a.Items.Quota) // the storage ring in the app shell's header
	// media+stats: stats retention; thumbnails, posters, teasers
	a.Jobs.Every("stats.purge", 24*time.Hour, a.PurgeStats)
	return registerMedia(a)
}

// secrets: one-time secrets on their own blob store under SecretsDir
// (a separate dataset in production, without snapshots).
func registerSecrets(a *App) error {
	if a.secretsBlob == nil {
		store, err := local.New(a.Cfg.SecretsDir, local.Options{MinFree: func() int64 { return local.MinFreeBytes.Get(a.Settings) }})
		if err != nil {
			return fmt.Errorf("secrets store: %w", err)
		}
		a.Jobs.Every("blob.secrets.reap", time.Hour, store.Reap)
		a.secretsStore = store
		a.secretsBlob = store
	}
	visitor, err := visitorSecret(a.Cfg.SecretKey)
	if err != nil {
		return err
	}
	a.Secrets = secrets.New(secrets.Deps{
		DB:              a.DB,
		Blobs:           a.secretsBlob,
		Settings:        a.Settings,
		Render:          a.Render,
		Errors:          a.Errors,
		Log:             a.Log,
		PublicURL:       a.Cfg.PublicURL.String(),
		Stats:           a.statsRecorder(),
		Metrics:         a.Obs,
		VisitorSecret:   visitor,
		Notifier:        a.secretNotifier(), // statsui+notify
		OnDelete:        a.onSecretDeleted,  // statsui+notify: the inbox forgets a purged secret
		RateLimitExempt: a.Cfg.RateLimitExempt,
		DefaultQuota:    func() int64 { return items.DefaultQuotaBytes.Get(a.Settings) },
	})
	a.Secrets.Register(a.Router)
	a.Secrets.RegisterJobs(a.Jobs)
	// The composer's Secret tab (items reads this hook at request time).
	a.Items.SetSecretComposer(func(r *http.Request) any { return a.Secrets.ComposerFor(r.Context(), auth.FromContext(r.Context())) })
	return nil
}
