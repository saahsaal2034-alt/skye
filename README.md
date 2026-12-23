# Skye

A Spicetify theme with two worlds, one click apart: a **Gothic** cathedral night and an **Angelic** ivory sky.

![Skye in Gothic mode](preview.png)
*Example picture: playlists, songs and covers are made up, and small details may differ from the real thing.*

## Features
- **Gothic / Angelic**: the moon or halo button in the top bar. Your choice is remembered.
- **Liquid glass**: buttons, cards and song rows bend the picture behind them. Off switch: profile menu > *Liquid glass*.
- **Star ratings**: hover a song in a list and click a star, use the stars in the player, or right-click > *Rate*. The same star again clears it.
- **Best-songs queue**: the list-with-a-star button in the player fills your queue with your 4 and 5 star songs. Press it again to get your old queue back.
- **Tap-to-sync lyrics maker**: the quill button in the top bar. Paste lyrics, tap a key on each line, get synced lyrics (or copy them as .lrc).
- Three accent colours: `skye` (silver), `ember` (crimson), `violet-night` (violet).

## Install
**Marketplace:** open Marketplace in Spotify > Themes, set *Sort by* to **Newest**, search for *Skye*, press Install and let Spotify reload.

(The search box only looks through the themes loaded so far. If Skye is missing, scroll down to load more.)

It needs [Spicetify](https://spicetify.app) with Marketplace, and the Spotify desktop app. Don't install the three `skye*.js` files separately as well: the theme already loads them.

## Optional: the matching Lyrics Plus
`extras/lyrics-plus` is a changed copy of Spicetify's Lyrics Plus with more lyrics sources and line looping (loop button, then click a first and a last line).
A theme can't install an app, so add it by hand. If you already changed your own copy, back it up first.
1. Copy the `lyrics-plus` folder into `%APPDATA%\spicetify\CustomApps\`
2. Run:
```powershell
spicetify config custom_apps lyrics-plus
spicetify apply
```
The tap-to-sync maker saves its lyrics into Lyrics Plus, so you need it to see them.

## Good to know
- Ratings are kept in your own Spotify. They don't sync between devices and are lost if you clear Spotify's app data.
- Feels heavy? Turn off *Liquid glass* first, then *Skye animations*, both in the profile menu.
- Made and tested on Windows with Spotify 1.3.14 and Spicetify 2.46.7. A Spotify update can break parts of it.

## Credits
- [Spicetify](https://github.com/spicetify/cli) and its Lyrics Plus app. The changed copy in `extras/lyrics-plus` stays under LGPL-2.1 (see `LICENSE` there). Changed or added: `ProviderSkye.js`, `SkyeLoop.js`, `ProviderLRCLIB.js`, `ProviderNetease.js`, `Providers.js`, `Pages.js`, `PlaybarButton.js`, `index.js`, `manifest.json`.
- Hover sizes and timings inspired by Liquify.
- Cormorant Garamond, SIL Open Font License (`assets/fonts/OFL.txt`).
