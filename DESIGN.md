# Kwirk-Inspired Web Puzzle Game — Design & Implementation Plan

A tactile, procedurally rendered web puzzle game inspired by the Game Boy classic **Kwirk** (*Puzzle Boy*), engineered for smooth desktop and mobile play, effortless level iteration, and zero-friction GitHub Pages deployment.

---

## 1. Core Gameplay & Kwirk Mechanics

Every level is played on a discrete 2D grid. The objective is to guide **all active characters** to the exit stairs.

### Signature Pieces & Exact Rules
1. **Terrain**
   - **Floor (`.`)**: Walkable surface.
   - **Wall (`#`)**: Solid obstacle blocking characters, blocks, and turnstile arms.
   - **Pit / Water (`~`)**: Impassable to characters. Blocks interact with pits (see below); turnstile arms can swing freely *over* pits.
   - **Exit Stairs (`E`)**: Goal tile. When a character steps onto `E`, they exit the stage (and are removed from the board in multi-character levels). Pushable blocks cannot be pushed onto `E`.
2. **Multi-Tile Pushable Blocks (`A`–`Z`)**
   - Blocks can be `1×1`, `2×1`, `1×2`, `2×2`, or arbitrary connected polyominoes.
   - Pushing any face of a block slides the entire rigid block 1 tile in the push direction if all newly occupied target cells are free of walls, other blocks, turnstiles, exits, and other characters.
   - **Kwirk's Signature Overhang & Bridge Rule**:
     - If a block is pushed such that **all** of its cells lie over pits (`~`), the block **drops in**, filling those pit cells and converting them permanently (until undone) into walkable bridge/floor tiles.
     - If **at least one** cell of a multi-tile block remains over solid floor (`.`), the block **stays upright** on the surface—allowing long blocks to slide *across* narrow pits without falling in.
3. **Rotating Turnstiles (Swivel Gates)**
   - Fixed **pivot post** occupying one grid cell, with 1 to 4 arms extending 1 tile in cardinal directions (`N`, `E`, `S`, `W`) — forming single-arm, `I`, `L`, `T`, and `+` turnstiles.
   - Walking perpendicularly into an arm pushes it, rotating the entire turnstile **90°** around its pivot (clockwise or counter-clockwise depending on push side) while the player steps into the tile the arm just vacated.
   - **Exact Clearance Rule**: Rotation succeeds only if, for *every* arm on the turnstile, both its **destination cardinal cell** and the **swept diagonal corner cell** between its old and new positions are free of walls, blocks, other pivots, other turnstile arms, and other characters. Arms *may* sweep over pits and empty exits.
   - Turnstiles do not push blocks or chain-rotate other turnstiles; collisions cleanly block the move with subtle tactile bump feedback.
4. **Multi-Character Cooperation**
   - Later worlds introduce 2+ playable characters (`1`, `2`, ...).
   - Players switch the active character anytime (`Tab` / `Space` on desktop; tap the other character or HUD pill on mobile).
   - Characters act as solid obstacles to each other and to blocks/turnstiles until they reach the exit stairs. All characters must exit to clear the level.
5. **Unlimited, Lossless Undo (Including Undo-Past-Restart)**
   - Every valid move pushes an immutable board snapshot onto the undo stack (board states are tiny, guaranteeing 100% deterministic restoration of dropped blocks, rotated turnstiles, exited characters, and move count).
   - **Restart (`R`) is also undoable**: accidentally tapping Restart never destroys a 50-move attempt—a single tap of Undo restores the previous board state.

---

## 2. 2D vs 3D Decision & Procedural Visuals / Audio

### Choice: Stylized 2.5D Top-Down on HTML5 2D Canvas
Full 3D WebGL is **not** recommended here; an orthographic **2.5D top-down 2D Canvas** is decisively better for a Kwirk-style grid puzzle:
- **Zero spatial ambiguity**: Orthographic projection guarantees perfect tile alignment—players instantly judge whether a `2×1` block fits a `2×1` pit or whether a turnstile arm clears a corner, even on small phone screens.
- **Tactile depth without perspective clutter**: Extruding walls, blocks, and turnstiles vertically by ~18% of tile size with beveled top faces, darkened side skirts, and soft ambient occlusion shadows gives a warm "handcrafted wooden puzzle box / miniature diorama" feel.
- **Tiny footprint & universal performance**: Zero WebGL/Three.js bundle overhead, no mobile GPU context-loss bugs, razor-sharp DPR scaling, instant loading on GitHub Pages, and silky 60fps.

### Procedural Graphics Pipeline (Zero External Image Assets)
- **Offscreen Texture Cache**: Procedural subtle grain/stone/wood micro-textures generated once onto offscreen canvases on theme load, so every frame renders fast.
- **Theme Palettes per World**:
  1. *Sunlit Courtyard* (warm limestone, terracotta blocks, clear turquoise pools, walnut & brass turnstiles)
  2. *Mossy Cloister* (slate floor, jade & ochre blocks, deep emerald water, weathered bronze)
  3. *Brass Foundry* (charcoal tile, copper & amber blocks, glowing lava/oil chasms, brushed steel)
  4. *Twilight Terrace* (indigo stone, coral & ivory blocks, starlit pools, pale gold turnstiles)
- **Visual Clarity by Design**:
  - Pushable blocks are color-coded subtly by shape/group with recessed edge seams so contiguous multi-tile blocks read unmistakably as a single solid piece.
  - Filled-in pits show a recessed flush "sunken block" surface with subtle trim so players still see where bridges were created.
  - Turnstiles feature a bolted brass central hub, chamfered wooden/metal arms, and subtle directional arc hints on hover/focus.
  - **Expressive Procedural Characters**: Cute enamel/botanical figurines (subtle nod to Kwirk's quirky mascot vibe) with blinking eyes that look in the last movement direction, subtle idle breathing, squash-and-stretch hop on move, and a celebratory bounce on exiting.
- **Juice & Feedback**:
  - Smooth spring/ease-out interpolation for slides and 90° arc rotations (input-buffered so rapid inputs never feel sluggish!).
  - Particle effects: dust puffs on block push, water/sparkle splash when a block drops into a pit, gentle bump shake on blocked pushes, confetti burst on level clear.

### Procedural Soundscape (Web Audio API)
Zero external `.mp3`/`.wav` assets—synthesized dynamically with Web Audio oscillators & filtered noise:
- Soft wooden thud on footsteps
- Heavy stone/wood slide on pushing a block
- Crisp mechanical ratchet click on turnstile 90° rotation
- Resonant *plunk + ripple* when a block fills a pit
- Soft rewind blip on Undo & ascending harmonic chime on level clear
- Persistent mute toggle in HUD

---

## 3. Desktop & Mobile UX and Controls

### Mobile-First Layout & Swipe Interface
- Fits cleanly inside `100dvh` with `overflow: hidden` and `touch-action: none` on the canvas—zero accidental pull-to-refresh or rubber-band scrolling.
- **Continuous Drag-Stepping Swipe**:
  - Quick flick in any cardinal direction = 1 discrete step.
  - Holding and continuing to drag past a tuned threshold (~32–40px per step, responsive to tile size) smoothly steps tile-by-tile along corridors and bends around corners without lifting your thumb.
  - Subtle floating directional indicator or character lean gives instant visual confirmation of swipe registration.
- **Thumb-Zone Controls**: Clean bottom action bar with large tap targets for **Undo** (tap once, or press-and-hold for rapid rewind), **Restart**, **Switch Character** (only shown on multi-character maps), and **Level Select**.
- Direct **tap on an inactive character** on the board switches control to them immediately.

### Desktop Controls
- `Arrow Keys` / `WASD`: Move (with responsive initial repeat delay + comfortable repeat rate)
- `Z` / `U` / `Backspace`: Undo (supports hold-to-rewind)
- `R`: Restart (undoable!)
- `Space` / `Tab`: Switch active character
- `N` / `P`: Next / Previous level
- Mouse drag-swipe also works seamlessly on desktop trackpads/mice.

---

## 4. Map Format & Level Iteration Workflow

Great puzzle games live or die by how fast and reliably you can design, test, break, and refine levels.

### Human-Readable, Git-Friendly Level Format
Levels are stored as clean TypeScript/JSON modules combining a **visual ASCII grid** with minimal structured metadata:

```json
{
  "id": "w2-03-crossroads",
  "world": 2,
  "name": "Crossroads",
  "par": 18,
  "grid": [
    "#########",
    "#1..~..E#",
    "#.AA~...#",
    "#...*...#",
    "#...~...#",
    "#########"
  ],
  "turnstiles": [
    { "x": 4, "y": 3, "arms": ["N", "E", "W"] }
  ]
}
```

**Grid Legend**:
- `#` Wall, `.` Floor, `~` Pit, `E` Exit
- `1`, `2`, `3` Starting positions of playable characters
- `A`–`Z` Pushable blocks (connected identical letters automatically form a single multi-tile rigid block—e.g. `AA` is a `2×1` block, a 2×2 square of `B`s is a `2×2` block)
- `*` Turnstile pivot (arms explicitly listed in `turnstiles` so adjacent turnstiles never conflict or become ambiguous in ASCII)

**Why this format shines**:
- You can visually read the entire puzzle directly in any code editor or Git diff.
- Editing a wall or shifting a block by 1 tile takes 2 seconds.
- Zero fragile coordinate math for terrain or blocks.

### Two-Part Iteration & Verification Toolchain
1. **Automated Headless Puzzle Solver (`npm run validate-levels`)**:
   - Because the simulation engine (`src/engine/`) is pure TypeScript with zero DOM/Canvas dependencies, a Node CLI BFS solver verifies every level automatically:
     - **Solvability guarantee**: Fails validation if a level has no solution.
     - **Exact Optimal Par**: Computes the true minimum move count and prints the optimal move string (e.g., `RRDUL...`).
     - **Design Diagnostics**: Reports total reachable states, whether every turnstile/block was actually needed in the optimal solution (immediately catching accidental shortcuts / "cheese"!), and warns if an edit made a puzzle unexpectedly trivial.
2. **Built-In In-Browser Level Editor (`Edit ↔ Playtest`)**:
   - Accessible directly from the game menu (or `#editor` URL hash).
   - **Tools**: Paint Floor / Wall / Pit / Exit / Characters, drag-to-place rectangular Blocks (auto-assigns letters `A`–`Z`), click to place Turnstile pivots and toggle each `N/E/S/W` arm, resize grid dimensions cleanly.
   - **Instant Playtest Toggle**: One click switches the canvas from Editor to live Playtest (and back to your exact draft without losing edits).
   - **In-Browser Live Solver Button**: Runs an async/chunked BFS right in the browser, displaying *"Solvable in 22 moves"* (with an optional **"Watch Solution"** animated playback!) or *"Unsolvable"*.
   - **Import / Export / Share**: Copy/paste level JSON straight into the repo's level files, or generate a compact URL-hash link to share custom levels via GitHub Pages.

### Campaign Structure (24–28 Handcrafted, Solver-Verified Levels)
- **World 1 — Foundations** (6 levels): 1×1 blocks, pit filling, `2×1` overhang bridging, avoiding dead-end corners.
- **World 2 — Turnstiles** (6 levels): Single-arm, `I`, `L`, `T`, and `+` swivel gates, sweeping over pits, planning entry sides.
- **World 3 — Clockwork** (7 levels): Deep interplay between pushable blocks and turnstiles (using blocks to bridge access to the back of a gate, clearing swing arcs, parking blocks out of a turnstile's diagonal sweep).
- **World 4 — Teamwork** (6 levels): Two-character puzzles where Character 1 and Character 2 open turnstiles and push blocks for each other before both reach the exit.

---

## 5. Technical Architecture & GitHub Pages Hosting

### Tech Stack
- **Vite + TypeScript** (strict mode, fast HMR, tiny production bundle)
- **HTML5 2D Canvas + Minimal Semantic DOM HUD** (crisp buttons/menus, accessible typography, zero heavy UI framework dependencies)
- **Vitest** for unit tests + level validation suite
- **GitHub Actions** (`.github/workflows/deploy.yml`) building and deploying `dist/` to GitHub Pages with `base: './'`

### Project Structure
```text
KwirkInspired/
├── .github/workflows/deploy.yml   # Automated GitHub Pages deployment
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.ts                    # App bootstrap & screen routing
│   ├── engine/
│   │   ├── types.ts               # Immutable LevelDef, GameState, MoveResult
│   │   ├── parser.ts              # ASCII + metadata parser & serializer
│   │   ├── rules.ts               # Pure move, block push, overhang, turnstile sweep, undo
│   │   └── solver.ts              # Fast BFS optimal solver & level analyzer
│   ├── levels/
│   │   ├── index.ts               # Campaign registry & world metadata
│   │   ├── world1.ts              # Foundations
│   │   ├── world2.ts              # Turnstiles
│   │   ├── world3.ts              # Clockwork
│   │   └── world4.ts              # Teamwork
│   ├── render/
│   │   ├── themes.ts              # Procedural color palettes per world
│   │   ├── textures.ts            # Offscreen procedural texture generator
│   │   ├── renderer.ts            # 2.5D top-down Canvas renderer & animations
│   │   └── particles.ts           # Dust, splash, bump, and clear particles
│   ├── audio/
│   │   └── synth.ts               # Web Audio API procedural sound effects
│   ├── input/
│   │   ├── keyboard.ts            # Desktop controls & repeat handling
│   │   └── touch.ts               # Mobile continuous drag-stepping swipe handler
│   ├── storage/
│   │   └── progress.ts            # LocalStorage save data (clears, best moves, prefs)
│   └── ui/
│       ├── gameView.ts            # HUD, level select, victory modal
│       └── editorView.ts          # Interactive level editor + live solver + URL sharing
├── scripts/
│   └── validate-levels.ts         # CLI level solvability & par report script
└── tests/
    ├── rules.test.ts              # Edge-case unit tests for all Kwirk mechanics
    └── levels.test.ts             # Verifies every campaign level is solvable & matches par
```

---

## 6. Phased Implementation & Commit Roadmap

Each phase produces clean, reviewable, atomic Git commits:
1. **Phase 1 — Project Scaffold & Tooling**: Vite + TypeScript + Vitest setup, GitHub Pages config & deploy workflow.
2. **Phase 2 — Pure Puzzle Engine & Tests**: Level parser/serializer, immutable state & undo-past-restart, multi-tile blocks + overhang/pit-fill rules, turnstile 90° sweep collision, multi-character support, and comprehensive unit tests.
3. **Phase 3 — BFS Solver & Level Validator CLI**: Headless BFS solver, par calculator, cheese/unused-piece diagnostics, `npm run validate-levels`.
4. **Phase 4 — Procedural 2.5D Renderer, Particles & Audio**: World themes, offscreen textures, beveled 2.5D tiles, animated blocks/turnstiles/characters, Web Audio synth.
5. **Phase 5 — Desktop & Mobile Play Experience**: Responsive viewport, continuous drag-step swipe controls, keyboard controls, HUD, level select, localStorage persistence.
6. **Phase 6 — Built-in Level Editor & URL Sharing**: Interactive tile/block/turnstile editor, instant Edit ↔ Playtest toggle, live in-browser solver & solution playback, JSON/URL import & export.
7. **Phase 7 — Campaign Design & Final Polish**: Handcrafted 4-world campaign (25+ solver-verified puzzles), automated + interactive verification on desktop and mobile viewports, production build check.
