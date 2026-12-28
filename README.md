# Lodestar

Lodestar is a free Windows app for people whose games are spread over too many launchers. It adds your PC games to Steam with real artwork, tracks your achievements on every platform, and shows all your games in one library.

![Lodestar's library, with the game you played last in a big picture](docs/img/library.webp)

**[Download the newest version](https://github.com/Bigrigster10/lodestar/releases/latest)**

## What it does

### Add games to Steam
Choose a folder of games. Lodestar finds each one, gets its cover, banner, background, logo and icon from SteamGridDB, and adds it to Steam as a non-Steam game. If it isn't sure which game something is, it asks you. It backs up Steam's game list before every change, and you can undo the last add.

![Twelve games found in a folder, ready to add to Steam](docs/img/add-to-steam.webp)

### Track achievements
See your progress from Steam, GOG, Epic, Xbox, PlayStation, RetroAchievements, emulators and the games on your PC in one place. New unlocks pop up over your game while you play.

![A game's page with its unlocked and locked achievements and how rare each one is](docs/img/achievements.webp)

### See every game in one library
The Library lists your games from every platform, with covers, Play buttons and your progress. It also finds games already installed on your PC. Series shows which games you have from 18 big game series.

### Jump back in
Ctrl+Alt+J opens your recent games in a small window, whatever you're doing. Press Enter to play, or type to find another game.

### Find your next game
The Store shows games, prices and what's free right now from Steam, GOG, Epic, Xbox, itch.io and smaller shops, with links to buy them there. Lodestar sells nothing itself.

### Make it yours
There are 20 themes, from a galaxy with shooting stars to plain paper.

![The theme picker in Settings](docs/themes.png)

## Install it
You need 64-bit Windows 10 or 11.

1. Download `Lodestar-Setup-<version>.exe` from [Releases](https://github.com/Bigrigster10/lodestar/releases/latest) and open it. It doesn't need administrator rights.
2. Windows may say "Windows protected your PC", because the file isn't signed yet. If you downloaded it from this page, click **More info**, then **Run anyway**.
3. The setup shows the privacy policy, with a tick box for looking things up online. Click **Install**.
4. Lodestar opens to its home menu. Pick where to start.

For artwork, Lodestar asks for a free SteamGridDB key and shows you where to get one. Each platform you want to track is connected separately, and all of them are optional.

When a new version is out, Lodestar shows a "New version" button. It never downloads or installs anything by itself.

To remove it, use Windows' installed apps. Your data stays in `%APPDATA%\Lodestar` in case you come back. Delete that folder to remove it too.

## Your data
- **On your PC:** your library, history and settings stay on your PC. Lodestar has no account and no ads.
- **Keys and sign-ins:** these are saved on your PC, encrypted by Windows when that's available. Disconnecting a platform deletes them.
- **What goes online:** game names and IDs, to look up artwork and achievements. If you connect a platform, Lodestar asks that platform about your account. It also asks GitHub whether there's a new version. **Look things up online** in Settings turns off everything Lodestar asks by itself.
- **What stays offline:** your folders, your files and the progress of the games on your PC.

The [privacy policy](PRIVACY.md) lists every service Lodestar contacts and what it sends.

## Good to know before you connect
Xbox, PlayStation and Epic have no official way for apps like this to read your achievements. Lodestar's connections to them are **unofficial**. They're off until you turn them on, and they can stop working at any time.

- **Xbox** goes through OpenXBL, an independent service, so your Xbox data passes through its servers.
- **PlayStation** needs a sign-in code from your browser that works like a password. Never share it with anyone.
- **Epic** needs your Epic profile to be public.

GOG also reads your public profile in an unofficial way.

## Something wrong?
Open Settings, then **Your data**, and press **Show report**. Look it over, then paste it into a [new issue](https://github.com/Bigrigster10/lodestar/issues/new) with what you were doing and what happened. The report includes the names and folders of your games, and issues are public, so remove anything you don't want to share. Never post your keys or sign-in codes.

## More
- [The guide](GUIDE.md) explains every feature.
- **Run it from the code:** install [Node.js](https://nodejs.org), then double-click `start.bat`. `npm run setup` builds the setup file, and `npm test` runs the tests.

## Code signing policy
Lodestar's files aren't signed yet.

- **Where releases come from:** the setup file is built from the code in this repository, by [GitHub Actions](https://github.com/Bigrigster10/lodestar/actions).
- **Who changes, reviews and approves:** [Bigrigster10](https://github.com/Bigrigster10). Changes suggested by anyone else are reviewed before they go in, and every release is approved by hand.
- **Privacy:** see the [privacy policy](PRIVACY.md).

## License
Lodestar's code is under the [MIT License](LICENSE). The fonts it includes are under the [SIL Open Font License](fonts/OFL.txt).

Lodestar isn't made or endorsed by Valve, SteamGridDB or any of the platforms and game companies it mentions. Their names belong to them.

<img width="1080" height="1440" alt="temp_image_068099A7-2E53-480D-8982-E4E5F6742380" src="https://github.com/user-attachments/assets/34f76710-2621-4737-9af5-d5521541f01f" />

