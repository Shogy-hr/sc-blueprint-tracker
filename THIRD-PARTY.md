# Third-party content / Sadržaj trećih strana

| What | Source | License / terms |
|---|---|---|
| Blueprint, recipe, mission and dismantle data | Star Citizen game files, via [StarCitizenWiki/scunpacked-data](https://github.com/StarCitizenWiki/scunpacked-data) (ScDataDumper) | Game data © Cloud Imperium. Used for a free, non-commercial fan site. |
| Material icons and item-category icons | Star Citizen game files (`Data.p4k`, `Data/UI/...` inventory and engineering UI icons), extracted locally by the site owner; sources in `tools/game_icons/src` | Images © Cloud Imperium. Used for a free, non-commercial fan site. |
| Item images | Star Citizen game files, via [jpcoombes-byte/Datapad](https://github.com/jpcoombes-byte/Datapad) | Images © Cloud Imperium. Used for a free, non-commercial fan site. |
| Item images (fallback) | [Star Citizen Wiki](https://starcitizen.tools) page images, downloaded by `tools/fetch_wiki_images.py` | Wiki text CC BY-SA 4.0; game images © Cloud Imperium. Used for a free, non-commercial fan site. |
| Patch / build versions | RSI Spectrum patch notes, RSI Roadmap, patchbot.io | Public information, only version numbers are read. |
| 3D models (`blueprints/3d/*.glb`) and their pictures | Made from the Star Citizen game files (Data.p4k, Game2.dcb) with `tools/3d/` (unp4k, cgf-converter, texconv on the owner's PC) | Game content © Cloud Imperium. Shown as fan content; colours are approximated from the game's palettes. |
| three.js (in `blueprints/vendor/viewer3d.js`) | mrdoob and three.js authors, https://threejs.org | MIT License. Bundled into the site, no requests to other servers. |
| meshoptimizer decoder (in `blueprints/vendor/viewer3d.js`) | Arseny Kapoulkine, https://github.com/zeux/meshoptimizer | MIT License. |
| Font “Rajdhani” | Indian Type Foundry, via [Fontsource](https://fontsource.org/fonts/rajdhani) | SIL Open Font License 1.1. Embedded in the page, no requests to Google. |

Star Citizen®, Squadron 42®, Roberts Space Industries® and Cloud Imperium® are trademarks of Cloud Imperium Rights LLC and Cloud Imperium Rights Ltd.
This is an unofficial fan site, not affiliated with the Cloud Imperium group of companies.

**Privacy:** the site loads nothing from other servers and has no cookies, analytics or tracking (only the hosting provider, e.g. GitHub Pages, keeps its usual server logs).
Each visitor’s profile is stored only in their own browser (localStorage). Game.log files are read locally in the browser and never uploaded.

## Label Forge (labels/)

- **StarStrings** by MrKraken (https://github.com/MrKraken/StarStrings) – not stored or redistributed here.
  Only when a visitor clicks "Get newest StarStrings", their browser downloads the file directly from
  raw.githubusercontent.com. Nothing is sent to GitHub except that normal download request.
- Component size and grade (`blueprints/data/components.json`) are read from the game's own data (Game2.dcb)
  with `tools/dcb_components.py`.
