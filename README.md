# Nautilus Planisphere

An underwater celestial astrolabe puzzle and survival game built with **HTML5 2D Canvas**, **CSS3**, **Vanilla JavaScript**, and the **Web Audio API**. Rotate the bioluminescent brass star-wheel to align multi-node constellation maps, survive crushing abyssal pressure surges, and awaken **The Final Portal**.

## Features

- **5 Escalating Abyssal Sectors**:
  1. **Level 01 – Abyssal Initiation** *(Beginner)*: Two- and three-node planisphere calibration without pressure hazards.
  2. **Level 02 – Crushing Depths** *(Normal)*: Three-node constellation puzzles inside deep-ocean gradients with dynamic pressure surges and emergency venting.
  3. **Level 03 – Trench Labyrinth** *(Medium)*: Interconnected four-node constellations inside violet abyssal trenches with moving hazards and currents.
  4. **Level 04 – Celestial Collapse** *(Hard)*: Five-node multi-stage constellations inside a cosmic abyss with starlight eclipses, tremors, and surge combinations.
  5. **Level 05 – The Final Portal** *(Extreme)*: Seven survival six-node multi-stage challenges starting at critical pressure (`86%`), culminating in the 4-stage *Final Portal Sovereign* encounter, victory summary, achievements, and credits.
- **Procedural Engine & Audio**: HiDPI-aware Canvas 2D renderer, physics/inertia rotation with magnetic alignment snap-assist, atmospheric particles/depth fog, and zero external images or audio files (synthesized Web Audio sonar cues).
- **Persistent Progress & Settings**: Saves unlocked levels, best clear times, survival scores, achievements, and audio/optics preferences cleanly in `localStorage`.

## Technologies Used

- **HTML5 & CSS3** (Responsive desktop and mobile sci-fi HUD & modal system)
- **Vanilla JavaScript** (`globalThis.Nautilus` modular IIFE scripts, zero external npm dependencies)
- **HTML5 2D Canvas & Web Audio API**
- **PowerShell** (`scripts/serve.ps1` dev server & `scripts/build.ps1` zero-dependency production bundler)
- **GitHub Actions** (`.github/workflows/deploy-pages.yml` for GitHub Pages)

## Installation

Clone the repository:

```bash
git clone https://github.com/karthickp8172-lgtm/Nautilus-Planisphere.git
cd "Nautilus Planisphere"
```

Because the game uses modular `<script defer>` tags with no bundler requirement for local execution, you can either run the local server or open `index.html` directly in your browser.

## Development

Start the included local static HTTP server (`http://localhost:4173`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\serve.ps1
```

## Production Build

Generate an optimized static production bundle in `./dist/` (combines all 16 JS modules into `app.bundle.min.js`, minifies CSS into `styles.min.css`, strips development debug globals and comments, and reduces initial asset requests from 17 to 3):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
```

Test the built production output locally:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\serve.ps1 -Port 4174 -Root .\dist
```

## Deployment (GitHub Pages)

The repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) configured for **GitHub Pages** using relative `./` asset paths and `.nojekyll`:

1. Ensure **Settings → Pages → Build and deployment → Source** is set to **GitHub Actions** in the GitHub repository.
2. Push changes to `master` (or run the workflow manually from the **Actions** tab).
3. GitHub Actions builds `./dist` via `pwsh -File ./scripts/build.ps1` and deploys the static bundle cleanly.

## Controls & Gameplay

| Control | Action |
| :--- | :--- |
| **Pointer Drag (on Wheel)** | Rotate the star-wheel astrolabe with radial inertia |
| **A / D** or **Left / Right** | Rotate star-wheel counter-clockwise / clockwise |
| **Hold Shift + Rotate** | Precision fine rotation |
| **E / Enter** | Quick-lock inside alignment zone (triggers warning if misaligned) |
| **V** (or HUD **Vent** button) | Emergency hull pressure purge (`-20%`, 9s cooldown) |
| **W / S** or **Mouse Wheel** | Zoom in / out |
| **Space** | Pause / Resume active gameplay |
| **Esc** | Return to Main Menu / close sub-screens |

**Objective**: Match rotating star apertures cleanly into the fixed celestial sockets (and multi-stage sequences on higher levels) while keeping hull pressure below `100%` critical breach to ignite each sector's portal.
