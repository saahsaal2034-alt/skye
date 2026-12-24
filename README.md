# Skye

<img src="card.jpg" alt="Skye: a gothic castle on one half, an angel wing on the other" width="420">

**Two themes in one, plus features Spotify doesn't have.** A black castle night or an ivory sky. One button switches between them.

![Skye in Gothic mode](preview.png)
*Example picture: playlists, songs and covers are made up, and small details may differ from the real thing.*

## What you get

**Features Spotify doesn't have**
- **Star ratings**: hover a song in a list and click a star, use the stars in the player, or right-click > *Rate*. The same star again clears it.
- **Best-songs queue**: one button in the player fills your queue with your 4 and 5 star songs. Press it again to get your old queue back.
- **Lyrics maker**: no synced lyrics for a song? Press the quill button in the top bar, press Start, then Space on each line. The words fill in by themselves when they can be found (Spotify, then lrclib.net, which is sent the title and artist), and it saves when you reach the last line.

**The look**
- **Gothic / Angelic**: the moon or halo button in the top bar changes everything: background, colours, glass and icons. Your choice is remembered.
- **Lit by the song**: in Gothic, the castle, the glass and the buttons take the colour of the cover that is playing. Off switch: profile menu > *Song colours*.
- **Living castle**: fog, moonlight and candles in the windows while music plays. It rests while Spotify is hidden, and keeps moving on your second monitor while you play.
- **Cathedral mode**: one button and only the castle, a small cover and the sung line remain. Escape leaves.
- **Song entrance and candlelight**: a new song arrives with its light and title; light follows your mouse. Each has a switch in the profile menu.
- **Handwritten lyrics**: press the pen in the player and the song writes itself across Home and your playlists in gothic calligraphy: loud words strike with sparks, quiet ones are breathed, all of it on the beat (songs with synced lyrics; if Spotify has none, the title and artist are sent to lrclib.net). Uses Windows' Gabriola font.
- **Synced lyrics**: the three-lines button in the player opens big centred lyrics that follow the song. Click a line to jump there, move them by 0.1 s with *Earlier* / *Later*, or try *Another version*; your choices are kept per song. The title and artist are sent to lrclib.net and music.163.com to find them.
- **Lyrics screen**: a cover card with controls beside large lyrics (needs Lyrics Plus, which comes with Spicetify).
- **Liquid glass**: buttons, cards and song rows really bend the picture behind them, and the hover glides from song to song.
- **A living background**: it drifts slowly and follows your mouse a little.
- **Every page**: home, playlists, search, library, queue, lyrics, menus and Marketplace are all themed.
- **Three accent colours**: `skye` (silver), `ember` (crimson) and `violet-night` (violet).

**Made to stay smooth**
- The glass is drawn on your graphics card in one go, and rests when nothing moves.
- *Liquid glass*, *Song colours* and *Skye animations* each have an off switch in the profile menu.

**Optional extra:** a matching Lyrics Plus with more lyrics sources and line looping, so you can repeat one part of a song. It needs a few steps by hand, see below.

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
