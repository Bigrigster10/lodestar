# Lodestar guide

Every feature in detail. New here? Start with the [README](README.md).

Four tools in one window, with a home menu to pick between them:
- **Add games to Steam:** choose a folder of PC games. Lodestar finds each game, gets its real artwork
  from SteamGridDB (cover, wide banner, background, logo and icon) and adds it to your Steam library as a
  non-Steam game. When it can't tell which game something is, it asks you to pick.
- **Achievements:** tracks achievements and trophies on every platform: local games, emulators, Steam,
  RetroAchievements, GOG, Xbox, PlayStation and Epic, with unlock popups, stats and optional leaderboards.
- **Library:** every game you own on every platform in one place, with covers, Play buttons and your progress.
  Games have the cover, banner, logo and icon Steam gives them, also when you have them from another store. To use
  another picture, open the game and choose **Change artwork**. Games in gray on the left aren't installed. Escape goes back.
- **Series:** 18 big game series. It knows everything your Library knows: installed games from anywhere, games you have
  but didn't install, and when you played them. Old DOS games start through DOSBox, if it's on your PC. The Xbox One games you added to Azimuth (Forza Horizon 2 and 3, Fast & Furious, Forza Motorsport 5 and 6) are found, too, and Play goes straight into each. Only for other ROMs and discs you add their folder in Setup and scan.

## Run it
- **Setup file:** double-click `Lodestar-Setup-<version>.exe`. It shows the privacy policy and a tick box for looking things up online, then installs. It needs no administrator. Uninstall it from Windows' installed apps; your data stays in `%APPDATA%\Lodestar`.
- **Installed:** the Lodestar shortcut on your desktop or in the Start menu.
- **From source:** double-click `start.bat` (needs Node.js LTS; the first run installs what it needs).
- **Build it yourself:** double-click `build.bat`. The app lands in `dist\win-unpacked\Lodestar.exe`. `npm run setup` makes the setup file `dist\Lodestar-Setup-<version>.exe`.
  To install that build (and refresh the desktop shortcut), double-click `install.bat`. If Lodestar is
  running, it waits until you've quit it from its tray icon (right-click, Quit).
- **Coming from Laurel or Achievement Manager?** Your settings, library and sign-ins are copied over the
  first time Lodestar starts. The old folder is left as it was. Data lives in `%APPDATA%\Lodestar`.
- **Coming from the first Lodestar (the Steam games adder on its own)?** Your SteamGridDB key, recent
  folders and the last add (so Undo still works) are brought over once. One key now serves both tools.

## Home menu
Opens first. Each card shows where you are: how many PC games are in your Steam library with the newest
covers, the last add, your average completion and latest unlock. Press **1** to **5**, click one, or drop
a folder or a game's .exe on the first card to start adding right away.
Settings, then **Start and window**, picks what opens first: the home menu, one of the tools, or wherever you
were last time.

## Keyboard
| Keys | Does |
|---|---|
| Ctrl+1 | Add to Steam |
| Ctrl+2 | Achievements |
| Ctrl+3 | Library |
| Ctrl+K | Quick search |
| Ctrl+4 | Series |
| Ctrl+5 | Store |
| Ctrl+Alt+J | Jump back in, from anywhere in Windows |
| F11 | Big picture mode |
| Ctrl+0 or Alt+Home | Home menu |
| Ctrl+, | Settings (Esc goes back) |
| 1 to 5 | On the home menu: open that tool |

## Add to Steam
1. **Choose a folder** (or drop one anywhere on the screen). Lodestar looks through it for games: one per
   folder, with the right .exe picked (installers, launchers for other stores, crash reporters and the
   like are skipped). A loose .exe can be added with **Add one game**.
2. Each game is matched on SteamGridDB. Sure matches are ticked and ready. **Not matched** games ask you
   to choose from a short list, or search by name. You can rename a game, pick a different .exe, and
   swap any artwork for another option.
3. **Add to Steam** writes the games into your Steam library with their artwork. Steam only notices new
   games when it starts, so if it's open Lodestar asks first, closes it, adds the games and starts it again.
   If something is open in Steam, Lodestar names it, because it closes along with Steam.

Good to know:
- Games already in Steam are recognized and start unticked. Adding one again updates its artwork
  instead of making a copy.
- Before each change, Lodestar saves a backup of Steam's game list (the last 15 are kept). **Undo**
  (on the finished screen, or Settings, then Add to Steam) takes the last add back out of Steam.
- More than one Steam account on this PC? The account picker is in the top bar on the Add to Steam
  screen, and in Settings.
- When artwork can't be fetched (no internet, SteamGridDB down, key not accepted), Lodestar says so on
  the game and in the summary. Nothing is guessed silently.
- While an add runs, the taskbar button shows its progress, and a Windows notice says when it's done if
  Lodestar isn't in front.

## Library

- **Three tabs:** Home, **For you** (rows of games you own that fit you: almost finished, hidden gems, because you played
  something) and **Browse** (your collections, genres and moods).
- **Each game once:** a game you have on Steam and on Xbox, for example, is one game in the lists, with all its copies
  under **Your copies** on its page. To see them separately, right-click the game and choose **Show copies separately**,
  or switch it off for all games in Settings, under **Your library**.
- **Spotlight:** the game you played last, a few picks, and one you've nearly finished. It moves on by itself; the
  pause button stops it.
- **Picked for you:** games you own and haven't played, chosen by the genres of what you play and finish, and by
  their Steam reviews. This is worked out on your PC. Right-click a game and choose **Don't recommend this** to
  leave it out.
- **What should I play?** picks a game at random: from everything, or only from games you've never played, have
  installed or have started. With filters on, **Pick one of these** chooses from what you see.
- **Filters** open beside your games: progress, play time, last played, how it's played, genres and every other tag,
  reviews (also hidden gems), achievements, release year, size on disk, your plan, favorites and notes, where it is,
  who made it, and its series. Each one shows how many games it leaves. The small minus (or a right-click) leaves
  those games out instead. For play time, achievements, reviews, years and sizes you can type your own range. Genres
  and ways to play can match all or any of your choices. **Find a filter** searches through all of them, and the row
  at the top has a few ideas to start from.
- **Sort by** also knows popularity and size on disk, and the arrow next to it turns the order around.
- **How long games take** is on a game's page: the story, the story with extras, and everything. **Length** is also a filter, and
  you can sort by it. Not every game has times. The data is from [IGDB.com](https://www.igdb.com/).
- **Collections:** right-click a game to add it to one. **Save as collection** keeps a set of filters, and that
  collection fills itself. **Change its filters** adjusts it later.
- **Quick search:** Ctrl+K, from anywhere. Initials work, too (gtav). Enter opens a game, Ctrl+Enter plays it.
- **Your stats:** hours, most played games and genres, and where your games are.
- **A game's page** has its description, screenshots, reviews and similar games you own.
- **Emulated games:** if you use ES-DE (EmulationStation Desktop Edition), its games are here too, sorted by console,
  with the pictures, videos and manuals it downloaded. Play starts them in the emulator ES-DE would use; pick another
  under **Runs with** on a game's page. They have their own **Consoles** shelf, and join the rest in search, recent
  games, favorites and collections. Lodestar changes nothing in ES-DE's folder, except when you use **Add ROMs**. If it isn't found by
  itself, or you don't want it, see Settings, Your library.
- **Switch games:** if you use Citron (or Eden, yuzu, Suyu or Sudachi), its games are here by themselves, from the
  folders you chose in it, with the time you played them there. Play starts them in it, full screen. Covers come from
  SteamGridDB, if you connected it. Updates and extra content aren't listed, and neither are games you installed inside
  of the emulator. Lodestar never changes its files.
- **Add ROMs** (in the Library next to "Consoles", in the quick search, and in Settings, Your library) puts game
  files where they belong. Drop or choose files, folders or archives, say which console they're for, and check the
  list. Discs of one game are kept together, archives are unpacked when the console needs it, and nothing is ever
  overwritten. You can copy or move, and undo it afterwards.
- **Hidden games** are under Filters, at the bottom.

Genres, reviews and screenshots come from Steam's store, so a game Steam doesn't sell has none.

## Game night

Finds games for the people you have. Open **Game night** in the Library, with quick search (Ctrl+K), or in big picture mode under **Find something**. Say how many you are and where you play:

- **Same couch:** everyone on this PC or TV. Your emulated games count, too.
- **Online:** everyone on their own PC, usually with their own copy.
- **Online, one copy:** only you need the game. Friends join over the internet with Steam's Remote Play Together.

You can also choose to play together or against each other, show only games on this PC, leave out emulated games, or let Lodestar pick one.

How many can play comes from the words on a game's Steam page, and not every page says it. Those games are listed under **These might**. If you know, press the people button on a game, or right-click it in the Library and choose **How many can play**.

## Your year in games

A look back at your year, in a few full screens: how many achievements you unlocked and in which months, your top games, your rarest achievements, the games you finished, when you play, and your favorite genres. The last screen has a picture you can save and share.

In December and January it's offered on the home menu and in the Library. At any time you can open it from **Your stats** in the Library, from quick search (Ctrl+K), or in big picture mode under **Find something**. Pick an earlier year at the top. Use the arrow keys, the mouse wheel or a controller to move, and Esc to close it.

- **Hours:** Steam and Lodestar only count hours in total. Lodestar started writing the totals down by year in 2026, so the first year with hours is 2027.
- **Hidden games** aren't counted. The picture is made on your PC, and is only shared if you share it.

## Store

Games from Steam, GOG, Epic, Xbox, itch.io and smaller shops on one page. Lodestar sells nothing: every button opens the shop's own page in your browser.

**Wishlist:** the star on a game puts it there. "Add my Steam wishlist" brings in what you have on Steam (connect Steam first; your
profile's game details have to be public). The Library shows it too, what's on sale first, and Windows tells you when something on it
goes on sale. Settings, Achievement alerts, has a switch for that.

- **The front page** has what's free right now, special offers, suggestions for the genres you play, what's new on PC Game Pass, low prices in smaller shops, games without copy protection on GOG, and lists by genre.
- **A game's page** shows pictures, reviews and **Where to get it**: each shop's price, the lowest one marked, whether Game Pass has it, and the lowest price there has ever been. Games you have say so.
- **A game's page** has its banner and cover, reviews, who made and published it, how many can play, languages, Steam Deck and
  age ratings, what it has (co-op, controller, cloud saves), and the shop's own description. These come from Steam, so a game
  Steam doesn't sell shows less.
- **Search** looks in Steam, GOG and Xbox at once. From anywhere, Ctrl+K has **Search the store** too.
- **Wishlist:** the star on a game. It's kept on your PC and shows today's prices for games on Steam.
- Prices are for your country. The ones from smaller shops are in US dollars, and marked with "US" if you pay with something else.

The store needs **Look things up online** in Settings. What it sends is in the [privacy policy](PRIVACY.md).

## Big picture mode

Your whole library in full screen, made for a controller and a TV. Open it with the screen button at the top, with F11, with the menu button of a controller, or from the tray icon. In Settings you can also make Lodestar open in it. It has the Library's tabs, filters, collections and stats, and the Store.

| | Controller | Keyboard |
|---|---|---|
| Move | Left stick or cross | Arrow keys |
| Select | A | Enter |
| Back | B | Esc |
| Options of a game (emulator, collections, hide) | X | O |
| Favorite, or the wishlist in the Store | Y | F |
| Next or previous screen | LB, RB | Tab |
| Skip ahead, or to the next letter in a list sorted by name | LT, RT | Page Up, Page Down |
| Search | View | / |
| Menu (close it, theme, sounds) | Menu | M |

PlayStation controllers work the same way, and see their own buttons. The mouse works, too. While a game is in front, Lodestar ignores the controller.

## Jump back in

Press **Ctrl+Alt+J** anywhere in Windows, and your last six games open in a small window. Enter plays the one in front, the arrow keys choose another. Type to find any game in your library; initials work, too (gtav). Ctrl+Enter shows the game in Lodestar, and Esc closes the window.

It works while Lodestar is running, also from the tray, so **Start with Windows** goes well with it. Choose other keys, or none, in Settings under **Start and window**. The tray icon's menu opens it as well.

## Save backups

Lodestar can keep copies of your game saves, so a crash, a bad update or a new PC doesn't cost you your progress. It's off until you turn it on in Settings, under **Save backups**.

- **When:** after you close a game, if its saves changed, and once a day for everything else. **Back up now** on a game does it right away.
- **Which games:** Steam and local games, and emulators (RetroArch, DuckStation, PCSX2, PPSSPP, Dolphin, RPCS3, Xenia, Cemu, Switch and 3DS emulators, and more). For RetroArch you can go back for one game. Other emulators keep all saves together, so they go back together. xemu isn't covered: it has one 8 GB file for everything.
- **Going back:** open a game in the Library, click the line under **Save backups**, and choose **Go back to this**. What you have now is backed up first, so you can undo it. Unlocked achievements stay.
- **How many:** the newest five, one a day for a week and one a month for half a year. A star keeps one for good. Saves over 2 GB are left out, and Settings says so.
- **Where:** in "Lodestar Backups" in your user folder, as ordinary zip files. In Settings you can choose another drive or a synced folder.
- Where PC games keep their saves comes from the [Ludusavi project](https://github.com/mtkennerly/ludusavi-manifest)'s list, which is made from PCGamingWiki. A game that isn't in it may not be found.

## Achievements
**All** shows every platform at once: total unlocks, perfect games, average completion, unlocks per
month, your rarest unlock, recent unlocks across every platform, the achievements you're chasing, and
games closest to 100%. **Local** shows the games installed on this PC, which Lodestar finds by itself. **Steam**,
**RA** (RetroAchievements), **GOG** and the others show one source each.

## Social (leaderboards and friends)
**Not running yet:** this part needs a community server, and there is no public one so far, so Lodestar doesn't show the Social tab. The same goes for the Discord status below.

Optional and off until you press **Sign in with Steam** in the Social tab. You sign in on Steam's own
website in your normal browser; Lodestar never sees your password.
- **Leaderboards:** most achievements, most perfect games, best average completion. Everyone, or just
  the people you follow.
- **Per-game boards:** the **Leaderboard** button on any Steam or RetroAchievements game.
- **Following:** add friends by their follow code or profile link, or follow every Steam friend who
  uses Lodestar in one click.
- **Activity:** new unlocks and 100%s from you and the people you follow.
- **Profile page:** a public web page with your stats and perfect games, to share anywhere.
- **Fair numbers:** the server reads your achievements from Steam (and RetroAchievements, once you prove
  the account is yours with a code in your RA motto). Nothing typed into the app counts, and local and
  emulator games are never sent.
- **Privacy:** turn off **Public profile** to vanish from everything, or **Delete my community account**
  to remove it all. Your Steam "Game details" must be public for the server to read them.
- **Running the server:** see `server/SETUP.md`. It runs on Cloudflare's free plan.
- **Challenge links:** "Invite friends" in the Social tab, and "Challenge a friend" on any game's
  leaderboard, copy a link that shows your score with a big download button. Links look good when
  pasted in Discord, X, Bluesky and texts.
- **Share images** say "Made with Lodestar" with your server's address.
- **Discord status:** while you play, your Discord profile shows the game and your progress, with a "Get
  Lodestar" button. Turn it off in Settings, then Start and window.
- **Website:** the community server is also Lodestar's website: landing page, public game leaderboards for
  search engines, profiles and challenge pages, plus automatic weekly highlights to Discord and Bluesky.

## On an achievement (hover it)
- **Target:** chase it. It shows on the All tab and under the "Chasing" filter until you unlock it.
- **Pencil:** your own notes.
- **Magnifier:** searches the web for a guide.
- Each card shows how rare it is (share of players who have it), from Steam, RetroAchievements or GOG.
  Local games with a Steam App ID get Steam's public rarity, no login needed.

## Sidebar
Star a game to pin it on top, the eye hides it ("Show hidden" brings it back), and sort by name,
recently played or completion. A green "Playing" badge shows on local games that are running.

## Your plan and notes
**Library, Plan** keeps track of what you're playing. Each game can be **Playing now**, **Up next**, **Finished** or **Not for me**.
Drag any game to the section you want: from the page, from the list on the left, or from **Search all your games** at the top. While you
drag, a bar with all the sections shows at the top. Under Up next, drag games into your own order, or use the arrows. Press **Add to your plan** on a game's page to choose, and to
write a note, like where you stopped. Games you finished or that aren't for you are no longer recommended. Big picture mode has it, too:
it's in a game's Options.

## Screenshots
**Library, Screenshots** shows the pictures that Steam, the Xbox Game Bar, NVIDIA and AMD saved of your games, by month or for one game.
Open one to copy it or find its file. Your other photos are never shown, and Lodestar changes and sends nothing.

## Storage
**Library, Storage** shows how full your drives are and which games take the most room. The filters find the big ones you never play.
**Uninstall** asks Steam, which asks you first. For games in your own folders, press **Measure**: adding them up can take a while.

## What an achievement asks for
Every achievement shows its description. Games keep some of them secret: point at such a card and press the eye to see what it
is, or press **Hidden ones** above the list to show them all, in every game. Steam's texts for these are looked up when you open
the game. In the Library, click an achievement to read it in full or find a guide.

## Unlock alerts
While the app runs (it keeps running in the tray when you close the window) new unlocks pop up in a
corner over your game with a chime. In Settings, then Achievement alerts, you can pick Windows notifications instead (or both)
and the corner, and try it with **Test popup**. **Sounds**, right below, has your own sound file, the volume, and a switch for every other
sound Lodestar makes. **Only achievements** turns the rest off at once. The popup shows over
windowed and borderless games; exclusive fullscreen games can hide it.
Local games launched or running are checked every few seconds, so popups come right away.

## Playtime
Local games, also the ones Lodestar found by itself: the app notices when a game's .exe is running (checked every 15 s) and
adds up the time.

## Steam
- The Steam tab lists your own games and the ones your **Steam family** shares with you. Those are marked
  **Family**, and the **Family** button next to the sorting shows only them. There's nothing to set up: who is
  in your family comes from Steam's files on this PC.
- If someone in the family keeps their game list private, you only see their games that are installed here or
  that you've played. To see them all, that person sets Game details to Public in Steam (Profile, Edit
  Profile, Privacy Settings).
- Games you played without owning them, such as on a free weekend, keep their achievements here too.
- Games you marked as private in Steam don't show up in Lodestar, and neither do copies of them that it finds on this PC.
- The first start shows **Connect your games**, a list of every account you can connect. It's also on the home menu, on the
  Library page while Steam is missing, and in Settings, Your library. Steam fills in the account that's signed in on this PC.
- Connecting Steam also syncs your games in the background (about twice a day), so the All tab and history
  include them. "Sync now" is in Settings.
- If a local game has the same App ID as one on your Steam account, achievements earned in either
  place count. Turn this off in Settings.

## Share and export
- **Share** on a game page saves a 1200x630 picture of your progress and copies it to the clipboard.
- **Settings, then Your data: Look things up online** is on unless you turn it off. Off, Lodestar no longer checks for new versions by itself or
  looks up names, pictures and rarity for games on this PC. Platforms you connected, and **Check now**, still work.
- **Settings, then Your data: Export CSV / JSON** saves every game and achievement the app knows about.

## Look
Settings, then Appearance: 20 themes that each change the background, fonts, shapes and textures.
**Galaxy** is the default (the Milky Way, nebulae and shooting stars), then Steam (dark blue-grey, like the Steam app), Constellation, Synthwave, Terminal, Arcade, CRT Monitor, Deep Ocean, Forge, Sakura Night, Winter, Noir,
Forest, Cyberpunk, Blueprint, Sci-fi HUD, Aurora, Minimal, Paper (light) and Frost (light).
Each theme remembers its own accent color (11 to choose from). The theme covers both tools. Also: compact
achievement lists, and animations: **System** (the way Windows has them), **On** or **Reduced**. If Windows' own animation
effects are off, the home menu offers to turn the shooting stars on anyway.

## Game art for everything
Connect a free SteamGridDB key (Settings, then SteamGridDB) and every game on every platform gets a cover,
banner and release year automatically. **Art manager** shows every game's match: *Get missing art*,
*Refresh all*, and *Change* to pick the right game when a name match is wrong.
Games you added to Steam have the cover and banner here that they have there, with or without a key.

## What the All tab shows
Every game you have, installed or not, played or not:
- **Steam:** your own games and your Steam family's.
- **Change location:** on a game's page, for a game you moved yourself. Choose its new folder, and its name, play time, favorites
  and achievements move along. A game that disappeared has "Show Lodestar where it is" instead.
- **Play time:** Lodestar times the games on this PC while it runs. A game's page has "Change" next to it, to put in what you
  played before. Steam's, Epic's and GOG's own hours count too, where they can be read.
- **Badges:** 175 for your whole library, and a mastery for every game. Most have eight steps: Bronze, Silver, Gold, Platinum, Diamond,
  Obsidian, Nova and Lodestar. Some are for one special moment, like an achievement at midnight. A mastery goes by hours
  (1, 5, 20, 50, 100, 250, 500, 1,000) or by achievements (10, 30, 60, 90, 100%), whichever is further.
- **Epic's games start through its launcher**, so an update that's due comes first. If you move one to another place in the
  launcher, Lodestar finds it there, with your name for it and your playtime.
- **Epic:** every game the Epic launcher on this PC lists, even if you haven't connected Epic. Connect it to see
  achievements. You can leave the launcher's games out in Settings, then Your library.
- **GOG:** every game on your public profile.
- **PlayStation:** everything with trophies, and the PS4 and PS5 games you bought but never started.
- **Xbox and RetroAchievements:** every game you've started. They don't tell Lodestar about games you own but never started.
- **Microsoft Store (UWP) games in your own folders**, like Forza Motorsport 6: Apex, are found by themselves, with Microsoft's
  pictures and description. They have to be installed in Windows, because it only starts them as an app. **Add to Steam** works
  with them, too, but Steam's overlay and play time usually don't.
- **Local:** the games installed on this PC that Lodestar found by itself, the ones in your folders, deleted games with what you
  unlocked ("Not installed"), and games whose saved progress is still on this PC ("Progress only"). "Remove from list" on the
  game's page takes one out.

A game that you have on a platform and that Lodestar found on this PC is listed once, as "Local + Epic" for example, and the
platform filter shows it under both. If you've played both and both have achievements, both are listed, because each counts for itself. (Steam is the
exception: there, what you unlock in either place counts for one game, see Steam.)
Games you've never played show how many achievements they have, too. Lodestar asks Steam and GOG about them one by one in the
background, and Epic if you've connected it, so right after connecting the number takes a few minutes to fill up. Games it couldn't find out
about are counted as "not known yet" at the top; point at the number to see which platforms they're on.
A game nobody knows more about says "Not played", and one that Lodestar only knows to be installed says "Installed". Achievements
from a platform load when you open the game here.

## Filters on the All tab
The All tab has a cover grid of every game with sort (recent, name, most complete, most unlocked, fewest left,
least complete), platform and progress filters. The same filters sort the list on the left.

## Local games
Lodestar finds the games installed on this PC by itself, and lists them in the **Local** tab and the **All** tab:
- the games you added to Steam yourself,
- what Epic, GOG, the EA app, Ubisoft Connect, the Xbox app, Amazon Games, Riot and Battle.net installed,
- the games in folders full of games, such as `D:\Games`, also when no launcher knows about them.

Such lists are often out of date, so it goes and looks: a game is only listed when its folder and its program are really there.
Launchers, emulators, browsers and other tools are left out, and games from Steam itself are in the Steam tab.

- **When it looks:** after the start, every half hour, when you've added a game to Steam, when a drive is connected again, and
  when you come back to your games after a while. **Look again** below the list does it right away. The first time takes about
  a minute with hundreds of games, after that only what's new or has changed is read. While you're playing one of them, it
  doesn't read through any folders.
- **Achievements:** a game with the files of an emulator next to it (`steam_settings`, `steam_appid.txt` and common emulator
  inis) has achievements, and its progress is found in the usual save folders, AppData, ProgramData and Documents. The others
  are simply listed as installed. If you have the same game on a platform where it has achievements, its page takes you there.
- **Which ones to show:** next to the sorting you can pick the ones with or without achievements, or those of one launcher.
- **Not a game, or not one you want to see?** "Remove from list" on its page takes it out, and it stays out. Settings, then
  Your library, has all of those with a "Bring back" button. Nothing on your PC is deleted.
- **Switch it off:** "Find installed games" in Settings, then Your library.
- **What goes online:** names and App IDs, to look up covers (on SteamGridDB, if you've connected it) and achievements (on
  Steam). Your folders, files and progress don't. Only Discord status, when it's on, shows your progress in the game you're
  playing.

**Add folder** (Ctrl/Shift-click to add several) is for games with achievements that Lodestar doesn't find by itself.
**Scan report** shows what was found, why a game might be missing, and what went wrong since Lodestar started (also in Settings, then **Your data**, as **Report a problem**).
A game you've just installed shows up by itself, a moment after you come back to Lodestar.
Games on an external or network drive stay in your list when the drive isn't connected or stops answering. Lodestar leaves
such a drive alone, says so, and looks again as soon as the drive is back.
Optional **Add game art** (SteamGridDB key) adds covers, banners and official titles.

## Emulators (Emu tab)
Reads trophies and achievements that emulators save on this PC, with the same popups, history and stats:
- **RPCS3 (PS3):** add the RPCS3 folder (the one with `dev_hdd0`). Reads `TROPUSR.DAT` + `TROPCONF.SFM`.
- **shadPS4 (PS4):** add the shadPS4 folder (the one with `user`); its usual AppData folder is found
  automatically. Reads the trophy XML files.
- **Xenia Canary (Xbox 360):** add the Xenia folder (the one with `content`). Needs a recent build that
  saves achievements into your profile (`.gpd` files).
- **Everything else** (RetroArch, DuckStation, PCSX2, Dolphin, PPSSPP, …) uses **RetroAchievements**, a
  free service that adds achievements to classic games and keeps them online: use the RA tab.
While an emulator is running, it's checked every 5 seconds so unlocks pop up quickly.

## Other sources
- **Steam:** free Web API key at https://steamcommunity.com/dev/apikey (domain: `localhost`), your
  profile link or ID, and Game details set to Public in Steam privacy.
- **RA:** username + Web API key from your retroachievements.org Settings.
- **GOG:** profile link or username; profile and game list must be public. Unofficial, may break.

### Unofficial sources (each connect screen shows a warning)
None of these companies offers a way for apps like this to read your achievements, so these are
unofficial and could stop working if the company changes something.
- **Xbox:** through **OpenXBL** (xbl.io), an independent service. Sign in there with Microsoft, copy
  your API key, paste it in the Xbox tab. Your data passes through their servers. Their free plan is
  about 150 requests an hour, so Xbox refreshes every 10 minutes (2 games at a time).
  Xbox 360 games (including ones played on Xbox One/Series) are read from Xbox's 360 service.
  Xbox only records games you have launched on that account, so owned-but-never-played games
  can't appear.
- **PlayStation:** sign in at playstation.com, then open https://ca.account.sony.com/api/v1/ssocookie
  in the same browser and paste the `npsso` value (it works like your password: never share it).
  The app swaps it once for a sign-in that lasts about two months, stores that encrypted, and never
  keeps the token. When it expires, disconnect and connect again.
- **Epic Games:** no login. Set your Epic profile's privacy to **Public**, then paste your
  profile link (store.epicgames.com/u/<ID>). The app reads it with the same requests Epic's own
  profile page makes. Epic's website protection can block this at times.
- **Not supported:** Ubisoft Connect (would need your email and password) and the EA app (no reachable
  data).

Keys are saved on this PC (encrypted with the OS keychain when available). Disconnect deletes them.
