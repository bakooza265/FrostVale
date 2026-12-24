# NovaVault

**New here? Open SETUP.md.** It is a plain-English, step-by-step guide.

Independent Minecraft token shop: Paper plugin + Next.js website/API + PostgreSQL.
Players earn Tokens from playtime and spend them in a website shop or an in-game GUI.

**Status: backend, Paper plugin and a first website (Next.js) are built.**
Website pages: home, register, login, link, account, shop, admin (earning rate, give/take/set, recent purchases, rewards needing review). Product/category editing in the admin panel is not built yet (use the seed or SQL).

What is tested: 115 backend tests on real PostgreSQL, 56 plugin-core tests, and an end-to-end run
(real plugin core -> real backend -> real PostgreSQL; `e2e/e2e.sh`).
What is NOT tested: the Paper layer inside a real Paper 26.3 server (it could not be compiled or run
where this was written) and the Maven/Gradle builds. See web/content/dev-docs/plugin.md.

Target server: Paper 26.3, Java 25. Web: Node 22+.

## Layout

    web/prisma/            schema.prisma, migrations/, seed.ts
    web/src/services/      tokens, playtime, purchases, rewards, settings, accounts
    web/src/lib/           db, errors, audit, password, validation, rate-limit,
                           server-auth (HMAC-signed plugin requests)
    web/src/services/      ...plus auth, sessions, authz, linking, link-codes
    web/scripts/           promote-admin.ts (first admin)
    web/tests/             vitest suite (runs against a real PostgreSQL)
    plugin/                Paper plugin: core/ (tested, no Bukkit) + plugin/ (thin Paper layer); pom.xml + build.gradle
    e2e/e2e.sh             plugin core against the real backend and database
    web/src/app/           Next.js pages, server actions, /api/server/[...route] (plugin API), /api/health
    e2e/web-e2e.sh         browser test: register -> link -> earn -> buy -> admin
    web/content/dev-docs/deploy.md         Neon + Vercel setup
    web/content/dev-docs/plugin.md         build, install, configure, troubleshoot
    web/content/dev-docs/api.md            the signed plugin API

## Run the tests

    cd web
    npm install
    # Use a Postgres you already have (superuser URL):
    TEST_DATABASE_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm test
    # ...or run `npm test` with nothing set to start a throw-away embedded PostgreSQL
    # (needs a non-root OS user).

## Set up a database

    cp .env.example .env            # set DATABASE_URL
    npx prisma migrate deploy       # applies prisma/migrations
    npx prisma db seed              # settings, categories, sample products (idempotent)

Money rules enforced in code AND by database CHECK constraints: balances never go negative,
prices and stock are never negative, stock_sold never exceeds stock_limit.

## Accounts, linking and security (Stage 2)

- Passwords: stored safely. Never logged, never returned. Login is by Minecraft
  username; wrong user and wrong password give the same error; 5 failures lock the account 15 min.
- Sessions: random 256-bit token in an HttpOnly, SameSite=Lax, Secure (`__Host-`) cookie; only
  its SHA-256 is stored. 7-day idle / 30-day absolute lifetime. State-changing requests need a
  same-site Origin AND the per-session CSRF token.
- Rate limits (PostgreSQL-backed, shared by all instances): registration, login (per IP and per
  user), password reset, code entry.
- **Ownership proof is done in-game with `/confirmt <code>` (codes start with ABXMCTSP- unless changed in the admin panel).** The plugin sends
  the player's UUID, name and whether the server is in online-mode, signed with the server secret.
  - Offline account: must be typed by the player with the registered username.
  - Premium account: additionally requires a server in online-mode (Mojang-authenticated UUIDs).
  - An unconfirmed registration holds its username for 60 minutes, then the name is released.
- Password reset has no email: the browser is shown a code, the real player confirms it in-game
  with their own UUID, then the browser sets the new password (all sessions are signed out).
- Plugin API requests are signed: HMAC-SHA256 over server name, method, path, timestamp, nonce
  and body hash; 60 s validity; each nonce usable once.
- First admin: `npm run admin:promote -- <minecraftUsername>` (user must be linked).
