# Sprout Shift

A tactile 2.5D web puzzle game inspired by the Game Boy classic **Kwirk**.

Guide Pip (and Lumi) home to the sunlit terracotta planter across **80 puzzles** spanning four worlds—pushing polyomino blocks into water trenches, spinning linked-gear turnstiles, gliding across one-way floor currents, and coordinating two sprouts together. Built with hand-inked 2.5D Canvas graphics, procedural Web Audio sound effects, unlimited undo (hold to rewind), fullscreen support, and a built-in level editor with an optimal A\* solver.

## Worlds

1. **Sprout Valley** — 20 handcrafted classic puzzles introducing blocks, overhangs, turnstiles, and two-sprout teamwork.
2. **Geared Mechanisms** — 20 puzzles featuring synchronized linked turnstiles and multi-block moats.
3. **One-Way Currents** — 20 puzzles built around directional floor valves and polyomino bridges.
4. **Deep Vault** — 20 cooperative two-sprout puzzles combining gears, currents, and blocks.

## Controls

- **Mobile / Touch**: Swipe to move (tap another sprout to switch), tap the top level plaque to open the stage picker, hold **↶** to rewind, or tap **↺** to reset.
- **Desktop**: `Arrow Keys` or `WASD` to move, `Z` / `Backspace` to undo (hold to rewind), `R` to reset, `Tab` / `Space` to switch sprouts, `[` / `]` for previous/next stage, `Esc` for menu.

## Development

```bash
npm install
npm run dev              # Start local dev server
npm test                 # Verify rules, solver, scoring, and all 80 levels
npm run build            # Type-check and build for production
npm run generate-levels  # Regenerate the 3 procedural worlds
```

## AI Disclosure

This project was developed with AI assistance (code, procedural level tooling, and storybook artwork) under human direction, design, and curation.

## License

[MIT](./LICENSE)
