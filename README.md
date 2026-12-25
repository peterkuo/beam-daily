# Beam Daily

https://peterkuo.github.io/beam-daily/

A minimal RGB additive-mixing optical puzzle for phones, tablets, and desktops (`v001 · Beta`). Tap empty cells to cycle 45° mirrors (`/` `\`) and bidirectional beam-splitting prisms (`+`), steering red, green, blue, and white laser beams so every target gem receives its exact color.

## Features

- **Exact RGB Additive Ray Tracing**: Beams reflect cleanly off both faces of 45° mirrors, split perpendicularly through `+` prisms, pass transparently through crystal gems, and mix additively (`R+G=Y`, `G+B=C`, `R+B=M`, `R+G+B=W`) with cycle-safe termination.
- **Daily Beam**: Date-seeded puzzle built via inverse construction (guaranteed solvable with known par on a 6×6 or 7×7 grid). Solved results generate a spoiler-free emoji summary.
- **Practice & Build Mode**: Roll unlimited practice puzzles or design custom boards with lasers, gems, and walls, then share them via compact `#p=...` URLs (zero server upload).
- **WebAudio Synth**: Crisp glass-tick clicks, harmonic gem-lit chimes, and a celebratory solve chord (unlocked on first interaction, mute toggle persisted locally).
- **18 Languages & Offline First**: Works offline as a PWA or downloadable single-file HTML (`Ctrl+S`, `⌘S`, or **? → Download offline HTML**).

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/beam-daily/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, `#p=...` puzzle hashes, user input, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy; use **? → Check for updates and install** to upgrade it. The downloaded offline HTML stays pinned to its release even when online.

## Development

Use Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
