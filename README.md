# CINEMASH — Movie Guessing Game (HTML5)

A fast, self-contained HTML5 movie-guessing game featuring Hollywood & Bollywood cinema.
Built for desktop browsers, mobile web, and CrazyGames HTML5 distribution.

## Features
- **1-Click Solo Mode** — 150 levels with 3 hearts, countdown timer, and factual clues (year, genre, director, lead actor, lead actress).
- **Daily Challenge** — One shared daily puzzle with progressive clues.
- **Trap a Friend** & **Imposter** — Pass-and-play and challenge modes.
- **100% Self-Contained** — Bundled React 18, local Bungee & Karla fonts, local `catalog.json`, zero external CDN or login dependencies.

## Movie Data & Licensing
- **Code**: MIT License (see [LICENSE](./LICENSE)).
- **Movie Metadata**: Sourced exclusively from [Wikidata](https://www.wikidata.org/) under the **CC0 1.0 Universal Public Domain Dedication** via `build_catalog.py`. Contains purely factual metadata (title, release year, genre, director, lead cast). No TMDB/IMDb datasets, no movie posters/stills, and no copyrighted movie dialogue quotes.
- **Audio**: Synthesized in real time via Web Audio API.
- **Fonts**: Bungee and Karla (SIL Open Font License 1.1), bundled locally in `assets/fonts/`.

## Refreshing the Catalog
```bash
python3 build_catalog.py
```
`.github/workflows/refresh.yml` runs quarterly with no API keys required.
