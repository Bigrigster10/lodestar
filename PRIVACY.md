# Privacy policy

*Last changed: December 27, 2026*

Lodestar is a free Windows app. It has no account, no ads and no usage tracking, and its developer doesn't receive any data from it. Your library, history and settings are kept on your PC.

To find artwork and achievements, Lodestar does contact other services. This page lists them.

## What Lodestar contacts without being connected to anything

| Service | What is sent | Why |
|---|---|---|
| GitHub | Lodestar's version number | To see whether there's a new version, shortly after it starts and about twice a day |
| Steam | Names of games found on your PC or in the other stores you connected, and Steam game numbers | To match a game to its Steam page, and to get game details, its pictures, how rare achievements are and what hidden ones ask for |
| Steam's image servers | Steam game numbers | Pictures of games |
| Microsoft's store and its image server | Which Microsoft Store games are in your folders, and the names of a few Forza and Halo games in the Series tab | Their pictures and descriptions, also for games that aren't sold any more |
| SteamGridDB, if you connected it | Names and Steam numbers of games in the Series tab | Covers that Steam doesn't have |
| GitHub (the libretro thumbnails project) | Names of older games, in the Series tab | Box art |
| GitHub (Lodestar's own list of game lengths) | Nothing about you or your games: the whole list is fetched | How long games take, about once a week. The times are from IGDB.com, which isn't contacted |
| Steam, GOG, Epic Games, Microsoft (Xbox and Game Pass), itch.io and CheapShark | Your country, for prices; what you search for in the Store tab; the Steam numbers and names of games you open there or keep on the wishlist; and a few genre names, such as "RPG", for suggestions | While you use the Store tab: games, pictures and prices. The home menu asks Steam for its special offers every few hours, to show three of them |
| GitHub (the Ludusavi project) | Lodestar's version number | Only if you use save backups: a list of where games keep their saves, at most once every two weeks |

Like every website you visit, these services also see your internet address.

You can turn all of this off: untick **Look things up online** while installing Lodestar, or use the switch in Settings, under **Your data**. Lodestar then only contacts the services you connected, and GitHub when you press **Check now**. Your games still show up, but with fewer names, pictures and details.

## What Lodestar contacts when you connect it

Each of these is off until you connect it in Lodestar.

| Service | What is sent |
|---|---|
| SteamGridDB | Your key, and the names and Steam numbers of your games |
| Steam | Your key, your Steam ID, and the Steam IDs of the people in your Steam family, to list the games you share |
| RetroAchievements | Your user name and key |
| GOG | Your GOG user name, to read your public profile |
| Xbox | Your OpenXBL key. This goes through [OpenXBL](https://xbl.io), an independent service, so your Xbox data passes through its servers |
| PlayStation | Your sign-in code, once, and after that the sign-in Sony gives back for it |
| Epic Games | Your Epic account ID, to read your public profile. Lodestar opens Epic's store page in a hidden window for this, so Epic can store cookies there, like in a browser |

Each service handles what it receives under its own privacy policy.

A link you click opens in your browser. The Store tab's links to smaller shops go through CheapShark, which lists their prices. The developer gets no money from any of them. The guide button on an achievement opens a Google search with the names of the game and the achievement.

## What stays on your PC

- Your files, and the folders they're in.
- The achievements and progress of the games and emulators on your PC, and backups of their saves.
- Where your Switch emulator is, and its games. To find it, Lodestar looks for its name in Windows' own list of programs you've started. Only the names of the games go to SteamGridDB, for covers, if you connected it.
- Your year in games: how long you had played each game at the end of each year, and the picture you can save.
- Your history, settings, wishlist and exports, and the list of games for the Jump back in window.
- Reports made with **Show report**. They only go somewhere if you post them yourself.

Keys and sign-ins are saved on your PC, encrypted by Windows when that's available. They're only sent to the service they belong to.

## Deleting your data

- Disconnecting a platform in Lodestar deletes its saved key or sign-in.
- Uninstalling leaves your data in `%APPDATA%\Lodestar`, in case you come back. Delete that folder to remove everything, including the cookies from Epic's page.
- The developer has no copy of your data, so there is nothing to ask for or delete there.

## Community features

Lodestar's code includes optional community features (leaderboards and public profiles) and a Discord status. There is no public community server, and both are off in the version published here. If that changes, this page will change first. If you connect Lodestar to a server that someone else runs, that person is responsible for the data it receives, and the server has its own privacy page.

## Changes and questions

Changes to this page can be seen in [its history](https://github.com/Bigrigster10/lodestar/commits/main/PRIVACY.md). For questions, open an [issue](https://github.com/Bigrigster10/lodestar/issues). Issues are public, so leave out anything private.
