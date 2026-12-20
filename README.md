# 🌱 Sprout Shift

A tactile, procedurally rendered **2.5D top-down web puzzle game** inspired by the Game Boy classic **Kwirk** (*Puzzle Boy*). Built with Vite + TypeScript + HTML5 Canvas + Web Audio API—zero external image or audio assets—and ready for one-click GitHub Pages hosting.

## Features
- **Classic Kwirk Mechanics** (architected for easy future extensions):
  - Multi-tile pushable blocks (`1×1`, `2×1`, `1×2`, `2×2`) with Kwirk's **overhang & full-drop bridge rule** (blocks only drop into water when *every* cell sits over water).
  - **Rotating Turnstiles** (single-arm, `I`, `L`, `T`, and `+` 4-arm revolving doors) with exact diagonal corner-sweep clearance checks.
  - **Multi-Character Cooperation**: Switch between Pip and Lumi (`Tab`/`Space` or tap on the board) to unlock gates and build bridges for each other.
  - **Unlimited Lossless Undo**: Including **undo-past-Restart**, so an accidental reset is always one tap away from recovery.
- **Desktop & Mobile Friendly**:
  - Keyboard (`Arrow Keys` / `WASD`, `Z`/`U`/`Backspace` Undo, `R` Reset, `Tab`/`Space` Switch)
  - Smooth **continuous drag-stepping swipe controls** (flick for 1 tile, hold-and-drag to glide along corridors and corners) + thumb-zone Undo/Reset bar.
- **20 Handcrafted, Solver-Verified Campaign Levels** across 4 procedural color themes (*Sunlit Courtyard*, *Mossy Cloister*, *Brass Foundry*, *Twilight Terrace*).
- **Map Design & Iteration Toolchain**:
  - Human-readable, Git-friendly **ASCII + JSON** level format (`src/levels/world*.ts`).
  - **Automated CLI BFS Solver (`npm run validate-levels`)**: Guarantees solvability, exact optimal `par`, and catches unused blocks/turnstiles.
  - **Built-In Browser Level Editor**: Paint terrain, drag to create multi-tile blocks, click to toggle turnstile arms, 1-click **Edit ↔ Playtest**, live **in-browser BFS solver + animated solution replay**, JSON import/export, and shareable `#level=...` URLs.

## Quick Start

```bash
npm install
npm run dev
```

## Testing & Level Validation

```bash
npm test              # Runs engine unit tests + verifies all 24 campaign levels
npm run validate-levels  # Prints optimal moves, state counts, and solutions for all levels
npm run build         # Type-checks and builds production bundle into dist/
```

## Deploying to GitHub Pages
This repository includes `.github/workflows/deploy.yml` and `base: './'` in `vite.config.ts`.
Push `main` to GitHub and enable **Settings → Pages → Source: GitHub Actions** to publish automatically.
