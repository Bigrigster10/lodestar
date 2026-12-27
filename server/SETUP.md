# Lodestar community server: setup (free)

This small server powers Lodestar's Social tab: Steam sign-in, leaderboards, following, the activity feed
and public profile pages. It runs on Cloudflare's free plan. You need about 15 minutes, a Windows PC
with Node.js, a Cloudflare account and a Steam account. Nothing here asks for a credit card.

## 1. One-time setup

1. Make a free account at https://dash.cloudflare.com/sign-up
2. Install Node.js (the LTS version) from https://nodejs.org if you don't have it.
3. Open a terminal in this `server` folder (in File Explorer, click the address bar, type `cmd`, press Enter) and run:

   ```
   npm install
   npx wrangler login
   ```

   `wrangler login` opens your browser so you can allow it to use your Cloudflare account.

4. Create the database:

   ```
   npx wrangler d1 create lodestar
   ```

   It prints a `database_id`. Open `wrangler.toml` in Notepad and paste it in place of
   `PASTE-YOUR-DATABASE-ID-HERE`.

5. Create the tables:

   ```
   npx wrangler d1 execute lodestar --remote --file=schema.sql
   ```

6. Put the server online:

   ```
   npx wrangler deploy
   ```

   It prints your server's address, like `https://lodestar-community.yourname.workers.dev`. Keep it.

## 2. Keys

**Steam (required).** Go to https://steamcommunity.com/dev/apikey. For the domain, enter your server's
address without `https://` (for example `lodestar-community.yourname.workers.dev`). Copy the key, then run:

```
npx wrangler secret put STEAM_KEY
```

and paste the key when asked. (Steam only gives keys to accounts that have spent at least $5 on Steam.)

**RetroAchievements (optional).** To let players add their RA progress: on retroachievements.org open
Settings, copy your Web API Key, then run `npx wrangler secret put RA_KEY` and paste it.

**Admin key (optional).** For removing someone who abuses the leaderboards. Make up a long random
password and run `npx wrangler secret put ADMIN_KEY`.

**Contact.** Open `wrangler.toml`, put an email or Discord invite in `OWNER_CONTACT` (it's shown on the
privacy page), then run `npx wrangler deploy` again.

Check it works: open `https://YOUR-ADDRESS/health` in a browser. It should say `"steam":true`.

## 3. Marketing features (all optional, all free)

**Your public pages.** After deploying, your server address is also Lodestar's website:
`/` is a landing page with a download button, `/game/steam/<appid>` pages are public leaderboards
that Google can find, `/u/<code>` are profiles and `/c/<code>` are challenge links players share.
Open `wrangler.toml` and fill in:

- `PUBLIC_URL`: your server address (needed for the weekly highlights).
- `DOWNLOAD_URL`: where people download Lodestar (your GitHub Releases or itch.io page). Every page shows a
  "Get Lodestar" button pointing here. Without it, the buttons are hidden.
- `DISCORD_INVITE`: an invite link to your Discord server (optional).

Run `npx wrangler deploy` again after editing. To help Google find the game pages, add your address in
Google Search Console (free) and submit `https://YOUR-ADDRESS/sitemap.xml`.

**Weekly highlights** (top hunters, new 100%s, busiest games) post themselves every Friday:

- *To Discord:* in your Discord server open Server Settings, then Integrations, then Webhooks, then New
  Webhook. Pick the channel, copy the webhook URL, and run `npx wrangler secret put DISCORD_WEBHOOK`.
- *To Bluesky:* make an account for Lodestar, then in Bluesky open Settings, then Privacy and security, then
  App passwords, and create one. Put your handle in `BSKY_HANDLE` in `wrangler.toml`, and run
  `npx wrangler secret put BSKY_APP_PASSWORD` with the app password (never your real password).
- *Preview first:* this shows what would be posted, without posting:

  ```
  curl -X POST https://YOUR-ADDRESS/admin/highlights -H "x-admin-key: YOUR-ADMIN-KEY" -H "content-type: application/json" -d "{}"
  ```

  Send `-d "{\"dry\":false}"` to post right now.

Only public profiles appear in highlights and on public pages; the privacy page says so.

**Discord status in the app** ("Hades · 34 / 49 achievements · 69%" on players' Discord profiles, with a
"Get Lodestar" button):

1. Go to https://discord.com/developers/applications and press New Application. Name it **Lodestar**
   (players see this name).
2. Under Rich Presence, then Art Assets, upload `icon.png` from the Lodestar folder with the name `lodestar`.
3. Copy the Application ID (General Information page). Open `main.js`, find
   `const DISCORD_APP_ID = '';` and paste it between the quotes, then build again.

The "Get Lodestar" button on Discord links to your server address, so set `COMMUNITY_URL` too (next step).

## 4. Connect Lodestar

- **To try it now:** the Social tab only shows when Lodestar knows a server. Quit Lodestar, run
  `setx LODESTAR_COMMUNITY https://YOUR-ADDRESS` in a terminal, open Lodestar again, go to the Social tab and
  Sign in with Steam.
- **For the version you release:** open `main.js`, find `const COMMUNITY_URL = '';` near the community
  section, put your address between the quotes, and build again (`build.bat`). Everyone who downloads
  that build is connected automatically.

## Day-to-day

- **Update the server** after changing `src/index.js`: `npx wrangler deploy`
- **Ban someone** (they keep their local app, but vanish from boards and can't sign in):

  ```
  curl -X POST https://YOUR-ADDRESS/admin/ban -H "x-admin-key: YOUR-ADMIN-KEY" -H "content-type: application/json" -d "{\"code\":\"THEIR-FOLLOW-CODE\"}"
  ```

  Send `"banned": false` in the same way to undo it.
- **Usage** is on the Cloudflare dashboard under Workers & Pages and under D1.

## Free plan limits (and what happens if you hit them)

| Limit | Free amount | Roughly enough for |
|---|---|---|
| Server requests | 100,000 a day | a few thousand active players |
| Database reads | 5 million rows a day | plenty for a small/medium community |
| Database writes | 100,000 rows a day | first syncs are the heavy part (one row per game) |
| Database storage | 5 GB | hundreds of thousands of players |
| Steam Web API | 100,000 calls a day per key | the server stops itself at 90,000 and tells players to try after midnight UTC |

If you outgrow it, Cloudflare's Workers Paid plan is $5 a month. Nothing changes in the code.

## What the server stores

See `/privacy` on your server. In short: Steam ID, name, avatar, per-game achievement counts for Steam
(and linked RetroAchievements) games, who follows whom, 30 days of activity, and hashed sign-in tokens.
Never passwords, local/emulator games, or Xbox/PlayStation/Epic/GOG data.
