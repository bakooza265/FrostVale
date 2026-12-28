# Account linking: Discord, Google and custom

Players can link their website account with another account. They press **Link ...** in **Settings**, approve on the other site's own page, and come back. The website keeps only the other account's **id** and a **display name**. No e-mail, no password, and the one-time token is cancelled right away.

- One outside account can only be linked to **one** website account. Linking again with another account of the same kind replaces the old link. Players can **Unlink** any time.
- Each provider has its own switch in **Admin > Account linking**. **Google and Custom are off by default**; Discord keeps working if you already set it up with 6.47.0.
- Everything is optional. With nothing set up, players see nothing new.

Before you start: set `SITE_URL` on your host to your real website address (for example `https://shop.yourserver.net`). The providers send players back to that address, and the redirect address you paste into their pages must match **exactly**.

## Discord (about 3 minutes)

1. Open https://discord.com/developers/applications and press **New Application**.
2. **OAuth2** > **Redirects** > **Add Redirect**. Paste `https://YOUR-SITE/api/discord/callback`.
3. Copy the **Client ID**. Press **Reset Secret** and copy the **Client Secret**.
4. In **Admin > Account linking > Discord** paste both, tick **Turn on**, press **Save**.

## Google (about 6 minutes)

1. Open https://console.cloud.google.com and sign in. Use the project menu at the top, **New Project**, name it, **Create**.
2. Open **APIs & Services > OAuth consent screen** (Google may call it *Google Auth Platform*). Choose **External**, fill in the app name, your e-mail as support and developer contact, and save. If it asks for scopes add `openid` and `profile` (nothing else is needed).
3. While the app is in **Testing**, only the e-mails you add under **Test users** can sign in. Press **Publish app** when you want everybody to be able to. (Only basic profile scopes are used, so Google normally does not ask for a long review.)
4. Open **APIs & Services > Credentials > Create credentials > OAuth client ID**. Application type: **Web application**. Under **Authorized redirect URIs** press **Add URI** and paste `https://YOUR-SITE/api/oauth/callback/google`.
5. Press **Create**. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret**.
6. In **Admin > Account linking > Google** paste both, tick **Turn on**, press **Save**.

If Google says `redirect_uri_mismatch`, the address in step 4 is not exactly the one shown in Admin (check `https`, the `www.`, and that there is no slash at the end).

## Custom sign-in (any OAuth 2.0 service)

For any service that supports the standard *authorization code* sign-in (Twitch, GitHub, Microsoft, your own login server...). You need three links from that service's developer docs, all starting with `https://`:

| Box in Admin | What it is | Example |
| --- | --- | --- |
| Authorize link | where the player approves | `https://service.example/oauth/authorize` |
| Token link | where we trade the code for a token | `https://service.example/oauth/token` |
| User info link | returns who the player is (JSON) | `https://service.example/api/me` |

Then:

1. Create an app at that service and add the redirect `https://YOUR-SITE/api/oauth/callback/custom`.
2. In **Admin > Account linking > Custom** fill in **Button name** (shown to players, up to 24 characters), the three links, an optional **Scope**, and the field names in the user info answer: **Account id field** (for example `id` or `sub`) and **Display name field** (for example `name` or `login`). Use dots for nested fields: `data.user.id`.
3. Paste the Client ID and Secret, tick **Turn on**, **Save**.

Safety rules for the custom provider: only `https` links on the normal port, the address must resolve to a **public** address (never a private or local one), no redirects, answers over 64 KB are refused, 8 second limit. Only the account id (letters, numbers and `. _ @ : -`, up to 64 characters) and a cleaned display name are stored.

## Settings on your host (instead of Admin)

You can set the Client ID and Secret on the host. They win over the Admin boxes:

```
NOVAVAULT_DISCORD_CLIENT_ID=   NOVAVAULT_DISCORD_CLIENT_SECRET=
NOVAVAULT_GOOGLE_CLIENT_ID=    NOVAVAULT_GOOGLE_CLIENT_SECRET=
NOVAVAULT_CUSTOM_CLIENT_ID=    NOVAVAULT_CUSTOM_CLIENT_SECRET=
```

(The custom links and field names are always set in Admin.)

## How it stays safe

- Each click makes a random one-time value kept in a short cookie (10 minutes). The way back must carry the same value, so nobody can attach their account to yours with a link.
- The Client Secret is stored on the server and is never shown again.
- Linking, unlinking and changing the setup are written to the audit log.
- Linking is rate limited per player.

## If something goes wrong

| What you see | Usual reason |
| --- | --- |
| The Link button is missing | The provider is not switched on, or the Client ID/Secret is missing or looks wrong. |
| `redirect_uri_mismatch` / invalid redirect | The redirect address at the provider is not exactly the one shown in Admin. Check `SITE_URL`. |
| "did not accept the link" | The Client Secret is wrong or was reset. Paste a fresh one. |
| "already linked to another website account" | That outside account is linked to someone else. They must unlink it first. |
| Google: "Access blocked" | The app is in Testing and the player's e-mail is not under Test users. Add them or Publish the app. |
