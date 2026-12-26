# MCP server

snap can act as a [Model Context Protocol](https://modelcontextprotocol.io) server, so Claude and other agents can search, share, change and organize your items. It is off until an admin turns on **MCP server** in Admin › Settings (`mcp.enabled`).

The address is your server's URL with `/mcp`, e.g. `https://share.example.com/mcp`. Settings › Connected apps shows it.

## Connect Claude (web, desktop and mobile)

1. In Claude, open Settings › Connectors and add a custom connector with the address above.
2. Sign in to snap when Claude opens it, and pick what Claude may do.

It then works in the mobile apps too. Claude connects from Anthropic's servers, so yours must be reachable from the internet, including `/.well-known/oauth-*` and `/oauth/*`.

## Connect Claude Code

```sh
claude mcp add --transport http --scope user snap https://share.example.com/mcp
```

Then run `/mcp` in Claude Code and sign in. To use an API key instead, for example in CI:

```sh
claude mcp add --transport http snap https://share.example.com/mcp --header "Authorization: Bearer $SNAP_KEY"
```

## What it can do

Each tool does what one [API](api.md) route does, with the same scopes, limits and checks. An app only sees the tools its permissions allow.

| Tools | Scope |
|---|---|
| `whoami` | `account:read` |
| `search_items`, `get_item`, `read_text`, `get_stats` | `items:read` |
| `create_paste`, `create_link`, `create_upload_link`, `upload_small_file`, `update_item`, `update_text`, `set_tags` | `items:write` |
| `delete_items` | `items:delete` |
| `list_albums`, `get_album` | `albums:read` |
| `create_album`, `update_album`, `add_to_album`, `remove_from_album`, `delete_album` | `albums:write` |
| `list_secrets` | `secrets:read` |
| `create_secret`, `revoke_secret` | `secrets:write` |

- Tools find items by id or link, which needs `items:read`, and albums by id, link or title, which needs `albums:read`.
- **Uploads.** `create_upload_link` returns a URL that takes one file for 15 minutes ([api.md](api.md#upload-links-post-apiv1upload-links)); the agent sends the file with `curl`. An agent that can't make web requests to your server, such as a chat in the Claude app, can only send up to 512 KB with `upload_small_file`.
- **Deleting** can't be undone. The tools say so to the app, which may ask you first. What they delete is in the audit log as `mcp.delete`.
- **Secrets** made this way are encrypted by the server, and the agent sees the text. Make them in the browser if only the recipient may read them.

### Example: captures of a release

> Create an album "Release 1.2" on snap, upload everything in `captures/` to it, and give me the link.

Without an agent, `sp up --album "Release 1.2" captures/*` does the same ([cli.md](cli.md)).

## Permissions

The sign-in page shows the app's host and the scopes it asks for. Deleting and secrets start unticked, and the `admin` scope is never offered. Settings › Connected apps lists the apps with **Disconnect**, which works at once. Resetting your password, signing out everywhere and an admin disabling the account disconnect every app.

An app that has not been used for 60 days is disconnected.

Only apps from `claude.ai` can sign in by default. Admins add others in `mcp.client_hosts`. API keys work from any client.

## How sign-in works

snap is an OAuth 2.1 authorization server for this one resource:

- Apps identify themselves by the URL of their metadata document (Client ID Metadata Documents). There is no registration, and there are no client secrets. The document is fetched over https from public addresses only, without following redirects.
- PKCE with S256 is required. The redirect address must match the app's document exactly; for apps on your computer (`http://localhost` or `http://127.0.0.1`) the port may differ.
- Codes work once, within 2 minutes. Access tokens last 1 hour and work at `/mcp` only, never at `/api/`. Refresh tokens work once.
- A code or refresh token that is used twice disconnects the app. A refresh token sent again within 30 seconds counts as a retry, or as a second session of the same app, and gets tokens of its own.
- An app runs at most 4 tool calls at once; more wait. JSON-RPC batches are refused.
- Only hashes of codes and tokens are stored. Connecting and disconnecting are in the audit log as `oauth.connect` and `oauth.disconnect`.
