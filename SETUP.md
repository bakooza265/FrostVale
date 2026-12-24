# NovaVault: Easy Setup (plain English)

You will do 5 things. Total time: about 20 minutes. Everything here is free.

**What you need:** a GitHub account, a Neon account, a Vercel account, Node.js (get the "LTS" one from https://nodejs.org), and your Minecraft server's panel (Pterodactyl).

---

## Part 1: Make the database (Neon)

1. Go to https://neon.com and sign up. Click **Create project**. Name it anything. Pick **AWS US East** if you are not sure.
2. On the project page click **Connect**.
3. Find the switch called **Connection pooling** and turn it **OFF**.
4. You will see a long link that starts with `postgresql://`. Click the copy button. **Keep this tab open.**

## Part 2: Run the setup helper

1. Unzip this project anywhere.
2. **Windows:** double-click **`SETUP-WEBSITE.bat`**. (Mac/Linux: run `./SETUP-WEBSITE.sh`.)
3. When it asks for the database link, paste the link from Part 1 and press Enter.
4. When it asks for your website address, **just press Enter for now** (you don't have one yet).
5. Wait for it to say **DONE**. Leave this window open: it printed a long **secret**. You need it in Part 3 and Part 5.

The helper made your database tables and a `.env` file. You can run it again any time; it keeps your secret.

## Part 3: Put the website online (Vercel)

1. Make a new **private repository** on GitHub and upload this whole project into it. (**Do not upload** `node_modules` or `.env`. The project already has a `.gitignore` that skips them if you use Git or GitHub Desktop. If you upload by dragging files in the browser, upload everything except those two.)
2. Go to https://vercel.com and sign up with GitHub. Click **Add New > Project** and pick your repository.
3. **Very important:** click **Edit** next to **Root Directory** and choose **`web`**.
4. Under **Framework Preset** pick **Next.js** (it should already be selected).
5. Open **Environment Variables** and add these 3 (the helper printed them for you, "STEP A"):
   - `DATABASE_URL` = the Neon link
   - `NOVAVAULT_SERVER_SECRET` = the long secret
   - `SITE_URL` = leave it for now, we add it in a minute (put `https://example.com` so Vercel lets you continue)
6. Click **Deploy**. Wait for the confetti.
7. Vercel shows your website address, like `https://my-store.vercel.app`. Copy it.
8. In Vercel go to **Settings > Environment Variables**, change `SITE_URL` to your real address (no `/` at the end), then go to **Deployments**, click the three dots on the top one, and click **Redeploy**.
9. Open `https://YOUR-ADDRESS/api/health` in your browser. You want to see `"ok":true`.
   - If not, it tells you what is missing. Fix it and redeploy.

## Part 4: Build the plugin

You need **Java 25** (https://adoptium.net) and **Maven** (https://maven.apache.org/download.cgi). If you already built the plugin before, you can skip this and use that file, but build it again from this zip, because it has new messages.

1. Double-click **`BUILD-PLUGIN.bat`**.
2. When it says DONE, take `plugin\target\NovaVault-6.41.0.jar` and upload it to your server's **plugins** folder.
3. If it says BUILD FAILED, copy the red lines and send them to Realtotim.
4. Want the plugin **without** the extras (/daily, /tokens pay)? Use **`build-plugin-lite.bat`** instead; it makes `NovaVault-6.41.0-lite.jar`.

## Part 5: Connect the plugin to the website

**Easy way (one command):**
1. Put the jar in `plugins` and start the server once.
2. On your website open **Admin > Connect server**. It shows one command that starts with `nvsetup`.
3. Replace `YOUR-SECRET` with your secret (the page does not print it for safety; if you want it filled in, add `NOVAVAULT_SHOW_SECRET=on` in Vercel, redeploy, and remove it again later).
4. Paste the command in the server **console** (the panel's console, not the game chat).
5. Restart the server, then type **`/tokens admin test`**. It tells you in plain words if something is wrong.

**By hand (same result):**
1. Start your Minecraft server once, then stop it. This creates `plugins/NovaVault/config.yml`.
2. Open that file and change only these 3 lines:
   ```
   api:
     url: "https://YOUR-ADDRESS"        <- your Vercel address, nothing after it
     server-name: "main"
     secret: "THE-LONG-SECRET"          <- the same one from Part 2
   ```
3. Start the server. In the console you should see **`NovaVault enabled`** and a bit later **`Connected to the website.`**
4. In the game, as an op, type **`/tokens admin status`**. It should say **connected**.

---

## Using it

1. Go to your website and click **Register**. Use your exact Minecraft name.
2. The website shows a code. In the game type: `/confirmt THE-CODE` (it starts with `ABXMCTSP-` unless you changed it in Admin > Site settings > General).
3. The website page switches to your account by itself. You are linked.
4. Play. 1 token per hour (AFK time doesn't count). Check with `/tokens`.
5. Spend tokens: `/tokens shop` in the game, or the **Shop** page on the website.

**Make yourself admin (once):** after you are linked, open a command window in the `web` folder and run:
`npm run admin:promote -- YourMinecraftName`
Then reload the website and you will see **Admin** in the top bar.

**Voting (optional):** install the **NuVotifier** plugin, add your server to vote lists (mc-servers sites ask for your Votifier key and port), then on the website go to **Admin > Voting** and fill in the tokens per vote and the vote links (`name | https://link`, one per line). Players type `/vote` (or `/votelink`) for clickable links, or `/votegui` for a menu. Details are in `web/content/dev-docs/plugin.md`.

**Website ranks from the game:** `/tokens admin webrank give Steve staff` (or `admin`, or any rank you make on **Admin > Web ranks**), `webrank remove Steve staff`, `webrank list`. They show as badges on profiles.

**More admins, from the game:** `/tokens admin addadmin Steve` (Steve must have registered and linked first). `/tokens admin admins` lists them.

**Shop items:** website > **Admin > Shop**. Add, edit, hide or delete categories and items, set price, stock, image link and the commands run on purchase (`{player}` is the buyer's name). An item with no commands can't be switched on.

**Look of the site:** **Admin > Appearance** (logo link, background image link, default theme). Everyone can pick a still theme from the Theme menu. **Admins** get every theme (animated ones too) on every page; other people get all themes only on the docs pages (`/dev/docs`). An admin can also set an animated theme as the **site default** (Admin > Appearance). Pictures can be uploaded (PNG, JPG, GIF, WebP, up to 1.5 MB; they are kept in your database) or given as an https link.

**Ranks:** `/tokens admin rank create vip &6[VIP]`, then `/tokens admin rank setcmd vip grant lp user {player} parent add vip` (swap in your permission plugin's command), then `/tokens admin rank give vip Steve`. Also visible under **Admin > Ranks**.

**Selling a rank:** make the rank first (above), then in **Admin > Shop** add an item, set **Type** to RANK and type the rank id (like `vip`) in the rank box. When bought, the player gets the rank and the rank's grant command runs. Someone who already has the rank can't buy it again. Leave the commands box empty if the rank's own grant command is enough.

**Staff ranks are already made** (after the database update): `helper`, `head-helper`, `mod`, `head-mod`, `staff`, `head-staff`, `admin`, `head-admin`, `dev`, `owner`, `founder`, `realtotim`, lowest to highest. They have colours but no commands yet, so give each one yours, for example `/tokens admin rank setcmd mod grant lp user {player} parent add mod` and `/tokens admin rank setcmd mod revoke lp user {player} parent remove mod`. Then `/tokens admin rank give mod Steve`. Change the order with `/tokens admin rank priority mod 35`, the look with `/tokens admin rank update mod <red>[Moderator]</red>`. A player with several ranks shows their highest one.

**Rank colours, gradients and animation:** the rank's look is MiniMessage: `<red>[Mod]`, `<gradient:#ff0000:#0000ff>[Dev]`, `<rainbow>[Owner]`, `<bold>`. Turn on movement with `/tokens admin rank animate owner on` (or the box on Admin > Ranks). On the website the colours slowly cycle; in game the colours move every fraction of a second in any plugin that re-reads the placeholder often (chat, tab and scoreboard plugins usually refresh every 1 to 5 ticks if you set them to).

**Link a rank to LuckPerms:** `/tokens admin rank lp mod mod` (rank `mod` to LuckPerms group `mod`; `none` to unlink). Giving the rank then runs `lp user <uuid> parent add mod` and removing it runs `lp user <uuid> parent remove mod`. The 12 staff ranks are already linked to groups with the same names, so create the groups once with `/lp creategroup helper`, `/lp creategroup head-helper` and so on. Shop ranks use the same link when bought.

**Rank in chat/tab/scoreboard:** with PlaceholderAPI use `%novavault_rank_colored%` (highest rank with its colours and animation) or `%novavault_rank%` (plain text). Both update when the player joins.

**Shop name in front of messages:** at the top of `config.yml` set `server-name: "MyServer"` and `store-name: "Shop"` (or "Store"). Every message then starts with `[MyServer Shop]`. Colours work, e.g. `server-name: "<gradient:gold:red>MyServer"`. `{server-name}` and `{store-name}` also work inside any message. The old `messages.prefix` is no longer used. Delivery message: `messages.reward-delivered`, default "Diamond Kit has been delivered! Enjoy!".

**Colours in chat:** edit `plugins/NovaVault/config.yml`. MiniMessage like `<gold>` or `<gradient:red:blue>` works, and so do `&6` codes.

**Quick test of the whole thing:** as an op type `/tokens admin give YourName 10`, then `/tokens`. You should see 10 more tokens. Then buy something from the shop.

---

## Events (Christmas, Halloween, Easter...)

An event is a time window with its own kind of token (for example "Pumpkin Tokens"). Items that belong to an event cost those tokens and can **only be seen and bought while the event is running**. Players get the tokens from **voucher codes** you hand out.

1. **Make the event.** Website: Admin > Events > New event. Or in game: `/tokens admin event create halloween 2026-10-25 2026-11-02 Pumpkin Tokens` (the end day counts as a whole day). **All times are UTC**, not your local time.
2. **Make event items.** Admin > Shop items: add an item and type the event id (`halloween`) in the "Event id" box. Its price is now in Pumpkin Tokens.
3. **Make voucher codes.** Admin > Events > open the event > "Make voucher codes", or `/tokens admin event voucher halloween 20 5` (20 codes worth 5 each). Codes look like `HALLOWEENV-ABCD-EFGH` and work **once**.
4. **Hand them out** however you like (hidden in the world, giveaways...). Players type `/redeem <code>` or use the website page **Events**. You can also give a player a paper voucher item they right-click: `/tokens admin event item halloween PlayerName 5`.
5. Players see their event tokens with `/tokens events`. Staff can add tokens directly: `/tokens admin event give halloween PlayerName 10`. Switch an event off any time with `/tokens admin event disable halloween`.

When the event ends, the event items vanish from the shop and vouchers stop working. Event tokens are kept in the database but cannot be spent.

**Luffy item:** the shop now comes with a "Gomu Gomu Straw Hat" (15 tokens, category Cosmetics). It gives a hay-block "hat" item, a big jump boost + slow falling for a minute, a title and a joke message to everyone. Edit it in Admin > Shop items. Its commands have not been tried on a real server, so test once and tweak if your server version rejects one.

**Firework:** when a purchase is delivered (and when a voucher is redeemed) a harmless firework goes off over the player. Turn it off in `config.yml` under `celebration:`.

## AFK: use another plugin's placeholder (optional)

By default NovaVault decides "AFK" itself (nothing done for 5 minutes). If you already have an AFK plugin, open the plugin's `config.yml` and set, under `earning: afk:`

    mode: placeholder              # novavault = own timer (default), placeholder = only your plugin, both = either one
    placeholder: "%essc_afk_status%"   # the placeholder your AFK plugin gives
    afk-values: ["y", "yes", "true"]  # answers that mean "is AFK" (any other answer = active)

Needs PlaceholderAPI. Stand AFK, then run `/tokens admin afk YourName`: it prints what `%essc_afk_status%`, `%essc_afk_duration%` and `%essc_afk_count%` answer and whether NovaVault counts you as AFK. If status says something other than `y`/`yes`/`true` when AFK, add that word to `afk-values`. In game, `/papi parse YourName %your_placeholder%` shows what the placeholder answers (if it says `y` when you are AFK, you're set). Then `/tokens admin reload` (or restart). This is plugin-only: nothing to change on the website. If the placeholder is wrong or PlaceholderAPI is missing, the plugin warns in the console and falls back to its own timer.

**Leaderboard without unregistered names:** Admin > Overview > Leaderboard > tick "Only list players who have a website account" > Save. Players who never registered on the site vanish from the website, the Discord embed and `/tokens top`. (Single players: `/tokens admin lb hide <name>`.)

**Tab icon (favicon):** Admin > Appearance > "Tab icon": upload a picture or paste an https link, then Save. Leave it empty for the default gold coin. Browsers cache icons, so press Ctrl+F5 if you still see the old one.

**Colours in names:** product and event names written like `<yellow>VIP` or `&eVIP` now show in colour in game messages ("has been delivered", "Bought ...") and in the admin purchase lists instead of printing `<yellow>`.

**Animated themes (admins everywhere, everybody else on the docs pages, or as the site default):** aurora, starfield, neon plus lava, matrix, sakura (petals), snow, synthwave, tide and candy. Pick the site-wide one in Admin > Appearance, or your own with the Theme button (admins). Players only get the still themes on normal pages, all themes on the docs pages. And the Discord embed only uses still ones. Animations stop automatically for visitors who turned on "reduce motion".

**Make your own themes (admins):** Admin > Themes. Give it an id and a name, pick six colours (page background, boxes, borders, text, quiet text, buttons/links) and optionally an animation: drifting colour clouds, slow colour wave, twinkling stars, falling snow, falling petals, rain, scrolling grid or pulsing glow, plus two colours for the animation. You can make up to 40. Still themes appear in everybody's Theme menu and work in the Discord embed (`?theme=c-yourid`). Animated ones can only be switched on by admins, but you can make one the default for everybody in Appearance. Text that is too close to the background colour is refused so the site stays readable.

**Everyone's own colours:** every visitor, logged in or not, can open Theme > "My own colours..." and pick six colours for themselves. Colours only (no animation), saved in their own browser, and unreadable text is fixed automatically.

**Home page:** animated hero (text slides in, shining "Spend.", spinning coin, floating sparks), a 3-step "How it works", and a leaderboard that slides in. It uses the colours of whichever theme is active. A red "live" banner appears while an event is running. Visitors with "reduce motion" turned on see it without movement.

**Site templates:** Admin > Appearance > "Site template". Three presets: *Plain token shop*, *Arrow Blitz × MC* and *Sky Dash Gens*. Each changes the home page wording (title, intro text, the three steps, button labels, the letter on the coin). Tick "Also set the site name and the starting theme" to change those too (Arrow Blitz: sunset theme, Sky Dash: ocean theme); you can still change them in the Appearance form afterwards. It never touches tokens, the shop or ranks.

## Top token holders: embed and placeholders

**Embed (Discord / web page):** Admin > Embed. Pick a theme, how many places, and whether hidden or banned players show, and it gives you the link to paste into Discord (it becomes a preview card) plus an iframe snippet, with a live preview. The link looks like `https://your-site/embed/leaderboard?theme=forest&limit=10`. Animated themes are never allowed in embeds.

**PlaceholderAPI** (needs PlaceholderAPI; refresh happens in the background, it never lags the server):

| Placeholder | Shows |
|---|---|
| `%novavault_top_1_name%` ... `%novavault_top_25_name%` | name of the player in that place |
| `%novavault_top_1_balance%` (or `_value`) | their token balance |
| `%novavault_balance%` / `%novavault_tokens_top%` / `%novavault_balance_formatted%` | the player's own tokens (`1234` / `1,234`) |

**Event placeholders** (for holograms, scoreboards, tab; `halloween` is your event id, and `%tokens_...%` works too if you kept the short name on):

| Placeholder | Shows |
|---|---|
| `%novavault_event_halloween_balance%` / `%novavault_event_halloween_top%` | the player's own Halloween tokens (a plain number; `_top` is the same number, for AJLeaderboards) |
| `%novavault_event_halloween_tokenname%` | e.g. `Pumpkin Tokens` |
| `%novavault_event_halloween_name%` | e.g. `Halloween` |
| `%novavault_event_halloween_active%` | `true` while it is running, otherwise `false` |
| `%novavault_event_halloween_timeleft%` | e.g. `2d 3h`, `5h 12m`, `<1m`; empty when it is not running |
| `%novavault_event_halloween_top_1_name%` / `..._top_1_balance%` | top event token holders (places 1 to 25; hidden and banned players left out) |

They refresh every 60 seconds (`placeholders.event-refresh-seconds`) and straight after a redeem or an event purchase, with one call for all online players. Ended or deleted events show an empty name and `false`. The event ids also tab-complete after `/papi parse me %novavault_event_`.

**Short names and tab-complete:** `%nv_...%`, `%ts_...%`, `%tokens_...%`, `%tokenstore_...%` and `%novav_...%` all work like `%novavault_...%` (list in `placeholders.aliases` in config.yml; remove names you do not want; `placeholders.extra-identifier` adds one more name; change it with a restart or `/plugman reload NovaVault`). `placeholders.autocomplete: true` suggests them while an admin types `/papi parse me %novavault_` and then Tab (set `false` to turn it off; applies after `/tokens admin reload`). It only helps people with `placeholderapi.admin` or `novavault.admin` and needs Paper.

Settings are under `placeholders:` in `config.yml` (list size, refresh time, what an empty place shows). The top list comes from the website, so players you hid or banned from the leaderboard are already left out.

**AJLeaderboards:** AJLeaderboards refuses any placeholder with "top" or "leaderboard" in its name, so use the plain-number names `novavault_tokens` (everybody's tokens) and `novavault_event_<event-id>_tokens` (event tokens, for example `novavault_event_halloween_tokens`). Steps: 1) Run `/tokens admin papi <player>`: it shows what each placeholder gives for an online player, and they must be plain numbers. 2) `/ajlb add novavault_tokens` (no % signs). 3) `/ajlb updateplayer novavault_tokens <player>` for someone, then `/ajlb list novavault_tokens` to see them. 4) `/ajlb updatealloffline novavault_tokens` to add everybody. AJLeaderboards only adds a player after they have joined at least once since the board was added, or when you run those update commands. The plugin answers for offline players from a list it loads from the website (`placeholders.balances-refresh-seconds`, default 120). The old names `%novavault_tokens_top%` and `_top` still work, but AJLeaderboards may reject them, so do not use those. **I cannot test this with the real AJLeaderboards.** If `/ajlb add` says the placeholder is invalid, or a board stays empty, send me the exact reply of `/tokens admin papi` and of `/ajlb add`.

**Closing the shop:** go to **Admin > Shop items**, find the box **Shop open / closed**, choose **Closed**, type a message (for example `Back at 6pm UTC`) and press Save. While closed, nobody can buy on the website or in the game, the shop page shows your message in red, and `/tokens shop` tells players the same message. Players keep earning tokens. Switch it back to **Open** when you are ready. The in-game text can be changed in `messages.shop-closed` in the plugin config.

**Green and red banners:** the website shows a green or red message at the top of a page after you save or buy something. These messages are signed with your `NOVAVAULT_SERVER_SECRET`, so nobody can make one up by typing `?ok=...` or `?e=...` in the address, and a copied link stops showing its message after 10 minutes. This needs `NOVAVAULT_SERVER_SECRET` to be set (in Vercel too); without it no banners are shown.

## When something does not work

First, always do these two checks:
- Open `https://YOUR-ADDRESS/api/health` in a browser.
- In the game type `/tokens admin status`.

| What you see | What it means / what to do |
|---|---|
| Console: `NovaVault is NOT running because config.yml needs attention` | It lists the exact lines to fix in config.yml. |
| `/api/health` says `serverSecretSet: false` | Add `NOVAVAULT_SERVER_SECRET` in Vercel, then Redeploy. |
| `/api/health` says `cannot connect` | `DATABASE_URL` in Vercel is wrong, or you didn't run Part 2. |
| Vercel error: `No Output Directory named "public"` | Set Framework Preset to **Next.js** and Root Directory to **web**, then Redeploy. |
| Console / in-game says `Server authentication failed: invalid signature` | Most often the website has no secret: in Vercel the variable must be called `NOVAVAULT_SERVER_SECRET` (the old name `TOKENSTORE_SERVER_SECRET` also works now). Add it, **Redeploy**, and make it identical to `api.secret` in the plugin config.yml. Then check `/api/health` says `serverSecretSet: true`. |
| Console says `invalid signature` or `401` | The secret in config.yml is different from the one in Vercel. Make them identical, and Redeploy Vercel if you changed it. |
| Console says `404` or "cannot be reached" | `api.url` is wrong. It must be only `https://your-address.vercel.app`. |
| Website forms say "Cross-site request blocked" | `SITE_URL` in Vercel doesn't match your address. Fix it and Redeploy. |
| First page load is slow | Neon was asleep. Normal on the free plan. |
| `/confirmt` says "not in online-mode" | You registered as Premium but the server is offline-mode. Register as Offline instead. |

**Updating an existing install:** upload the new project to GitHub (Vercel redeploys), then in the `web` folder run `npx prisma migrate deploy` once (9 new database updates: vote reward type, voting, ranks, pictures + rank items, leaderboard hide/ban, staff ranks, rank colours + LuckPerms, events + the Luffy hat, a longer settings column for custom themes). Replace the plugin jar and delete nothing else. Add the new lines from the new `config.yml` messages, or delete the old `config.yml` to get a fresh one (then re-enter the secret).

**Shop buy doesn't give the item?** Look at the server console right after buying: it prints `Delivering '...'` and the result. Common cause was an old website build returning 404 for the delivery check; redeploy the new one. The player must be online, and the item must have commands.

**Plugin says it can't connect to the website?** In the game or console type `/tokens admin test`. It checks in two steps and says in plain English what is wrong:
- *Step 1 problem*: the address in `api.url` is wrong, or the website isn't online. On Vercel open **Deployments**: the newest one must say **Ready**. If it says **Error**, the site is not live (or an old broken version is), and the plugin can't connect no matter what the secret is.
- *Step 2 failed*: the secret doesn't match. Copy `NOVAVAULT_SERVER_SECRET` again with no spaces or quote marks, then **redeploy** (Vercel only reads it when it deploys).

**Vercel build says "Module not found: Can't resolve '../lib/...'"?** Some files didn't get uploaded to GitHub. Upload the whole `web` folder again from the newest zip (everything inside it, replacing what's there). The build now lists exactly which files are missing.

**PlugManX:** `/plugman reload NovaVault` (or unload, then load) works and also applies changes to `api.url`, `api.secret` and the timers, so no full restart is needed. Players with the shop or vote menu open get it closed during the reload.

**Discord leaderboard embed:** paste a link like this into Discord and it shows the top players with the theme's colour:
`https://YOUR-SITE.vercel.app/embed/leaderboard?theme=forest&show-hidden=false&show-leaderboard_banned-color=RED&show-hidden-lb-banned=false`
- `theme=` one of dark, light, midnight, ocean, forest, sunset. The animated (staff-only) themes are not allowed in embeds, they fall back to a normal theme.
- `limit=` how many rows (1 to 25, default 10).
- `show-hidden=true` also lists players you hid. Default false.
- `show-leaderboard_banned-color=RED` also lists players banned from the leaderboard, marked "(banned)" and coloured (RED, ORANGE, YELLOW, GREEN, AQUA, BLUE, PURPLE, PINK, GRAY, WHITE or a hex like `ff8800`). Or use `show-leaderboard_banned=true` for the default red. Default is not shown.
- `show-hidden-lb-banned=true` lists players that are both hidden and banned. Default false.
Discord can only show text from a link (it ignores colours inside the message), so the name colour is only visible when someone opens the link in a browser; Discord uses the theme colour for the stripe at the left and "(banned)" / "(hidden)" in the text.

**Hide or ban someone from the leaderboard (their tokens stay):** `/tokens admin lb hide Steve`, `unhide`, `ban`, `unban`. Hidden and banned players are left out of the website home page, `/tokens top` and the embed unless the embed link asks for them.

**Never share:** the secret, the database link, or any password. If you posted them anywhere, make new ones (in Neon reset the password; make a new secret by deleting the `NOVAVAULT_SERVER_SECRET` line in `web/.env` and running the helper again, then update Vercel and config.yml).

## What is not finished yet
- Voting needs the NuVotifier plugin and was tested with simulated votes, not with a real vote list.
- Uploaded pictures live in your Neon database, so lots of big pictures use up the free space (limit 300 pictures, 1.5 MB each).
- `/vote` may clash with another plugin's `/vote`. If so use `/novavault:vote`.
- The plugin has been tested on its own and against the website, but I could not run it inside a real Paper 26.3 server myself. If it fails to build or crashes, send me the red lines or the console text.

**Changing the built-in themes:** in Admin > Themes, the section **Built-in themes** lists every theme that comes with the site. Open one, change its six colours and press **Save colours**. Everybody using that theme sees your colours (the Discord embed too). **Restore original** puts the old colours back. The moving effects (snow, witch hat, eggs and so on) stay as they are.

**Voting on the website only:** in Admin > Voting, **Where can players vote?** is set to **Only on this website** by default. Players open the **Vote** page, press **Vote for the server** and get the tokens straight away (they must be signed in and have linked their Minecraft account). The cooldown (hours between rewards) is the same setting as before. `/vote` in the game then shows one clickable link to your website's Vote page. In this mode votes from vote-list sites (Votifier) are ignored, so no tokens come from them. Choose **Both** or **Only on vote-list sites** if you want those back. Honest note: a vote on your own site is not a real vote on a server list, so it will not move you up any list; and anyone with several accounts can collect tokens on each, so keep the reward small.

**Server address and live status:** in the Admin page, the box **Server address and live status** takes your Java address (for example `play.example.com`), and optionally a Bedrock address and Bedrock port (default 19132). The home page then shows a **Join the server** box with Copy buttons and, if you leave the checkbox on, whether each one is online and how many players are on. The website asks the server itself (at most once every 30 seconds), so no plugin is needed. Private addresses such as `192.168.x.x` are never contacted. Bedrock status needs UDP; if your website host blocks UDP it will say Offline even though players can join. Leave both address boxes empty to hide the section.

**News, change-log and announcements:** **Admin > News** has two parts. *Announcement banners* are short coloured bars at the top of every page (blue, amber or green; up to 3 shown, newest first); you can set an optional start and end time (UTC) or just switch them off by hand. *Posts* are the entries on the public **News** page (link in the top menu): choose **News** or **Change-log**, write a title and text (new lines are kept; `&6Gold`, `&#ff8800` and MiniMessage colours work, nothing else), tick **Pinned** to keep it on top, or untick **Published** to keep a draft only you can see. Needs the database update (new tables `posts` and `announcements`): run `npx prisma migrate deploy` once.

**If Admin > Uptime shows an error:** the page now says what is wrong instead of a blank screen. The usual reason is that the database update was not run after upgrading: run `npx prisma migrate deploy` once in the `web` folder (with your Neon `DATABASE_URL` set), then reload. Every admin page now shows a readable message with a **Try again** button if it fails.

**Discord page:** in **Admin** (the Overview tab) paste your permanent Discord invite into **Discord link**. Then `https://your-site/discord` sends visitors straight to it, and a **Discord** button appears in the top menu. Empty the box to turn it off.

**Profiles:** every linked player now has a public page at `https://your-site/u/TheirMinecraftName` (names on the home-page leaderboard link to it). It shows their avatar, banner, bio, ranks, tokens (not for players hidden or banned from the leaderboard), playtime and first/last seen. Players edit theirs in **Account > Your profile** (bio, avatar, banner, and a box to make the page private). Rules: everyone can upload a **still** avatar and banner (PNG, JPG or WebP; photos have their camera/location data stripped); **moving** pictures (GIF, animated WebP or PNG) are for **staff**: website admins, plus players holding the ranks you list in **Admin > Profiles: who may use moving pictures** (for example `moderator, helper`). If someone stops being staff, their moving picture is dropped. Pictures are checked from their bytes (not the file name) and stored in the database.

**Default avatar = their Minecraft skin:** with no own avatar, the profile (and the leaderboard head) shows the player's Minecraft skin. When a player joins, the plugin (5.8.0 or newer, `skins.push: true` in config.yml) sends the skin they wear. The website then picks: (1) a skin the player chose themselves on the Account page is never touched; (2) otherwise the skin **Mojang has for their UUID** (paid accounts; asked at most every 6 hours); (3) otherwise the skin **SkinsRestorer** gave them in game (offline-mode servers). Players who joined before the update get a skin the next time they join. Needs the database update (new table `profiles`): run `npx prisma migrate deploy`, or let the Vercel build do it. Check **Admin > Health**.

**Admin > Health (new):** shows which database the website is really connected to (host and name, never the password) and ticks off every table this version needs. If something says MISSING, your database update went to a different database than the website uses (a typical slip is running `npx prisma migrate deploy` on your PC where `DATABASE_URL` points to a local database, not Neon). Run it again with `DATABASE_URL` set to the address Health shows. From this version on, every Vercel build also runs the database updates by itself (it needs `DATABASE_URL` set in Vercel, which the site already needs); if that step fails the site still deploys and the build log says so. The Console page now shows the reason instead of just "The website did not answer".

**Message of the day and Bedrock connect button:** when the Java (or Bedrock) server answers, the Join box shows its message of the day in its real colours (old `§` codes, hex colours, and JSON text from the server are all understood; MiniMessage is understood if the server shows it as raw text). In the same Admin box you can type a message of the day to show when the server cannot be reached (`&6Gold`, `&#ff8800`, or `<gradient:red:blue>text</gradient>`). If a Bedrock address is set, a **Connect on Bedrock** button appears. Leave **Bedrock "Connect" button link** empty and it makes `minecraft://?addExternalServer=<address>|<address>:<port>` for you, or paste your own link (it must start with `minecraft://` or `https://`). Such links open Minecraft Bedrock on Windows, Android and iPhone/iPad; they do nothing on consoles. No database update is needed for this one.

**Main + backup server (ServerLink):** if you run two servers on the one website (for example the 6 GB main and the 3 GB backup), put the NovaVault jar (5.9.0 or newer) on **both**, with the **same** `api.url` and `api.secret` but a different `api.server-name` on each (for example `main` and `backup`). NovaVault then reads the `role:` of the ServerLink plugin by itself (`server-role: auto` in config.yml; you can also write `main` or `backup` yourself). What changes on the backup: its heartbeats are kept apart, so the Uptime page shows only the main server and never says "online" because the backup is up; and the website Console stays off there, so a command you type for the main server can never run on the backup (`console.on-backup: true` turns it on if you really want it). Playtime, tokens, purchases and ranks need nothing special: a player is on one server at a time, and a purchase is delivered on whichever server the player is on. Not tested on two real servers.

**New in 6.0.0 (plugin) / 5.0.0 (website) - updating:** upload the `web` folder, run `npx prisma migrate deploy` once (or let the Vercel build do it; two new migrations: `CODE` transaction type and `redeem_codes`), check **Admin > Health**, then replace the plugin jar with `NovaVault-6.0.0.jar` and run `/tokens admin reload`. The plugin `plugin.yml` no longer lists commands: they are created from `config.yml` when the server starts, so if you update the jar, **restart once** (not just reload).

- **Branding (Admin > Branding):** rename the currency ("tokens" becomes "coins"), server name, description, footer, hide menu items, add up to 6 extra links, switch off "Powered by NovaVault". Together with Admin > Appearance (name, logo, favicon, background, theme) the site can be handed to someone else without editing code.
- **Codes (Admin > Codes):** make redeem codes without an event; choose the main currency or an event's currency, amount, how many players may use it, expiry. Players use `/redeem CODE` or the box on their account page.
- **Profiles button and page:** `/profiles` lists linked players with a search box; it has its own menu button (hide it in Branding).
- **Really customisable commands:** in plugin `config.yml`, sections `commands`, `subcommands`, `admin-subcommands`, `permissions` and `custom-commands` (rename `/tokens`, aliases, cooldowns, permission nodes, your own commands that send messages, run console commands, open the shop/vote GUI or send a link). See `/dev/docs/commands`.
- **Skins fix:** every skin download was failing on newer Node versions (found and reproduced; fixed and tested). Turn on `skins.debug: true` in config.yml to see skin steps in the console.
- **Dev docs:** open `https://your-site/dev/docs`. They are not linked on the public pages (admins get a "Dev docs" link in the admin menu) and search engines are told not to index them.
- **Other platforms (`platforms/`):** Velocity, BungeeCord/Waterfall, Sponge, Fabric, Forge and NeoForge. **Not compiled or run anywhere** (I had no access to those APIs); the shared core behind them is tested. Read `platforms/README.md`.

**New in 6.0.1:** SkinsRestorer is now used on every platform (Velocity, BungeeCord/Waterfall, Sponge, Fabric, Forge, NeoForge), not only Paper: the skin SkinsRestorer has for the player is sent first, with retries, and `skins.debug: true` in the platform's `config.yml` logs each step. Replace the jar only; no database update. Tested only against a stand-in for SkinsRestorer's API, not the real plugin.

**New in 6.0.2 (bugfix):** the Gradle builds no longer demand one exact Java version (error "Cannot find a Java installation ... languageVersion=21"). They now build with whatever JDK you have installed (Java 21 or newer; Java 25 is fine) and compile for the right target themselves.

**New in 6.1.0 (plugin) / 5.1.0 (website): licenses.** The website now needs a license key, handed out by a license server you run (folder `DO-NOT_SEND/license-server/`, **for you only, never ship it to buyers**). Keys are made with a Discord slash command (`/license create`), with `make-license.bat` / `make-license.sh`, and a Discord webhook reports every key made, site activated or refused attempt. Read `license-server/README.md`.

- **To update your own site:** run `license-server/setup.bat https://your-license-server` first (it writes your public key into `web/src/services/license-config.ts`), start the license server, make yourself a key, upload `web`, then enter the key in **Admin > License** (or set `NOVAVAULT_LICENSE_KEY`). Until you do, public pages show "not available" and the plugin gets `LICENSE_REQUIRED`; the plugin keeps your playtime and sends it when the license works. No new database migration this time. The jar is optional (only a clearer console hint).
- Before you give the project to a buyer: run `license-server/setup` first (so your public key is inside), then run `make-release.bat` (or `./make-release.sh`) in the project folder. It refuses to run if the public key is missing, and makes a zip without the `license-server` folder, keys and secrets.
- Not verified: the real Discord side (registering the command, the endpoint check). Everything else ran against a real license server in the end-to-end test.
- Limits: source code can be edited by a determined buyer; this is a lock, not a vault.

**New in 6.16.0 (plugin) / 5.16.0 (website): version bump with the rest of the Donut project.** NovaVault already registers its own PlaceholderAPI expansion (`%novavault_...%`). Upload only the compiled jar to GitHub Releases if you like; see UPDATING.md in the project root folder.

**New in 6.15.0 (plugin) / 5.15.0 (website): the plugin folder moves with the rename, and the chat prefix is tested.** If you ran the plugin as TokenStore before, the first start as NovaVault copies the old `plugins/TokenStore` files into `plugins/NovaVault` (nothing is overwritten, the old folder stays). Not tested on a real server.

**New in 6.14.0 (plugin) / 5.14.0 (website): Site settings, one page per topic, and a grouped admin menu.**
- **Where:** Admin > **Site settings** (new, under the "Website" group of the admin menu, which is now split into three labelled rows: Shop & players, Website, Server & license). It opens a hub with five cards, each its own page:
  - **General:** **maintenance mode** (visitors see only your message; admins still see everything, with a red bar; the sign-in page stays open; the game server and the plugin API keep working) and **registration open/closed** with your own message (checked on the server, not just hidden on the page).
  - **Home page:** big title (up to 3 words), small line, tagline, both button labels, a welcome text box, and switches for the event banner, the server status, the "How it works" steps and the top list (3 to 25 players). Empty boxes keep the wording of your chosen template.
  - **Menu:** rename every top-menu entry, put them in order (smallest number first) and hide them. Hiding uses the same setting as Branding, so both pages always agree (hiding Profiles still hides the Profile shop).
  - **Page texts:** the heading and an optional intro text for the Shop, Vote, Events, News, Profiles, Sign in and Register pages.
  - **Your pages:** write your own pages (rules, FAQ ...) at `/p/address` with the same simple formatting as the docs (`## Heading`, `- list`, `**bold**`, `[text](https://link)`; HTML is never run). Drafts are only visible to admins; "Show in the top menu" adds a button.
- **Database:** one new table (`site_pages`, migration `20261214100000_site_pages`). Run the migration like the others (the setup script does it; or `npx prisma migrate deploy`). Nothing else changes: until you save something, the site looks exactly as before.
- **Tested:** every setting saves and validates (a unit test file with 11 tests), closed registration really refuses new accounts, broken stored values fall back to defaults, and in the real browser run: each page saved and shown to a visitor, menu rename/order/hide, drafts hidden from visitors, HTML in a page shown as plain text, maintenance mode (including that the plugin API keeps answering). **Not tested:** how it looks on a real phone, and Firefox/Safari.

**New in 6.13.0 (plugin) / 5.13.0 (website), and RealtotimAPI 5.6.4: animated menus (EXPERIMENTAL, off by default).**
- **What it does:** the in-game shop (`/tokens shop`) and `/votegui` appear with an effect (columns sweeping in from the left, rings from the middle, or rows from the top), and while the window is open the decoration glass panes keep changing colour (wave, rainbow or pulse). In the shop the balance item also pulses between a gold ingot and a gold block. `/votegui` gets one extra decoration row at the bottom.
- **How to switch it on:** in RealtotimAPI's `config.yml`, under `novavault:` there is now a block headed **EXPERIMENTAL FEATURES**. Set `experimental.animated-menus.enabled: true` (or `enabled`, `on`, `yes`), then run `/tokens admin reload`. Default is off, so nothing changes until you do. Every option (effect, speed, colours, shop/vote on or off, stop after N seconds) is explained in that file. Wrong values are replaced by safe ones and a warning is printed in the console.
- **Safety:** only glass panes are ever recoloured; products, categories and buttons never move and work as before. While a window is still appearing (under half a second) clicks are ignored, so nothing hidden can be bought. The purchase **confirm** window is never animated. The animation stops by itself when the window closes, another one opens, or the player leaves. If anything throws, the normal menu opens instead.
- **Existing servers:** your RealtotimAPI `config.yml` does not get the new block by itself. Copy it from the new file (the `experimental:` block inside `novavault:`), or delete the file once so it is recreated (copy your changed values back first). Without the block, animated menus simply stay off.
- **Tested:** the settings, the reveal order (every slot appears exactly once, for all window sizes and effects), the colour cycling, wrong-value fallback, and that the shipped config has it off, in the plugin's core tests; the whole plugin compiles against the real Paper API. **Not tested:** on a real server (how smooth it looks, how it behaves with many players, other inventory-GUI plugins), and other Minecraft versions than the API it was compiled against.

**New in 6.12.2 (plugin) / 5.12.2 (website), and RealtotimAPI 5.6.3: license-site setup wizard.**
- **Double-click `SETUP-LICENSE-SITE.bat`** (Windows) or run `./SETUP-LICENSE-SITE.sh`. It is the same kind of guided setup as `SETUP-WEBSITE`: it asks whether the license site goes on Vercel + Neon or on your own PC, asks for the site address, makes your signing keys and `.env`, asks for your **pooled Neon connection string** and tests it (a wrong or unreachable string is refused unless you say to use it anyway), can run the license tests, and then prints the exact next steps. The connection string is only written to `license-server/.env` (not shown again, not sent anywhere). Nothing is uploaded for you: you still deploy to Vercel yourself.
- Tested: the wizard run with typed answers (own PC, bad address rejected, bad string rejected, unreachable database reported, skipped steps). Not tested: a real Neon database through the wizard, and a real Vercel deploy from it.
- **RealtotimAPI 5.6.3** (the zip you sent) is now the one in `RealApi/RealtotimAPI/`: it adds the `donutcorereal:` section for your other plugin, and keeps NovaVault's `webrank` command and messages. NovaVault accepts it (range 5.6.1 to 5.99.99). If you already have a config.yml on the server, add the new section by hand or delete the file once so it is recreated (copy your changed values back first).

**New in 6.12.1 (plugin) / 5.12.1 (website): fix for "license server has no .env".**
- **The bug (my mistake):** the zips I gave you left out every file starting with `.env`, and that included the harmless template files `license-server/.env.example` and `web/.env.example`. `setup.bat` needs the template to make your `.env`, so it failed. Now both templates are in the zip (with empty values, no secrets), and I changed the zip rule so only your real `.env` files are left out.
- **Also:** `setup` no longer stops if the template is ever missing; it uses a short built-in one.
- **What to do:** unzip over your folder, then run `setup.bat https://your-license-site.vercel.app` again. It keeps an existing signing key and only makes `.env` if there isn't one. If you already made a `.env` by hand, nothing changes.
- Checked: ran setup in a clean copy with and without the template: both made a `.env` with a random admin token.

**New in 6.12.0 (plugin) / 5.12.0 (website): the profile shop, more badges, profile effects.**
- **Profile shop** (`/profile-shop`, link in the top menu and a **Profile shop** button on your own profile): players spend tokens on things that only change how their profile looks. **Badges** (10 to start: star, flame, crown, diamond...) and three kinds of **effects**: **name** (glow, frost, glitch, rainbow, neon sign, golden shimmer, inferno), **banner** (snowfall, party confetti, sparkles, ocean waves, embers, code rain, aurora) and **avatar frames** (gold, pulse, neon, rainbow, fire). Every card has a live preview. Players put items on or off from their collection: up to 6 badges, and one name effect, one banner and one frame at a time. Effects also show in the profile list.
- **Admin > Profile shop:** change prices, switch items off (owners keep them), or add your own badges (symbol + colour). Effects use the looks the site already has. An item can only be deleted when nobody owns it.
- **Earned badges (Achievements):** 16 badges on every profile that nobody can buy, worked out from real numbers: playtime hours, votes, purchases, days on the website, premium account, profile-shop collector, website rank. Locked ones show a progress bar.
- Prices are always read from the database when buying, and every purchase is one line in the token history (type PROFILE_SHOP), so it can't be charged twice. The effects are plain CSS and stop with the animations switch and for people who asked their device for less motion.
- **Database update needed:** run `npx prisma migrate deploy` once.
- Tested: new tests (buying, not enough tokens, switched-off items, equip rules, admin checks, achievements) and the browser test. I have not looked at the effects on real phones; the look is checked in a headless browser only.

**New in 6.11.0 (plugin) / 5.11.0 (website): website ranks (profile badges), your own docs pages, a fuller profile page.**
- **/tokens admin webrank give <player> <rank>** (also `remove`, and `list`): gives a **website rank**, the badge on a profile. `admin` is built in and makes the player a website admin (same as `addadmin`), `staff` is built in too, and you can make more (helper, builder...) on **Admin > Web ranks** (badge text with colours, priority, and "counts as staff" for moving profile pictures). The same page can also give or take a rank without the game. Needs the `novavault.admin.manage` permission, like `addadmin`. Tab-complete works (rank names fill in after you run `webrank list` once).
- **Docs access** (Admin > Docs access) now also lets you **write your own pages** (simple formatting: headings, lists, bold, code, links), each public or private. Built-in pages stay as before.
- **Profile page:** badges (website ranks, server ranks, Online now), plus cards for playtime place, purchases, votes, account type (premium/offline), first and last seen, and when they joined the website. The profile list shows each player's badges. "Purchases" counts delivered ones.
- **Database update needed:** run `npx prisma migrate deploy` once (new tables for website ranks and your pages).
- Tested: new tests for all of this (website ranks, your pages, the plugin API route, the command word) and the browser test. The in-game command itself is only unit-tested for its word and compiled against the real Paper API; not run on a real server.

**New in 6.10.3 (plugin) / 5.10.3 (website): admins see everything, players only the public docs.**
- **Admins:** every theme (animated and custom too) on **every** page, and every docs page.
- **Players and visitors:** the normal Theme menu has still themes only; on the docs pages they can use **all** themes. They can only open the docs pages an admin made public. A page that is not public looks like it does not exist (404).
- **Admin > Docs access:** tick the pages that everybody may read, then Save. Until you choose, only **Credits** is public (the rest, such as Deploy, Plugin and API signing, describe your setup). Admins see a "(private)" label next to unticked pages.
- This replaces 6.10.2 where admins lost the animated themes on normal pages.

**New in 6.10.2 (plugin) / 5.10.2 (website): all themes only on the docs.**
- The normal Theme menu now shows **only still themes, for everybody, admins too**. The docs pages (`/dev/docs`) are the one place that offers every theme (animated ones and custom ones included) to everyone.
- Admins can still set an animated theme as the **site default** in Admin > Appearance; that is a site setting, not a menu pick. If you liked picking animated themes for yourself in the normal menu, that is gone on purpose.
- A forged cookie for an animated theme still does nothing outside the docs.

**New in 6.10.1 (plugin) / 5.10.1 (website): every theme on the docs pages.**
- On `/dev/docs/...` the **Theme (all)** menu lists **every** theme, the animated ones and your custom themes too, and **anyone** can use them there (no login needed), so people can try how the docs (and the themes) look.
- It is kept in its own cookie that only the docs pages read. The rest of the site does not change, and animated themes stay admin-only there. **Use the site's theme** in the same menu puts the docs back to normal.
- Tested in the browser test; not looked at on real phones.

**New in 6.10.0 (plugin) / 5.10.0 (website): two new themes and a Credits page.**
- **neon-lights:** a still theme (dark, glowing cyan and pink). Everyone can pick it.
- **rainbow:** an animated theme (slow colour-changing accent, moving rainbow glow, rainbow line along the top). Like all animated themes it is in the Theme menu for admins on every page and for everybody on the docs pages (or set it as the site default), and it stops moving for visitors whose device asks for reduced motion. A colour-cycling **neon** theme already existed (admins only), so the new still one is named neon-lights.
- Both work in Admin > Themes (colours can be edited), in template packs and in the Discord leaderboard embed (still themes only).
- **Credits:** open `/dev/docs/credits` (the docs menu now has a Credits entry). Edit `web/content/dev-docs/credits.md` to add names.

**New in 6.9.2 (plugin) / 5.9.2 (website): every on/off option accepts words.**
- In `config.yml` (and the `novavault:` section in RealtotimAPI), every on/off option now takes **`enabled`** or **`disabled`** as well as `true`/`false`. Also understood: `on`/`off`, `yes`/`no`, `1`/`0`, in any capitals. A word it does not know (a typo) keeps the default for that option, so a typo never turns a feature on by accident.
- This covers all switches: commands (`enabled:`), AFK, AFK zones, the website console, skins, chat messages, celebration effects, rank links, journal fsync, placeholder autocomplete and the `/ts` aliases. Numbers and text options are unchanged.
- Some options already have a third value, for example `server-role: auto | main | backup`; those keep working as before.
- Tested: new core tests (128 pass, normal and lite). Not tested on a live server.

**New in 6.9.1 (plugin) / 5.9.1 (website): Sponge fixes and a verification pass.**
- **Fixed (Sponge adapter):** it used a class path that does not exist in SpongeAPI 12 (`RegisterCommandEvent` now comes from `...event.lifecycle`) and a method that does not exist on the disconnect event (now `profile()`). Both would have stopped the Sponge jar from building.
- **Checked against the real API source code** (downloaded from the projects' GitHub, compiled with javac, no errors in our files): the Paper part (Paper 26.3 API), RealtotimAPI, the Velocity adapter, the Sponge adapter, and the BungeeCord adapter (its few "errors" are Lombok-generated methods that I confirmed exist in the real source). A deliberately planted fake method was caught, so the check is real.
- **Checked against the official docs:** the Paper dependency line, `/tab player <name> tabprefix <value>`, `/lp user <user> parent add|remove <group>`, and `/papi parse <player|me|--null> <text>` (use `--null` from console).
- **Still NOT verified:** Fabric, Forge and NeoForge adapters (need Minecraft's own files, which I cannot download here); a real Maven build; running on a real server; how TAB, LuckPerms and PlaceholderAPI actually behave on your server; Firefox and Safari; how it looks on real phones.

**New in 6.9.0 (plugin) / 5.9.0 (website): /ts, /website, a version line, and rank automation.**
- **In game:** `/ts`, `/novavault` and `/store` now work exactly like `/tokens`. `/website` (or `/ts info`, `/ts about`, `/ts version`) shows the website address and, always as the last line, the NovaVault version. If another plugin already uses `ts`, `store` or `website`, set `commands.tokens.default-aliases: false` in the RealtotimAPI config, or rename them (`commands.website.name`). All the texts are under `messages:` (`about-title`, `about-site`, `about-commands`, `about-version`).
- **Rank automation (Admin > Ranks, top box):** when a rank is given or taken away (bought in the shop, or `/tokens admin rank give|remove`), the site now also adds the commands of the plugins you switch on, in this order: **LuckPerms, TAB, PlaceholderAPI, NovaVault (/ts)**. Each has a "given" box and a "taken away" box, one command per line, with placeholders `{player} {uuid} {rank} {display} {prefix} {lpGroup}`. A line that needs something the rank does not have is skipped for that rank. Each rank can have its own **TAB prefix** (empty = its display name). Below each rank you can see exactly what will run.
- **Defaults keep old behaviour:** only LuckPerms is on (the same `lp user <uuid> parent add|remove <group>` as before). TAB, PlaceholderAPI and NovaVault are off until you switch them on. TAB comes with `tab player {player} tabprefix {prefix}` / `tab player {player} tabprefix`; PlaceholderAPI and NovaVault start empty because I do not know a per-player rank command for PlaceholderAPI.
- **Bug fixed:** the default safety list blocked `lp` and `luckperms`, which also blocked the rank link, so buying a rank with a LuckPerms group would have failed with "Blocked by rewards.blocked-commands". New setting `rewards.allow-rank-links` (default true) lets through exactly `lp user <player> parent add|remove <group>` and nothing else of LuckPerms. Set it to false to block even that.
- Database: one new optional column (`ranks.tab_prefix`); the website applies it by itself on deploy like earlier migrations.
- Not verified: the TAB command syntax is from memory, and nothing here was run against real TAB, PlaceholderAPI or LuckPerms. The Paper layer (the new `/ts info` text and `/website`) was never compiled against the real Paper API.

**New in 6.8.0 (plugin) / 5.8.0 (website): template packs and more themes.** Website only; no plugin change and no database change.
- **Admin > Templates** (new): **make** your own home page template, **download** any template as a pack file (`.novavault-template.json`) to give to someone else, and **import/install** a pack someone gave you (upload the file or paste its text). Installed templates show up under Switch template and in Appearance.
- A pack carries the home page wording and, optionally, a theme (6 colours + one animation from the fixed list). Packs are plain data only: no CSS text, scripts, links or pictures. Installing one never replaces something you already have (a name clash gets a `-2` ending), installing the same pack again just updates it, and a pack with unreadable text colours is refused.
- Built-in animated themes are shared as their colours only (the moving effect is not part of a pack); themes you made yourself keep their animation.
- **Visitors:** Theme menu > My own colours now shows a short code (like `ts1-0b1020-131a33-...`) you can send to a friend, and a box to paste a friend's code.
- **8 new built-in themes:** graphite, mocha, rose, mint, nord, dracula, paper (light), lemonade (light). Admins can recolour them like the other built-ins. **4 new ready-made templates:** Survival SMP, PvP Arena, Skyblock, Cozy town.
- Not verified: I only tested this in Chromium and with automatic tests; I have not seen the new themes on a real screen, and packs from other sites are only as good as the checks above (they are strict, but nobody has tried to attack them).

**New in 6.7.1 (plugin) / 5.7.1 (website): works on more devices and browsers.** Website only.
- Phones and tablets: no sideways scrolling, bigger tap targets, no hover-only effects, inputs sized so iPhones don't zoom in, and the search bar no longer sticks to the top of small screens.
- Safari: added the `-webkit-` blur prefix. Browsers without `color-mix()` get plain colours; browsers without the `<dialog>` pop-up show the item in place instead of breaking.
- Real limit: the site's styling (Tailwind v4) needs reasonably modern browsers: Chrome/Edge 111+, Firefox 128+, Safari 16.4+ (about 2023 or newer). Older ones, including Internet Explorer, will not look right and I did not try to support them.
- Only tested in Chromium (desktop size and a 360px phone size). I could not run real Safari, Firefox, iPhone or Android here.

**New in 6.7.0 (plugin) / 5.7.0 (website): a livelier website shop.** Website only; no plugin change and no database change.
- **Search** (press `/` to jump to it, `Esc` clears), **sort** (price up/down, name), **category buttons**, an **"I can afford"** filter and **grid / list** view.
- **Favourites**: tap the heart on an item; a **Favourites** button shows only those. Saved in your own browser only.
- **Quick view**: a pop-up with the full item and a Buy button. Click outside or press `Esc` to close.
- **"How close am I"** bar on items you cannot afford yet (e.g. 40 / 120 tokens, 80 to go).
- **Animations**: cards slide in one after another, tilt and shine under the mouse, the heart pops, your balance counts up, the Buy button shows "Buying…", and a confetti burst plays after a purchase. The **✨ Animations** button turns all of it off (remembered), and it is automatically off for people whose device asks for reduced motion.
- Prices and what you get are still decided by the server; this is only the look and feel.
- Not verified: I could not view it on a phone or in every browser; the shop was only tested through the automatic browser test.

**New in 6.6.2 (plugin) / 5.6.2 (website), and RealtotimAPI 5.6.2:**

- **The guard rules are now in a hidden file you can edit.** `plugin/src/main/resources/realtotim-guard.properties` holds: the API plugin name and class, the accepted version range (`min-version`, `max-version`), the static methods that must exist (`required-methods`) and an optional list of approved API jar hashes (`allowed-sha256`). It stays **inside the plugin jar and is never copied to `plugins/NovaVault/`**, so server owners don't see it on install. To change a rule: edit the file, build the plugin again, ship the new jar. A wrong value makes NovaVault stay off and say what is wrong. (A jar is a zip file, so someone who opens it can see and edit the file: it is hidden, not secret.)
- The same file now also does the **method check and the jar-hash check** in NovaVault (the hash check only runs if you fill `allowed-sha256`; get a hash with `certutil -hashfile RealtotimAPI-5.6.2.jar SHA256` on Windows, and add each API release you allow).
- `RealApi/RealtotimAPI/examples/` has the same file plus the updated `RealtotimGuard.java`, which reads it from the jar of whichever plugin copies it; `RealApi/RealtotimAPI/README.md` explains it ("The hidden rules file").
- Update: rebuild and replace both jars. Not verified on a real server; the rules reader has tests, and the guard example was only compiled against stand-ins for the Bukkit classes.

**New in 6.6.1 (plugin) / 5.6.1 (website), and RealtotimAPI 5.6.1:**

- **RealtotimAPI now reports its version** (`RealtotimAPI.apiVersion()`), and **NovaVault checks it**: it only runs with RealtotimAPI **5.6.1 up to 5.99.99**. Older or newer, or a version it cannot read, and NovaVault stays off and says why. When you change the API in a way that could break plugins, raise its major number (6.x) and the plugins refuse to run until you update them.
- **New: `RealApi/RealtotimAPI/README.md` with a guide for future plugins** ("Guarded plugins"): a step-by-step checklist (written so a future project can follow it), what to test, how to choose min/max versions, and an honest list of what cannot be prevented. It comes with **`RealApi/RealtotimAPI/examples/RealtotimGuard.java`**: a copy-and-paste guard that disables a plugin if RealtotimAPI is missing, fake (wrong main class, missing class or methods), too old, too new, or (optionally) not an approved jar by SHA-256, and re-checks while the server runs.
- Update: rebuild and replace **both** jars (RealtotimAPI 5.6.1 first, then NovaVault 6.6.1); the website only changes its version number. Not verified: the guard and the API were compiled only against small stand-ins for the Bukkit classes, never on a real server.

**New in 6.6.0 (plugin) / 5.6.0 (website), and RealtotimAPI 5.6.0:**

- **NovaVault now takes its messages and settings from RealtotimAPI.** Open `plugins/RealtotimAPI/config.yml`: it has a `novavault:` section with everything that used to be in NovaVault's config (chat messages, earning, rewards, commands, permissions, custom commands, AFK zone...). NovaVault's own `plugins/NovaVault/config.yml` now holds only the website connection (`api:` url, server-name, secret). The `api:` part is never read from RealtotimAPI, so the secret can't leak into or be replaced from there.
- **NovaVault refuses to start** if RealtotimAPI is missing, is not the real one (no `dev.realtotim.api.RealtotimAPI` class), is outside the supported version range (5.6.1 to 5.99.99), or has no `novavault:` section. It says why in the console, and its commands then answer "not ready". This also closes the "empty plugin with the right name" trick: a stand-in has no settings to give. It is still not a lock against someone who copies your real jar or edits NovaVault itself; the website license is the real lock.
- **Reloading:** `/tokens admin reload` re-reads RealtotimAPI's config from disk and applies it (messages and commands right away; `earning.*` and `rewards.*` still need a restart). `/realtotimapi reload` (permission `realtotimapi.admin`, ops by default) reloads only RealtotimAPI's copy.
- **Moving your current settings over (do this once):** (1) Update RealtotimAPI: build `RealApi/RealtotimAPI/` (`mvn package`, now 5.6.4) and replace the old jar. (2) Start the server once so `plugins/RealtotimAPI/config.yml` is created. (3) Copy any values you had changed in your old NovaVault config.yml into the `novavault:` section there (same names; indent them two spaces under `novavault:`). (4) Keep only the `api:` block in `plugins/NovaVault/config.yml`; other old keys in that file are ignored now. (5) Restart. Until step 3 your own changes are not used; the defaults apply.
- Not verified: the Paper side (`NovaVaultPlugin` reading the settings, and RealtotimAPI itself) was only compiled/reviewed against small stand-ins for the Bukkit classes, never against the real Paper API or on a server. The link code and the default settings file have tests; the proxy and mod versions are unchanged and still use their own config.yml.

**New in 6.5.1 (plugin) / 5.5.1 (website):**

- **The Paper plugin now requires a plugin called `RealtotimAPI`** (`depend: [RealtotimAPI]` in `plugin.yml`). Put the RealtotimAPI jar in the same `plugins` folder; without it the server refuses to load NovaVault and says which plugin is missing. NovaVault then loads after RealtotimAPI. I do not have RealtotimAPI, so I did not use anything from it (NovaVault only needs it to be installed), and I could not test this on a server. This applies to both the normal and the lite jar. It is not added to the Velocity, Bungee, Sponge or mod versions; tell me if you want that too. To undo it, delete the `depend:` line in `plugin/src/main/resources/plugin.yml` and rebuild.

**New in 6.5.0 (plugin) / 5.5.0 (website):**

- **Better in-game shop menu** (`/tokens shop`; the menu already existed). Now: **pages** (previous/next arrows) when a category has more than 45 items; before, the list was cut off after 45. **Your token balance** sits in the bottom row (needs a linked account). Items you cannot afford yet say **"Not enough tokens yet"** in red instead of "Click to buy" (only for the main token; event items are checked by the website). You can still click them, and the website has the final say on prices, stock and balance. A Back button returns to the categories.
- Update: upload `web` (version number only, nothing else changed) and build the plugin again. Not tested on a real server: the menu code was never compiled against the real Paper API, only reviewed; the page maths has tests.

**New in 6.4.0 (plugin) / 5.4.0 (website):**

- **AFK zone (Paper plugin, off by default).** A place where players can stand idle and still earn tokens, but slower. Switch it on in the plugin `config.yml`: `earning.afk-zone.enabled: true`, then `/tokens admin reload`. Time inside a zone counts at `rate-percent` of normal speed (default 50 = half as fast), whether the player moves or not. So with the website set to 1 token per 30 minutes (Admin: seconds per token = 1800), normal play earns 1 token / 30 min and the zone 1 token / 60 min. Both numbers are yours to change; I did not change your website rate.
  - **Built-in zone** (`mode: builtin`): stand in one corner and type `/tokens admin afkzone pos1`, go to the opposite corner (different height too) and type `pos2`, then `/tokens admin afkzone create <name>`. Also `list` and `remove <name>`. Saved in `plugins/NovaVault/afkzones.tsv`.
  - **Third-party zone** (`mode: placeholder`): another plugin decides, through PlaceholderAPI. The default reads the WorldGuard region name (`%worldguard_region_name%`) and counts players in a region called `afk` (change `placeholder-values`). `mode: both` accepts either.
  - A proxy lobby set in `excluded-servers` still never earns, even if a zone exists there.
- Update: upload `web` (version number only, no database change) and build the plugin again. Not tested on a real server: the zone commands and the placeholder reading were never compiled against the real Paper API (only reviewed); the earning logic and the zone file are covered by tests. The WorldGuard placeholder name comes from memory of its PlaceholderAPI expansion; type `/papi parse me %worldguard_region_name%` while standing in the region to confirm what it returns on your server.

**New in 6.3.0 (plugin) / 5.3.0 (website):**

- **Velocity / BungeeCord: servers that do not earn.** On a proxy, the plugin now knows which backend server a player is on. In the shared `config.yml` (`earning:` section) list the servers where time must NOT earn tokens, for example your lobby: `excluded-servers: [lobby]`. While a player is there, their time counts like AFK time. They get a short notice when they enter and leave such a server (switch off with `server-notices: false`). Not tested on a real Velocity or Bungee proxy; the logic is tested, the proxy adapters were never compiled here.
- **Three extras (admin: Admin > Extras, each with its own switch):**
  - **/daily**: a daily reward with a streak. Day 1 gives the base amount, every extra day in a row adds the bonus, up to the streak limit; miss a day and it starts again. Days change at 00:00 UTC. On by default (1 token + 1 per streak day, up to 7 days; change it in Admin > Extras).
  - **/tokens pay <player> <amount>**: players send tokens to each other. **Off by default.** You set the smallest payment, a 24-hour limit per sender, and an optional fee (rounded down, removed from the game). Both players need a linked website account. Tokens have no real-money value, so do not allow selling them.
  - **Boost windows** ("double tokens weekend"): set a multiplier and a start and last day; playtime earns that many times more while it runs, and a banner shows on the website. Only playtime is boosted, and real playtime totals are not inflated.
- **Lite build (without the three extras):** double-click `build-plugin-lite.bat` (Linux: `./build-plugin-lite.sh`). You get `plugin/target/NovaVault-6.41.0-lite.jar`. The extras' code is not inside that jar; the website side stays and simply goes unused. Velocity support is in both builds. The normal `BUILD-PLUGIN.bat` build includes everything.
- **Update:** upload `web`, then in the `web` folder run `npx prisma migrate deploy` once (one new migration: two new transaction types and a daily-claims table). Then build the plugin again.
- **Not verified:** the Maven builds (the sandbox cannot download Maven plugins, so I checked the pom's XML and ran the core tests both with and without the extras' code, which is what the lite profile removes); the Paper commands (`/daily`, `/tokens pay`) were not compiled against the real Paper API, only reviewed; all proxy/mod adapters as before.

**New in 6.2.0 (plugin) / 5.2.0 (website):**

- **License site on Vercel + Neon (recommended).** `license-server` now runs as a website: a small admin web page to make/revoke keys, keys stored in a Neon database, hosted on Vercel; or run it yourself with a file or Neon. Steps: `license-server/README.md` (option A). The old Node-only way still works.
- **Maven instead of Gradle for the other platforms** (`platforms/`). Double-click `build-velocity.bat`, `build-bungee.bat`, `build-sponge.bat`, `build-fabric.bat`, `build-neoforge.bat` or `build-forge.bat` (Linux: `.sh`; `build-all` does everything). The builder finds your JDK, finds or downloads Maven, prepares Minecraft for the mod loaders, and leaves the jar in `platforms/dist`. See `platforms/README.md`. Not verified here: the real downloads and the six builds (I had no access to those sites); the builder's own logic is tested.
- Update: upload `web`; no database change. Nothing new for the plugin jar.

**Version numbers:** every update bumps both numbers: the plugin (`pom.xml`, now 6.41.0) and the website (`web/package.json`, now 5.41.0). A big change raises the first number, a new feature the middle one, a small fix the last one.

**Floating leaderboards (holograms):** a real board that floats in the world, with no placeholder plugin needed. Stand where you want it (it floats about one block above your feet) and run `/tokens admin holo create <name>` for the top token holders, or `/tokens admin holo create <name> halloween 5` for the top 5 of an event (use your event id; the last number is how many places, up to 25). `/tokens admin holo list`, `move <name>` (moves it to where you stand) and `remove <name>` manage them. It refreshes by itself every 30 seconds from the same list as the placeholders, and hidden or banned players are left out. The look (title, line format, empty places) is in the `hologram:` part of the plugin `config.yml`. Boards are saved in `plugins/NovaVault/holograms.tsv`. Needs the permission `novavault.admin.hologram` (ops have it). **Not tested on a real server:** I could only compile this against stand-ins for the Paper API, so please try it and tell me what you see.

**Skins on the leaderboard:** on the **Account** page every player has a **Your skin** box. They type either a paid Minecraft username (we fetch that account's skin from Mojang) or a link to a skin picture (`https://...` to a 64x64 PNG, the old 64x32 size also works), and press Save. Their head then shows next to their name in the home page leaderboard. This helps offline-mode players, who have no Mojang skin. We download the picture once, check it is really a skin PNG, and keep our own copy (so nobody can use a link to track visitors, and a link going bad does not break the page). If the original skin changes, the player presses Save again. A player can change it once every 30 seconds and can remove it. Nothing needs configuring except the database update (a new `skins` table: in the `web` folder run `npx prisma migrate deploy` once, with your DATABASE_URL, after uploading). **Not tested:** the Mojang lookup against the real Mojang servers (my test machine cannot reach them); it is tested with pretend answers. This does not change the skin players wear in the game, only the picture on the website.

**Uptime monitor (admins):** open **Admin > Uptime**. It shows, for each of these, whether it is online now, the percentage of time online over 24 hours, 7 days and 30 days, a stripe for the last 24 hours (one stripe per 5 minutes: green online, red offline, grey unknown) and a list of offline periods:
1. **The game server, from the plugin.** The plugin tells the website "I am alive" every minute (with the player count and TPS; change or switch off with `uptime.heartbeat-seconds` in the plugin `config.yml`). No report for 2.5 minutes counts as offline, which also means the website cannot see the server (for example if the server is down or cannot reach the website). This needs no setup beyond the new plugin jar.
2. **The public Java and Bedrock addresses**, if you filled in the server address on the Overview page. A website on Vercel cannot run a timer by itself, so the page shows a secret **check address**. Make a free monitor at UptimeRobot or cron-job.org that opens it every 1 to 5 minutes (the website never checks more often than every 20 seconds). **Check now** does the same by hand. Keep that address secret (it contains a key made from your `NOVAVAULT_SERVER_SECRET`; if you change the secret, the address changes).
Records are kept for 35 days, times are UTC. Needs the database update (a new `uptime_checks` table): run `npx prisma migrate deploy` once in the `web` folder. **Not tested:** the plugin's heartbeat on a real server (it is only compiled against stand-ins); the website side is tested.

**Voucher links:** in **Admin > Events**, every unused voucher code now has a copy-paste link like `https://your-site/events?ac=SEFMTE9XRUVOVi1BQkNELTEyMzQ` (the code, written in Base64URL). When a player opens it, the code is already filled in on the Events page; they press **Redeem** (it never redeems by itself, so a chat link preview cannot use up the code). A player who is not signed in must sign in first and then open the link again.

**Console (admins):** open **Admin > Console**. You see the server's log (a few seconds behind) and can type any console command, exactly as in your hosting panel (no slash needed; Up/Down arrows bring back old commands). It works like this: the plugin sends the log to the website and asks it for waiting commands (every 2 seconds while the Console page is open, every 20 seconds otherwise, so it costs almost nothing when nobody looks). Needs: the plugin jar 5.5.0 or newer and the database update (new tables `console_lines` and `console_commands`: run `npx prisma migrate deploy` once). Safety: only website admins can use it, each command is saved in the audit log with who ran it, a command that waited more than 2 minutes is dropped instead of run late, and the red **Switch commands off** button on the page (or `console.allow-commands: false` in the plugin's config.yml) makes it read-only. It does **not** replace your hosting panel: it cannot start a stopped server, and it needs the NovaVault plugin running. Anyone with a website admin account can run any command, so keep admin passwords strong.


## Premium (paid) players
Pick **Premium** when registering if you own the game. Mojang can only be checked by an online-mode server. If yours is not (cracked / Geyser servers), a Premium player is linked as **Offline** automatically and told so (same one-time `/confirmt` code). Behind an online-mode Velocity/BungeeCord proxy set `link.online-mode: true` in the plugin config.yml so they stay verified Premium. To refuse Premium players on offline servers instead, set the website environment variable `PREMIUM_FALLBACK=off`.


## Is a license needed?
Not by default: `LICENSE_REQUIRED` in `web/src/services/license-config.ts` is `false`, so the site and the plugin work without a license (Admin > License still lets you add one). In the copy you sell, set it to `true`. On your own Vercel site you can also set `NOVAVAULT_LICENSE_REQUIRED` to `1` or `0` without rebuilding.

## 6.25.0 / 5.25.0: license tools moved
- The license tools (`license-server`, `MAKE-LICENSE.bat/.sh`, `SETUP-LICENSE-SITE.bat/.sh`) now live in the folder **`DO-NOT_SEND/`**. Run them from inside that folder. Their old paths in these docs (`license-server/...`) mean `DO-NOT_SEND/license-server/...`.
- `make-release` leaves `DO-NOT_SEND` out of the buyer zip. Setup still writes your public key into `web/src/services/license-config.ts`.
- Added `placeholders.md` (all placeholders of the plugin) next to this file.
- Only the paths were changed; I did not re-run the license site tests after the move (the e2e script path was updated but not run).

## 6.26.0 / 5.26.0: easier setup
- Website: **Admin > Connect server** shows the one-line setup command (and the config.yml lines) for a Minecraft server. The secret is only printed when `NOVAVAULT_SHOW_SECRET=on` is set on the website (default off, because website admins are not always the people who own the hosting).
- Plugin: **`/nvsetup <website address> <secret> [server name]`** (console or op, permission `novavault.setup`) checks the values and writes them into `plugins/NovaVault/config.yml` (comments stay). It also works when NovaVault is not running yet because the config is still the example. Restart afterwards. If NovaVault cannot start because of the config, the console now prints this tip.
- Tested: the command's checking and file editing (6 core tests; 155 core tests pass), the website helper (vitest). Not tested: typing `/nvsetup` on a real server, and the new admin page in a browser.

## 6.26.1 / 5.26.1: Paper API 1.21.7
- The plugin now compiles against **Paper API 1.21.7** (`plugin/pom.xml`, `plugin/gradle.properties`) and `plugin.yml` says `api-version: '1.21'`. 1.21.7 is the first API with the Dialog menus used by the other Donut plugins, and it still runs on newer servers such as 26.3 (the build still needs Java 25).
- Checked: the plugin sources compile with no errors against the real Paper 1.21.7 API source code, 155 core tests pass. Not checked: a real Maven build, running it on a server.
- The mod/proxy adapters in `platforms/` are unchanged (they do not use the Paper API).

## 6.26.2 / 5.26.2: license site page now opens on Vercel
- **Cause found:** `license-server/vercel.json` used the rule `/:path*`. On Vercel that rule does **not** match the bare address `/`, so opening `https://your-license-site.vercel.app/` never reached the license page (the sub-pages like `/admin/list` did). Now there are two rules: one for `/` and one for everything else. **You must redeploy the license site** (push / `vercel --prod`) for this to take effect.
- Also fixed: if a setting is missing (`ADMIN_TOKEN`, `LICENSE_PRIVATE_KEY`, `DATABASE_URL`), `/` and `/admin` now open a page that says exactly what is missing and how to fix it, instead of a bare error text.
- Tested here: the Vercel function handler for `/`, `/admin`, `/health`, creating a license, with and without the settings; license tests 8 pass. **Not tested:** a real Vercel deploy (my sandbox cannot reach Vercel), so the rewrite fix follows Vercel's documented behaviour but is unproven on your project.
- Your message mentioned more errors ("1 with and 2 without license") but the error text was lost. Send the text and I will fix those too.

## 6.26.3 / 5.26.3: odd server names no longer stop the plugin
- You changed `api.server-name` (it used to be `main`) and linking failed. The plugin used to refuse to connect at all if the name had a space or any character except letters, numbers, `_` and `-`. Now it **cleans the name itself** (`My Server!` becomes `My-Server`) and prints a warning in the console showing the name it used.
- **What the name does:** it only labels this server in the website's Servers list. A new name shows up there as a new server. Linking (`/confirmt`), balances and tokens do **not** depend on it.
- I could not see your real error text, so this is my best guess, not a confirmed cause. If linking still fails, run `/tokens admin test` in the console and send me that output plus the red line you get after `/confirmt`. Other usual causes: the secret differs from `NOVAVAULT_SERVER_SECRET` on Vercel (then the console says "invalid signature"), the code expired, or the typed name is not the username used on the website.
- Tests: 156 core tests pass (1 new). Compile-checked against the real Paper 1.21.7 source below.

## 6.27.0 / 5.27.0: /confirmt and /tokens link
- **The linking command is now `/confirmt <code>`** (it was `/rconfirmt`). The old word `/rconfirmt` still works as an alias, so nothing breaks for players or old instructions. The website's link page, messages, docs and tests all say `/confirmt` now. In `config.yml` the command's section is still called `rconfirmt` (that is its id); if your config already says `name: rconfirmt` it keeps working and `/confirmt` is added next to it.
- **New: `/tokens link`** tells a player whether their Minecraft name is linked to a website account, and if not, the three steps to do it (register on the site with that exact name, copy the code, type `/confirmt <code>`). Handy for support. (Permission `novavault.use`, so every player has it.)
- You asked for "more stuff" without saying what, so `/tokens link` is my pick. Tell me what else you want.
- Checked: 158 core tests (normal and lite), 348 website tests, TypeScript clean, plugin compiles against the real Paper 1.21.7 source. Not run: a real server, `next build`.

## 6.28.0 / 5.28.0: change how link codes start
- **Admin > Site settings > General > "Link code start"**: the word every `/confirmt` code starts with (it was fixed to `ABXMCTSP`). Use 2 to 12 letters or digits, e.g. `NOVA` gives codes like `NOVA-7K3Q-9XMD-2WPF`. Leave it empty to go back to `ABXMCTSP`. It is made upper case and saved with the other General settings.
- Codes already shown on screen keep working until they expire (15 minutes). The old default start `ABXMCTSP` is always accepted too.
- The plugin does not care what the code starts with: its usage message now says "copy the code from the website".
- Checked: 350 website tests (2 new), 158 core tests, TypeScript clean. Not checked: clicking through the admin page in a browser, a real `next build`.

## 6.29.0 / 5.29.0: TAB, PlaceholderAPI and LuckPerms
- **config.yml > `integrations:`** `on-link` is a list of console commands run right after a player links with `/confirmt`. `{player}`, `{uuid}` and any `%placeholder%` (needs PlaceholderAPI) work in them. Example: `- "lp user {player} parent add linked"` then `- "tab reload"`. Leave `[]` to do nothing.
- **New placeholders** (cache only, so TAB can call them every tick): `%novavault_linked%` (yes/no), `%novavault_linked_tag%` (your `linked-tag` / `unlinked-tag` text), `%novavault_rank_plain%`. The existing `%novavault_balance%`, `%novavault_rank_colored%` etc. already work in TAB.
- `LuckPerms` and `TAB` are now soft-depends so they load before NovaVault. The website's rank-purchase hooks (which already run LuckPerms/TAB commands) are unchanged.
- Checked: plugin compiles vs Paper 1.21.7 source. NOT tested on a real server with LuckPerms/TAB.

## 6.30.0 / 5.30.0: /tokens placeholders
- **`/tokens placeholders`** (also `/tokens pl` or `/tokens papi`; works with any of the plugin's command names, e.g. `/ts pl`) lists every `%novavault_...%` placeholder with a short description. With PlaceholderAPI installed it also shows your own current value next to each one. Permission: `novavault.use` (everyone). The word can be renamed under `subcommands` in the commands config like the other words.
- Ideas I did not build yet (tell me which): a `/tokens daily` reward, a top-10 hologram preset, a Discord webhook on big purchases, a `%novavault_next_rank%` placeholder.
- Checked: compiles vs Paper 1.21.7 source; core tests. Not run on a real server.

## 6.31.0 / 5.31.0: /dailyt and /tokens daily
- The daily reward command is now **`/dailyt`**. The old `/daily` still works as an alias (both are always there, even if your config still says `name: daily`). You can also type **`/tokens daily`** (or `/ts daily`). Same reward, same streak, same permission `novavault.daily`; the website still decides the amount.
- Not in the lite build (it has no extras), same as before.
- Checked: 159 core tests (normal and lite), compiles vs Paper 1.21.7 source. Not run on a real server.

## 6.32.0 / 5.32.0: New Year themes, anti inspect, premade shop packs
- **Two New Year themes:** `newyear` (still: midnight navy with gold) and `newyear-fireworks` (animated fireworks and confetti; admins can pick animated themes, visitors get the still ones). Pick them under Admin > Appearance or the Theme menu. Animation stops for visitors who set "reduce motion".
- **Anti inspect** (Admin > Site settings > General, off by default): blocks right click, F12, Ctrl+Shift+I/J/C, Ctrl+U and Ctrl+S, and blurs the page while developer tools are docked open. Works in Chrome/Edge/Brave/Opera, Firefox and Safari. Admins never get it. **It is a deterrent only**: anyone can still read what their browser receives (for example by opening the tools in a separate window, or with curl). Real protection is that prices, commands and rewards are decided on the server, which they already are.
- **Premade shop packs** (Admin > Shop > Premade packs): starter kits, crate keys, perks, cosmetics, New Year specials and bulk resources (about 33 items). Everything arrives **switched off** (categories and items), so nothing is on sale until you read the commands, set your prices and switch items on. Adding one twice changes nothing. The commands are examples (vanilla `give`, LuckPerms, a crates and a trails plugin): change them to match your server.
- Checked: 354 website tests (4 new), TypeScript clean. Not checked: how the animation or anti inspect look and behave in real browsers, `next build`.

## 6.33.0 / 5.33.0: cat themes and two more premade packs
- **Four cat themes**, each as a still and an animated pair: `tabby` (warm orange and brown, still) / `tabby-paws` (paw prints walking up the page), and `midnight-cat` (dark with green accents, still) / `midnight-cat-eyes` (pairs of glowing eyes blinking in the dark). They are my own designs. I did not make a Nyan Cat theme, because that is an existing character; and I was not sure what "norm cat" is, so I made the second cat theme a plain night-cat one. Tell me what you meant and I will adjust. As before, visitors can pick still themes, admins can pick all, and animations stop for "reduce motion".
- **Two more premade shop packs** (everything switched off): Pets and cats, PvP gear. There are now 8 premade packs.
- Checked: 355 website tests, TypeScript clean. Not looked at in real browsers.

## 6.34.0 / 5.34.0: ads and an ad-blocker message, only on the pages you list
- **Admin > Site settings > General > "Ads and ad blockers".** A list of pages (default: only `/vote`). On those pages, and nowhere else: your ad code is shown (in a sandboxed frame, so it can not read cookies or touch the site), and, if you tick the box, visitors whose ad blocker hides a bait element get a "please turn off your ad blocker" message that goes away by itself once they do.
- **Admins never see the message.** Admin, login, register and api pages can not be added to the list, so you can never lock yourself out. Add `/news` or any other page to the list when you want ads there too.
- Off until you tick the box and paste ad code. **Honest limit:** the message is a nudge, not a lock; a determined visitor can get around it. Some blockers may also not hide my bait element at all, so a few blocked visitors will get through. Not tried with a real ad network or real blockers.
- Checked: 359 website tests (4 new), TypeScript clean.

## 6.35.0 / 5.35.0: smoother look and a back-to-top button
- Pages fade in; cards lift a little and get an accent border when you hover them (on devices that can hover); menu links get an underline that slides in; clear keyboard focus rings; input boxes glow softly in the accent colour; thin scrollbars and accent-coloured text selection; smooth scrolling.
- A small round **back-to-top** button appears after you scroll down.
- All of it follows the theme colours, and every animation is switched off for visitors who set "reduce motion".
- Checked: TypeScript, website tests. Not looked at in real browsers.

## 6.36.0 / 5.36.0: Settings page, nicer profiles, more effects, badge tools
- **New /settings page** (link in the top bar when signed in). Everybody: turn **all animations off** and a **compact layout** (saved in two cookies, no account needed). Signed-in players: edit the profile text and public/private, and **show or hide the badges and effects they own** with one click.
- **Public profiles look better:** a soft fade on the banner, stat cards with an accent edge and an icon, a shimmering gold **Staff** tag, a pulsing green dot for "Online now", and badges that lift when you hover them.
- **More animated profile effects:** names `sparkle`, `wave`, `pulse`, `shadow`; banners `fireflies`, `rain`, `stars`, `hearts`; avatar frames `spin`, `aurora`, `electric`. They work in the profile shop like the old ones.
- **Badge tools (Admin > Profile shop > "Give, remove and set badges"):** **give** any item to a player (free, works even when the item is not for sale, optionally put it on their profile at once), **remove** it, or **set** the exact badges a player wears (up to 6, in the order you type the ids). Everything is written to the audit log.
- **Premade items (same page, "Add the premade items"):** 16 staff and special badges (Owner, Admin, Moderator, Helper, Builder, Developer, Designer, Trial staff, Founder, Supporter, Verified, Event winner, Bug hunter, Early bird, New Year 2027, OG) and one item for every name, banner and frame effect. All are added **not for sale**; give them out by hand or switch them on. Items you already have are never changed.
- Checked: 363 website tests (4 new), TypeScript clean. Not looked at in real browsers.

## 6.37.0 / 5.37.0: coloured closed-shop message, "Donut SMP Based Server" template, import by link, Fire TV
- **Closed-shop message now takes colours** (Admin > Shop > Shop open / closed, up to 400 characters). MiniMessage works (`<red>`, `<bold>`, `<gradient:#ff8800:#ffdd00>Back soon!</gradient>`, `<rainbow>`), so do hex codes (`<#ff5555>` or `&#ff5555`) and the old `&c` codes. The admin page shows a preview, the website shop banner and the in-game shop message show the colours. Error messages (for example a refused purchase) show the same text without colours.
- **New template "Donut SMP Based Server"** (Admin > Templates): wording for a Donut SMP style server (crate keys, ranks, cosmetics), orange "sunset" theme. Switch to it like any other template.
- **"Other (file or direct file link)"** is the last choice in the template list and opens the import box, which now also takes a **direct link** to a pack file (`https://.../name.novavault-template.json`) besides a file or pasted text. Links must be https, must point to a public address (nothing inside your own network), and the file must be small (40 KB). Plain data only, like every pack.
- **Fire TV / Fire Stick support (TV mode).** The site detects Fire TV (and many smart TVs) by itself and switches to bigger text, big buttons, a thick white focus frame you can follow with the remote's arrow keys and OK, and no heavy animations (a Fire Stick is slow). Force it on or off in **Settings > TV mode**. Anti inspect is skipped on TVs. Not tested on a real Fire TV: the detection is tested, the look is not.
- Checked: website tests and TypeScript, core tests. Not looked at in a real browser or on a real Fire TV.

## DonutCrates 1.6.0 (separate plugin)
- **9 new default crates:** Vote, Money, Farmer, Builder, Miner, Warrior, Nether, Party and Pet (14 in total with the first five). They are written once on the first start of this version: crates you edited or deleted are never touched or brought back. Edit them with `/dcrates edit` (the in-game editor with chests and dialogs, which was already there: pick a crate, change name, icon, key, opening animation, rewards, chances and commands).
- Compile-checked only against Paper 1.21.7; not run on a server.

## 6.38.0 / 5.38.0: colours everywhere, and colour codes no longer use up the character limit
- **Every text an admin writes for players takes MiniMessage, hex and &-codes:** closed-shop message, maintenance and "registration closed" messages, the welcome text and other home page texts, announcements, news and change-log posts, shop category names and descriptions, item names and descriptions, rank display names and website badges. In-game messages (config.yml `messages:`) already did.
- **Limits count only what the reader sees.** `<gradient:#ff0000:#0000ff>`, `<bold>`, `&#ff8800` and `&c` cost nothing, so a 64-character item name can have as many colour codes as you like. The error message tells you the visible count. A very large pile of tags (more than 8 times the limit) is still refused, to stop abuse.
- **Needs the database update:** this version includes a migration (`20261222140000_rich_text_room`) that widens the columns holding these texts. It runs by itself with the normal deploy (`prisma migrate deploy`, which the build already does). It only makes columns wider, nothing is lost.
- Checked: 371 website tests (4 new), TypeScript clean. Not run against your real Neon database: please deploy to a preview first if you want to be careful.

## 6.39.0 / 5.39.0: admin-made accounts, colour-name permission, local preview
- **Colours in names are now blocked for players** (`<red>`, `&c`, `&#ff8800`, `§`). An admin can allow them for one person: Admin > Web ranks > "Colours in names". Allowed names show in colour on the profile page.
- **Admins can make tester / staff / admin accounts** without the normal sign-up:
  - On the website: Admin > Web ranks > "Make a tester, staff or admin account".
  - From a terminal (in `web/`): `npm run admin:register -- <websitename> <playername or *> <password> <password> [--pre-given-rank=<rank>] [--allow-colors] [--offline]`
  - `--pre-given-rank=admin` makes a full admin; any other value must be an existing web rank. Staff accounts never expire while waiting for the in-game link.
  - Player name `*` = unknown name: the first person to log in is asked for their Minecraft name (and account type), then gets the normal `/confirmt` code.
- **Migration** `20261222150000_staff_accounts` (adds 2 columns, widens `users.display_name` to 400 so colour codes fit; the 32-character limit counts visible characters only). Runs by itself on deploy.
- **LocalPreview/** (the 3rd zip): run the website on your own computer with a private throw-away database. See `LocalPreview/README.md`. Tested: database start, all migrations, demo accounts. NOT tested: the Windows `.bat`, the full `next dev` start via the launcher, first-time `npm install` on your machine.
- Tests: 376 web tests pass, type check clean. Not run: real Neon, Vercel, browsers.

## 6.39.1 / 5.39.1: local preview fix (UTF8 database)
- The local preview database was created with the Windows code page (WIN1252) and failed on the emoji in migration `profile_shop` (error P3018 / 22P05). It is now always created as UTF8, and an old preview database is rebuilt automatically (demo data only). Your real Neon database was never affected.
- Tested here: the preview database starts as UTF8 and all migrations apply. NOT tested on Windows itself.

## 6.39.2 / 5.39.2: hydration warning
- The console warning "A tree hydrated but some attributes of the server rendered HTML didn't match" (`<body className="vc-init">`) comes from a browser extension adding a class to the page. The site does not add it. `<body>` now ignores that difference, so the warning is gone.

## 6.39.3 / 5.39.3: credits page cleanup
- Removed the "Written with ..." credit line and the password-hashing details from the public Credits page and the docs. Build-failure messages now say "send them to Realtotim".

## 6.40.0 / 5.40.0: two token kinds (free-to-play and pay-to-win) and alerts
- **Admin > Two token kinds & alerts** (new page). Everything on it can be changed again any time.
- **Two token kinds:** off = the old single-token shop. On = a second currency (default name "P2W Tokens", rename it) for items paid with real money. Free-to-play tokens stay the normal earned tokens. Make an item cost the second kind by setting its **event id to `p2w`** in Admin > Shop items. Switching off hides those items; nothing is lost.
- **No payments on the site.** A player presses "Ask the staff for P2W Tokens" on the Events page, the staff get an alert, check the payment themselves and give the tokens by hand (Admin > Events > p2w > give tokens). Limit: 3 requests per hour per player.
- **Owner question** (first admin to open the admin area is asked once, answer changeable later): may real money buy gameplay advantages? Default and recommended: **cosmetics and perks only**. Then every item sold for p2w tokens must be ticked "Cosmetic / perk only" (your own statement, the site can't judge items). If you later switch to cosmetics only, items that are not ticked stop selling at once. Mojang's server rules do not allow selling gameplay advantages for real money; choosing "allow" is your decision.
- **Alerts:** each thing that needs a message to staff is listed with its own way: **Discord webhook**, **Discord bot** (bot token + channel id; the token is stored write-only and never shown again), **custom** (any https address that receives JSON; signed with `x-novavault-signature` = HMAC-SHA256 if you set a secret, so a bot in any language can listen), or off. Each has a "send a test" button. Right now one alert uses this: pay-to-win token requests. Future features that need a webhook or bot add one line in `services/notify.ts` (TOPICS) and show up here automatically. Alerts only connect to public https addresses, never to local/private ones, and can't ping @everyone.
- Migration `20261223150000_dual_tokens` adds `products.cosmetic_only`.
- Tested: 384 web tests including webhook/bot/custom sending (with a fake sender, not the real Discord), the owner rule changing later, and request limits. Not tested: real Discord messages.

## 6.40.1 / 5.40.1: request limit and biggest request are now settings
- Admin > Two token kinds & alerts: "Requests per player per hour" (1-20, was fixed at 3) and "Biggest amount in one request" (was fixed at 100000). Change them any time. The only thing still fixed is the event id `p2w`.

## 6.41.0 / 5.41.0: pay-to-win tokens no longer look like an event; several token kinds and events at once
- Pay-to-win items in the shop no longer say "<event> item. On sale until 2100-01-01". The Events page card says "Bought with real money. Ask the staff." instead of an end date.
- **More than one pay-to-win kind:** any event id that is `p2w` or starts with `p2w-` (for example `p2w-vip`, `p2w-gold`; create them in Admin > Events) is a pay-to-win token kind. Each has its own name, balance, request form (the alert names the kind) and follows the same owner rule and on/off switch. Normal events (halloween, easter...) can run at the same time as any of them; tested with three running together.
- For `p2w-*` events you add yourself the normal start/end dates still apply (needed by the event system), but players don't see them.
