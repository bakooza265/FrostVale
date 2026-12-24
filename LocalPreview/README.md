# NovaVault local preview (just for you to look around)

1. Install Node.js 20 or newer (https://nodejs.org) if you don't have it.
2. Double-click `START-PREVIEW.bat` (Windows) or run `./start-preview.sh` (Mac/Linux).
   First start takes a few minutes (downloads packages). Next starts are fast.
3. Open http://localhost:3000
   - Admin: `demoadmin` / `Preview-Admin-123!`
   - Player: `demoplayer` / `Preview-Player-123!`
4. Press Ctrl+C in the window to stop.

It uses its own private database in `LocalPreview/data` (delete that folder to start fresh).
It never touches your real Neon database, your server or Vercel, and uses its own random secret.
The Minecraft plugin is not connected here, so in-game things (linking with /confirmt, delivery) can't be tried.
Try the admin account tools here too: `cd ../web` then `npm run admin:register -- "Some Name" SomePlayer Pass123456789! Pass123456789! --pre-given-rank=admin`
(set DATABASE_URL to `postgresql://preview:preview@127.0.0.1:54339/novavault` while the preview is running).
