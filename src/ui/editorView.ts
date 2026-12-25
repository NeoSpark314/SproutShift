import { AudioSynth } from '../audio/synth.ts';
import { parseLevel, serializeStateToLevel, sortCells, sortDirections } from '../engine/parser.ts';
import { GameSession } from '../engine/session.ts';
import { solveLevel, SolveResult, SolverStep } from '../engine/solver.ts';
import {
  Block,
  DIR_DELTA,
  Direction,
  DIRECTIONS,
  GameState,
  getOneWayDir,
  LevelDef,
  oneWayTileForDir,
  Player,
  Pos,
  posEq,
  rotateDir,
  TileType,
  Turnstile,
} from '../engine/types.ts';
import { attachKeyboardControls } from '../input/keyboard.ts';
import { attachSwipeControls } from '../input/touch.ts';
import { getWorldInfo, WORLDS } from '../levels/index.ts';
import { GameRenderer } from '../render/renderer.ts';
import { loadProgress } from '../storage/progress.ts';
import { encodeLevelToHash } from '../storage/share.ts';

type EditorTool =
  | 'wall'
  | 'floor'
  | 'pit'
  | 'exit'
  | 'oneway'
  | 'block'
  | 'turnstile'
  | 'gearlink'
  | 'player1'
  | 'player2';

export interface EditorViewCallbacks {
  onBackToGame: (levelToPlay?: LevelDef) => void;
}

const BLOCK_LETTERS = 'ABCDFGHIJKLMNOPQRSTUVWXYZ'; // 'E' reserved for Exit

function nextAvailableBlockLetter(blocks: readonly Block[]): string | null {
  const used = new Set(blocks.map((b) => b.id));
  for (const ch of BLOCK_LETTERS) {
    if (!used.has(ch)) return ch;
  }
  return null;
}

function makeBlankLevel(w = 9, h = 7): LevelDef {
  const grid: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) row += '#';
      else if (x === 1 && y === Math.floor(h / 2)) row += '1';
      else if (x === w - 2 && y === Math.floor(h / 2)) row += 'E';
      else row += '.';
    }
    grid.push(row);
  }
  return {
    id: `custom-${Date.now().toString(36)}`,
    world: 1,
    name: 'Untitled Puzzle',
    grid,
  };
}

export class EditorView {
  private root: HTMLElement;
  private callbacks: EditorViewCallbacks;
  private audio: AudioSynth;

  private mode: 'edit' | 'playtest' = 'edit';
  private tool: EditorTool = 'wall';
  private draftState: GameState;
  private meta: { id: string; world: number; name: string; par?: number };

  private playSession: GameSession | null = null;
  private lastSolve: SolveResult | null = null;
  private replayTimer: number | null = null;

  private canvas!: HTMLCanvasElement;
  private renderer!: GameRenderer;
  private rafId: number | null = null;

  private hoverCell: Pos | null = null;
  private dragStart: Pos | null = null;
  private dragCells: Pos[] = [];
  private isPainting = false;

  // DOM refs
  private nameInput!: HTMLInputElement;
  private worldSelect!: HTMLSelectElement;
  private sizeLabelEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private modeBtn!: HTMLButtonElement;
  private watchBtn!: HTMLButtonElement;
  private toolbarEl!: HTMLElement;
  private playControlsEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private modalHostEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer: number | null = null;

  private cleanups: Array<() => void> = [];

  constructor(root: HTMLElement, initialLevel: LevelDef, callbacks: EditorViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    const progress = loadProgress();
    this.audio = new AudioSynth(progress.muted);

    this.meta = {
      id: initialLevel.id || `custom-${Date.now().toString(36)}`,
      world: initialLevel.world || 1,
      name: initialLevel.name || 'Custom Level',
      par: initialLevel.par,
    };
    this.draftState = parseLevel(initialLevel);

    this.buildDom();
    this.renderer = new GameRenderer(this.canvas);
    this.applyTheme();
    this.attachInputs();
    this.updateUi();
    this.startLoop();
  }

  private buildDom(): void {
    const worldOpts = WORLDS.map(
      (w) => `<option value="${w.id}">W${w.id}: ${w.name}</option>`,
    ).join('');

    this.root.innerHTML = `
      <div class="app-shell">
        <header class="top-bar">
          <div class="brand-group">
            <button class="btn" data-ref="backBtn">← Menu</button>
            <input class="editor-input" data-ref="nameInput" type="text" maxlength="32" style="width:155px;" placeholder="Level name" />
            <select class="editor-input" data-ref="worldSelect">${worldOpts}</select>
          </div>
          <div class="top-actions">
            <button class="btn btn-primary" data-ref="modeBtn">▶ Playtest</button>
            <button class="btn" data-ref="solveBtn" title="Run BFS Solver">⚡ Solve</button>
            <button class="btn" data-ref="watchBtn" hidden>▶ Replay</button>
            <button class="btn" data-ref="jsonBtn">JSON</button>
            <button class="btn" data-ref="shareBtn">Share</button>
          </div>
        </header>

        <div class="editor-toolbar" data-ref="toolbar">
          <button class="btn" data-tool="wall"># Wall</button>
          <button class="btn" data-tool="floor">. Floor</button>
          <button class="btn" data-tool="pit">~ Pit</button>
          <button class="btn" data-tool="exit">E Exit</button>
          <button class="btn" data-tool="oneway">➜ Arrow</button>
          <button class="btn" data-tool="block">▣ Block (drag)</button>
          <button class="btn" data-tool="turnstile">✦ Turnstile</button>
          <button class="btn" data-tool="gearlink">⚙ Link</button>
          <button class="btn" data-tool="player1">🌱 P1</button>
          <button class="btn" data-tool="player2">🍋 P2</button>
          <span class="tool-divider"></span>
          <span class="controls-tip" data-ref="sizeLabel" style="display:inline;"></span>
          <button class="btn btn-icon" data-resize="w-" title="Narrower">W-</button>
          <button class="btn btn-icon" data-resize="w+" title="Wider">W+</button>
          <button class="btn btn-icon" data-resize="h-" title="Shorter">H-</button>
          <button class="btn btn-icon" data-resize="h+" title="Taller">H+</button>
          <button class="btn" data-ref="blankBtn">New</button>
        </div>

        <main class="stage-wrap">
          <canvas class="game-canvas" data-ref="canvas"></canvas>
        </main>

        <footer class="bottom-bar">
          <div class="editor-status" data-ref="status"></div>
          <div class="bottom-group" data-ref="playControls" hidden>
            <button class="btn" data-ref="undoBtn">↶ Undo</button>
            <button class="btn" data-ref="resetBtn">↺ Reset</button>
            <button class="btn" data-ref="switchBtn">⇄ Switch</button>
          </div>
        </footer>

        <div data-ref="modalHost"></div>
        <div class="toast" data-ref="toast" hidden></div>
      </div>
    `;

    const q = <T extends HTMLElement>(ref: string): T =>
      this.root.querySelector(`[data-ref="${ref}"]`) as T;

    this.canvas = q<HTMLCanvasElement>('canvas');
    this.nameInput = q<HTMLInputElement>('nameInput');
    this.worldSelect = q<HTMLSelectElement>('worldSelect');
    this.sizeLabelEl = q('sizeLabel');
    this.statusEl = q('status');
    this.modeBtn = q<HTMLButtonElement>('modeBtn');
    this.watchBtn = q<HTMLButtonElement>('watchBtn');
    this.toolbarEl = q('toolbar');
    this.playControlsEl = q('playControls');
    this.undoBtn = q<HTMLButtonElement>('undoBtn');
    this.modalHostEl = q('modalHost');
    this.toastEl = q('toast');

    this.nameInput.value = this.meta.name;
    this.worldSelect.value = String(this.meta.world);

    this.nameInput.addEventListener('input', () => {
      this.meta.name = this.nameInput.value.trim() || 'Untitled Puzzle';
    });
    this.worldSelect.addEventListener('change', () => {
      this.meta.world = Number(this.worldSelect.value) || 1;
      this.applyTheme();
    });

    q<HTMLButtonElement>('backBtn').addEventListener('click', () => {
      this.stopReplay();
      this.callbacks.onBackToGame();
    });

    this.modeBtn.addEventListener('click', () => this.toggleMode());
    q<HTMLButtonElement>('solveBtn').addEventListener('click', () => this.runSolver());
    this.watchBtn.addEventListener('click', () => this.startReplay());
    q<HTMLButtonElement>('jsonBtn').addEventListener('click', () => this.openJsonModal());
    q<HTMLButtonElement>('shareBtn').addEventListener('click', () => this.copyShareUrl());
    q<HTMLButtonElement>('blankBtn').addEventListener('click', () => {
      this.stopReplay();
      const blank = makeBlankLevel(9, 7);
      this.meta = { id: blank.id, world: this.meta.world, name: blank.name };
      this.nameInput.value = this.meta.name;
      this.draftState = parseLevel(blank);
      this.invalidateSolve();
      this.updateUi();
    });

    this.undoBtn.addEventListener('click', () => this.playUndo());
    q<HTMLButtonElement>('resetBtn').addEventListener('click', () => this.playReset());
    q<HTMLButtonElement>('switchBtn').addEventListener('click', () => this.playSwitch());

    this.toolbarEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tool = btn.dataset.tool as EditorTool;
        this.updateUi();
      });
    });

    this.toolbarEl.querySelectorAll<HTMLButtonElement>('[data-resize]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = btn.dataset.resize;
        if (op === 'w-') this.resizeGrid(-1, 0);
        else if (op === 'w+') this.resizeGrid(1, 0);
        else if (op === 'h-') this.resizeGrid(0, -1);
        else if (op === 'h+') this.resizeGrid(0, 1);
      });
    });
  }

  private applyTheme(): void {
    const info = getWorldInfo(this.meta.world);
    this.renderer.setTheme(info.themeId);
  }

  private getCurrentLevelDef(): LevelDef {
    return serializeStateToLevel(this.draftState, this.meta);
  }

  private invalidateSolve(): void {
    this.lastSolve = null;
    this.meta.par = undefined;
  }

  private attachInputs(): void {
    // Playtest keyboard & swipe controls
    this.cleanups.push(
      attachKeyboardControls({
        isEnabled: () => this.mode === 'playtest' && this.modalHostEl.innerHTML === '',
        onMove: (dir) => this.playMove(dir),
        onUndo: () => this.playUndo(),
        onRestart: () => this.playReset(),
        onSwitch: () => this.playSwitch(),
      }),
    );

    this.cleanups.push(
      attachSwipeControls(this.canvas, {
        isEnabled: () => this.mode === 'playtest' && this.modalHostEl.innerHTML === '',
        getTileSize: () => this.renderer.getMetrics().tileSize,
        onMove: (dir) => this.playMove(dir),
        onTap: (cx, cy) => {
          if (!this.playSession) return;
          const pos = this.renderer.screenToGrid(cx, cy, this.playSession.state);
          if (!pos) return;
          const idx = this.playSession.state.players.findIndex(
            (p) => !p.exited && posEq(p.pos, pos),
          );
          if (idx >= 0 && idx !== this.playSession.state.activePlayerIndex) {
            this.playSwitch(idx);
          }
        },
      }),
    );

    // Editor painting pointer events
    const onPointerDown = (e: PointerEvent): void => {
      if (this.mode !== 'edit') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const cell = this.renderer.screenToGrid(e.clientX, e.clientY, this.draftState);
      if (!cell) return;
      this.hoverCell = cell;

      if (this.tool === 'block') {
        this.dragStart = cell;
        this.dragCells = [cell];
      } else if (this.tool === 'turnstile') {
        this.applyTurnstileClick(cell);
      } else if (this.tool === 'gearlink') {
        this.applyGearLinkClick(cell);
      } else if (this.tool === 'oneway') {
        this.applyOneWayClick(cell);
      } else {
        this.isPainting = true;
        this.applySimpleTool(cell);
      }
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (this.mode !== 'edit') return;
      const cell = this.renderer.screenToGrid(e.clientX, e.clientY, this.draftState);
      this.hoverCell = cell;
      if (!cell) return;

      if (this.tool === 'block' && this.dragStart) {
        const minX = Math.min(this.dragStart.x, cell.x);
        const maxX = Math.max(this.dragStart.x, cell.x);
        const minY = Math.min(this.dragStart.y, cell.y);
        const maxY = Math.max(this.dragStart.y, cell.y);
        const cells: Pos[] = [];
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            cells.push({ x, y });
          }
        }
        this.dragCells = cells;
      } else if (this.isPainting) {
        this.applySimpleTool(cell);
      }
    };

    const onPointerUp = (): void => {
      if (this.mode !== 'edit') return;
      if (this.tool === 'block' && this.dragStart && this.dragCells.length > 0) {
        this.stampBlock(this.dragCells);
      }
      this.dragStart = null;
      this.dragCells = [];
      this.isPainting = false;
    };

    const onPointerLeave = (): void => {
      this.hoverCell = null;
      this.isPainting = false;
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointerleave', onPointerLeave);

    this.cleanups.push(() => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      this.canvas.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      this.canvas.removeEventListener('pointerleave', onPointerLeave);
    });

    const onResize = (): void => this.renderer.resize();
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));
  }

  private clearEntitiesAt(state: GameState, pos: Pos): GameState {
    const blocks = state.blocks.filter((b) => !b.cells.some((c) => posEq(c, pos)));
    const turnstiles = state.turnstiles.filter((t) => !posEq(t.pivot, pos));
    return { ...state, blocks, turnstiles };
  }

  private applySimpleTool(pos: Pos): void {
    const idx = pos.y * this.draftState.width + pos.x;
    let next = this.draftState;

    if (this.tool === 'wall' || this.tool === 'floor' || this.tool === 'pit' || this.tool === 'exit') {
      next = this.clearEntitiesAt(next, pos);
      // Do not erase Player 1 if painting wall/pit over them; just skip
      if (
        (this.tool === 'wall' || this.tool === 'pit') &&
        next.players.some((p) => posEq(p.pos, pos))
      ) {
        return;
      }
      const tiles = [...next.tiles];
      tiles[idx] = this.tool as TileType;
      next = { ...next, tiles };
    } else if (this.tool === 'player1' || this.tool === 'player2') {
      const pid = this.tool === 'player1' ? 1 : 2;
      next = this.clearEntitiesAt(next, pos);
      const tiles = [...next.tiles];
      if (tiles[idx] === 'wall' || tiles[idx] === 'pit') tiles[idx] = 'floor';

      const existingIdx = next.players.findIndex((p) => p.id === pid);
      let players: Player[];
      if (existingIdx >= 0) {
        // Clicking P2 on its own tile removes P2 (handy toggle!)
        if (pid === 2 && posEq(next.players[existingIdx].pos, pos)) {
          players = next.players.filter((p) => p.id !== 2);
        } else {
          players = next.players.map((p) => (p.id === pid ? { ...p, pos, exited: false } : p));
        }
      } else {
        players = [...next.players, { id: pid, pos, facing: 'S' as Direction, exited: false }].sort(
          (a, b) => a.id - b.id,
        );
      }
      next = { ...next, tiles, players };
    }

    this.draftState = next;
    this.invalidateSolve();
    this.updateUi();
  }

  private stampBlock(cells: readonly Pos[]): void {
    // Reject if overlapping wall, exit, player, or pivot
    for (const c of cells) {
      const t = this.draftState.tiles[c.y * this.draftState.width + c.x];
      if (t === 'wall' || t === 'exit') {
        this.showToast('Blocks cannot overlap walls or exits');
        return;
      }
      if (this.draftState.players.some((p) => posEq(p.pos, c))) return;
      if (this.draftState.turnstiles.some((ts) => posEq(ts.pivot, c))) return;
    }

    // If clicking a single tile that already has a block, delete that block
    if (cells.length === 1) {
      const hit = this.draftState.blocks.find((b) => b.cells.some((c) => posEq(c, cells[0])));
      if (hit) {
        this.draftState = {
          ...this.draftState,
          blocks: this.draftState.blocks.filter((b) => b.id !== hit.id),
        };
        this.invalidateSolve();
        this.updateUi();
        return;
      }
    }

    // Remove overlapping blocks, then create new rigid block
    const remainingBlocks = this.draftState.blocks.filter(
      (b) => !b.cells.some((bc) => cells.some((c) => posEq(bc, c))),
    );
    const id = nextAvailableBlockLetter(remainingBlocks);
    if (!id) {
      this.showToast('Maximum number of distinct blocks reached');
      return;
    }

    // Parse via serializer round-trip so colorIndex matches engine rules
    const tempState: GameState = {
      ...this.draftState,
      blocks: [
        ...remainingBlocks,
        { id, kind: 'standard', cells: sortCells(cells), colorIndex: 0 },
      ],
    };
    this.draftState = parseLevel(serializeStateToLevel(tempState, this.meta));
    this.invalidateSolve();
    this.updateUi();
  }

  private applyOneWayClick(pos: Pos): void {
    const idx = pos.y * this.draftState.width + pos.x;
    const curTile = this.draftState.tiles[idx];
    const curDir = getOneWayDir(curTile);
    const nextDir: Direction = curDir ? rotateDir(curDir, 1) : 'E';
    let next = this.clearEntitiesAt(this.draftState, pos);
    const tiles = [...next.tiles];
    tiles[idx] = oneWayTileForDir(nextDir);
    next = { ...next, tiles };
    this.draftState = next;
    this.invalidateSolve();
    this.updateUi();
  }

  private applyGearLinkClick(pos: Pos): void {
    const pivotHit = this.draftState.turnstiles.find((ts) => posEq(ts.pivot, pos));
    if (!pivotHit) {
      this.showToast('Click a turnstile hub to cycle its linked gear color');
      return;
    }
    const nextGroup =
      pivotHit.linkGroup === undefined ? 1 : pivotHit.linkGroup >= 2 ? undefined : pivotHit.linkGroup + 1;
    this.draftState = {
      ...this.draftState,
      turnstiles: this.draftState.turnstiles.map((ts) =>
        ts.id === pivotHit.id
          ? {
              id: ts.id,
              pivot: ts.pivot,
              arms: ts.arms,
              ...(nextGroup !== undefined ? { linkGroup: nextGroup } : {}),
            }
          : ts,
      ),
    };
    this.invalidateSolve();
    this.updateUi();
  }

  private applyTurnstileClick(pos: Pos): void {
    const t = this.draftState.tiles[pos.y * this.draftState.width + pos.x];

    // 1. Clicking an existing pivot rotates its arms CW (or removes if no arms)
    const pivotHit = this.draftState.turnstiles.find((ts) => posEq(ts.pivot, pos));
    if (pivotHit) {
      const rotated = pivotHit.arms.map(
        (a) => DIRECTIONS[(DIRECTIONS.indexOf(a) + 1) % 4],
      );
      this.draftState = {
        ...this.draftState,
        turnstiles: this.draftState.turnstiles.map((ts) =>
          ts.id === pivotHit.id ? { ...ts, arms: sortDirections(rotated) } : ts,
        ),
      };
      this.invalidateSolve();
      this.updateUi();
      return;
    }

    // 2. Clicking a cardinal neighbor of an existing pivot toggles that arm!
    for (const ts of this.draftState.turnstiles) {
      for (const dir of DIRECTIONS) {
        const d = DIR_DELTA[dir];
        if (ts.pivot.x + d.x === pos.x && ts.pivot.y + d.y === pos.y) {
          const hasArm = ts.arms.includes(dir);
          const nextArms: Direction[] = hasArm
            ? ts.arms.filter((a) => a !== dir)
            : sortDirections([...ts.arms, dir]);

          const nextTurnstiles: Turnstile[] =
            nextArms.length === 0
              ? this.draftState.turnstiles.filter((item) => item.id !== ts.id)
              : this.draftState.turnstiles.map((item) =>
                  item.id === ts.id ? { ...item, arms: nextArms } : item,
                );

          this.draftState = { ...this.draftState, turnstiles: nextTurnstiles };
          this.invalidateSolve();
          this.updateUi();
          return;
        }
      }
    }

    // 3. Otherwise place a new turnstile pivot (defaults to N + E arms)
    if (t === 'wall' || t === 'exit') {
      this.showToast('Place turnstiles on floor or pit tiles');
      return;
    }
    if (this.draftState.players.some((p) => posEq(p.pos, pos))) return;

    const cleaned = this.clearEntitiesAt(this.draftState, pos);
    const newTs: Turnstile = {
      id: `T${cleaned.turnstiles.length + 1}`,
      pivot: pos,
      arms: ['N', 'E'],
    };
    this.draftState = {
      ...cleaned,
      turnstiles: [...cleaned.turnstiles, newTs],
    };
    this.invalidateSolve();
    this.updateUi();
  }

  private resizeGrid(dw: number, dh: number): void {
    const newW = Math.max(5, Math.min(15, this.draftState.width + dw));
    const newH = Math.max(5, Math.min(12, this.draftState.height + dh));
    if (newW === this.draftState.width && newH === this.draftState.height) return;

    const tiles: TileType[] = new Array<TileType>(newW * newH).fill('floor');
    for (let y = 0; y < newH; y++) {
      for (let x = 0; x < newW; x++) {
        if (x === 0 || y === 0 || x === newW - 1 || y === newH - 1) {
          tiles[y * newW + x] = 'wall';
        } else if (x < this.draftState.width - 1 && y < this.draftState.height - 1) {
          tiles[y * newW + x] = this.draftState.tiles[y * this.draftState.width + x];
        } else {
          tiles[y * newW + x] = 'floor';
        }
      }
    }

    const inInner = (p: Pos): boolean => p.x >= 1 && p.x < newW - 1 && p.y >= 1 && p.y < newH - 1;
    const blocks = this.draftState.blocks.filter((b) => b.cells.every(inInner));
    const turnstiles = this.draftState.turnstiles.filter((t) => inInner(t.pivot));
    const players = this.draftState.players.map((p) => ({
      ...p,
      pos: {
        x: Math.max(1, Math.min(newW - 2, p.pos.x)),
        y: Math.max(1, Math.min(newH - 2, p.pos.y)),
      },
    }));

    this.draftState = {
      ...this.draftState,
      width: newW,
      height: newH,
      tiles,
      blocks,
      turnstiles,
      players,
    };
    this.invalidateSolve();
    this.updateUi();
  }

  private toggleMode(): void {
    this.stopReplay();
    if (this.mode === 'edit') {
      try {
        const levelDef = this.getCurrentLevelDef();
        this.playSession = new GameSession(levelDef);
        this.mode = 'playtest';
        this.hoverCell = null;
        this.dragStart = null;
        this.dragCells = [];
        this.renderer.clearAnimations();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Invalid level');
        return;
      }
    } else {
      this.mode = 'edit';
      this.playSession = null;
      this.renderer.clearAnimations();
    }
    this.updateUi();
  }

  private runSolver(): void {
    this.stopReplay();
    try {
      const def = this.getCurrentLevelDef();
      const res = solveLevel(def, { maxStates: 45_000 });
      this.lastSolve = res;
      if (res.solvable && res.optimalMoves !== null) {
        this.meta.par = res.optimalMoves;
        this.audio.playSwitch();
      } else {
        this.audio.playBump();
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Could not solve level');
    }
    this.updateUi();
  }

  private startReplay(): void {
    if (!this.lastSolve?.solvable || !this.lastSolve.solution) return;
    this.stopReplay();

    const def = this.getCurrentLevelDef();
    this.playSession = new GameSession(def);
    this.mode = 'playtest';
    this.renderer.clearAnimations();
    this.updateUi();

    const steps: readonly SolverStep[] = this.lastSolve.solution;
    let idx = 0;

    const advance = (): void => {
      if (!this.playSession || idx >= steps.length) {
        this.stopReplay();
        return;
      }
      const step = steps[idx++];
      if (this.playSession.state.activePlayerIndex !== step.playerIndex) {
        this.playSession.switchCharacter(step.playerIndex);
      }
      this.playMove(step.dir);
      this.replayTimer = window.setTimeout(advance, 220);
    };

    this.replayTimer = window.setTimeout(advance, 240);
  }

  private stopReplay(): void {
    if (this.replayTimer !== null) {
      window.clearTimeout(this.replayTimer);
      this.replayTimer = null;
    }
  }

  private playMove(dir: Direction): void {
    if (!this.playSession) return;
    const prev = this.playSession.state;
    const res = this.playSession.move(dir);
    this.renderer.triggerEvents(res.events, prev);
    if (res.state.status === 'won' && prev.status !== 'won') {
      this.audio.playWin();
      this.showToast(`Cleared in ${res.state.moves} moves!`);
    } else if (res.moved) {
      if (res.events.some((e) => e.type === 'block_drop')) this.audio.playDrop();
      else if (res.events.some((e) => e.type === 'turnstile_rotate')) this.audio.playRotate();
      else if (res.events.some((e) => e.type === 'block_push')) this.audio.playPush();
      else this.audio.playStep();
    } else {
      this.audio.playBump();
    }
    this.updateUi();
  }

  private playUndo(): void {
    if (!this.playSession) return;
    if (this.playSession.undo()) {
      this.renderer.clearAnimations();
      this.audio.playUndo();
      this.updateUi();
    }
  }

  private playReset(): void {
    if (!this.playSession) return;
    if (this.playSession.restart()) {
      this.renderer.clearAnimations();
      this.audio.playUndo();
      this.updateUi();
    }
  }

  private playSwitch(targetIdx?: number): void {
    if (!this.playSession) return;
    if (this.playSession.switchCharacter(targetIdx).moved) {
      this.audio.playSwitch();
      this.updateUi();
    }
  }

  private copyShareUrl(): void {
    try {
      const def = this.getCurrentLevelDef();
      const hash = encodeLevelToHash(def);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(url);
        this.showToast('Shareable level link copied to clipboard!');
      } else {
        window.location.hash = hash;
        this.showToast('URL updated in address bar — copy to share!');
      }
    } catch (err) {
      this.showToast(err instanceof Error ? err.message : 'Cannot share invalid level');
    }
  }

  private openJsonModal(): void {
    const def = this.getCurrentLevelDef();
    const pretty = JSON.stringify(def, null, 2);

    this.modalHostEl.innerHTML = `
      <div class="modal-backdrop" data-close="backdrop">
        <div class="modal-card">
          <div class="modal-header">
            <h2 class="modal-title">Import / Export Level JSON</h2>
            <button class="btn btn-icon" data-close="btn">✕</button>
          </div>
          <div class="modal-body">
            <p style="margin:0 0 10px;font-size:13px;color:var(--text-muted);">
              Copy this directly into <code>src/levels/</code> or paste any ASCII-grid level JSON to load it.
            </p>
            <textarea class="json-textarea" data-ref="jsonArea"></textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
              <button class="btn" data-action="copy">Copy JSON</button>
              <button class="btn btn-primary" data-action="load">Load into Editor</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const area = this.modalHostEl.querySelector<HTMLTextAreaElement>('[data-ref="jsonArea"]')!;
    area.value = pretty;

    const close = (): void => {
      this.modalHostEl.innerHTML = '';
    };

    this.modalHostEl.querySelector('[data-close="btn"]')?.addEventListener('click', close);
    this.modalHostEl.querySelector('[data-close="backdrop"]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) close();
    });

    this.modalHostEl.querySelector('[data-action="copy"]')?.addEventListener('click', () => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(area.value);
      } else {
        area.select();
        document.execCommand('copy');
      }
      this.showToast('Level JSON copied!');
    });

    this.modalHostEl.querySelector('[data-action="load"]')?.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(area.value) as LevelDef;
        const state = parseLevel(parsed);
        this.draftState = state;
        this.meta = {
          id: parsed.id || `custom-${Date.now().toString(36)}`,
          world: parsed.world || 1,
          name: parsed.name || 'Imported Level',
          par: parsed.par,
        };
        this.nameInput.value = this.meta.name;
        this.worldSelect.value = String(this.meta.world);
        this.applyTheme();
        this.invalidateSolve();
        this.mode = 'edit';
        this.playSession = null;
        close();
        this.updateUi();
        this.showToast('Level loaded into editor!');
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Invalid JSON format');
      }
    });
  }

  private showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 2400);
  }

  private updateUi(): void {
    const isPlay = this.mode === 'playtest';
    this.modeBtn.textContent = isPlay ? '✎ Back to Edit' : '▶ Playtest';
    this.toolbarEl.style.display = isPlay ? 'none' : 'flex';
    this.playControlsEl.hidden = !isPlay;
    this.sizeLabelEl.textContent = `${this.draftState.width}×${this.draftState.height}`;

    this.toolbarEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.classList.toggle('btn-active', btn.dataset.tool === this.tool);
    });

    this.watchBtn.hidden = !(this.lastSolve?.solvable && this.lastSolve.solution);

    if (isPlay && this.playSession) {
      this.undoBtn.disabled = !this.playSession.canUndo;
      this.statusEl.innerHTML = `<span>Playtesting • Moves: <strong>${this.playSession.state.moves}</strong></span>`;
    } else if (this.lastSolve) {
      if (this.lastSolve.solvable) {
        const warns: string[] = [];
        if (this.lastSolve.diagnostics?.unusedBlocks.length) {
          warns.push(`Unused blocks: ${this.lastSolve.diagnostics.unusedBlocks.join(', ')}`);
        }
        if (this.lastSolve.diagnostics?.unusedTurnstiles.length) {
          warns.push(
            `Unused turnstiles: ${this.lastSolve.diagnostics.unusedTurnstiles.join(', ')}`,
          );
        }
        const warnText = warns.length ? ` • ⚠ ${warns.join(' | ')}` : '';
        this.statusEl.innerHTML = `<span class="status-ok">✓ Solvable in ${this.lastSolve.optimalMoves} moves</span><span>(${this.lastSolve.statesExplored} states${warnText})</span>`;
      } else {
        const msg = this.lastSolve.exhausted
          ? `Search limit hit (${this.lastSolve.statesExplored} states)`
          : `✗ Unsolvable (${this.lastSolve.statesExplored} states)`;
        this.statusEl.innerHTML = `<span class="status-bad">${msg}</span>`;
      }
    } else {
      const tip =
        this.tool === 'block'
          ? 'Drag across tiles to create a 2×1 or 2×2 block (click existing block to delete).'
          : this.tool === 'turnstile'
            ? 'Click empty tile to place pivot; click adjacent tiles to toggle N/E/S/W arms; click pivot to rotate.'
            : this.tool === 'gearlink'
              ? 'Click a turnstile hub to link/unlink synchronized gear groups (Teal / Violet).'
              : this.tool === 'oneway'
                ? 'Click a tile to place a one-way arrow; click again to rotate direction (→ ↓ ← ↑).'
                : 'Click or drag to paint. Hit ⚡ Solve anytime to verify solvability & Par.';
      this.statusEl.textContent = tip;
    }
  }

  private startLoop(): void {
    this.renderer.resize();
    const tick = (): void => {
      this.renderer.resize();
      if (this.mode === 'playtest' && this.playSession) {
        this.renderer.render(this.playSession.state);
      } else {
        this.renderer.render(this.draftState, {
          hoverCell: this.hoverCell,
          dragCells: this.dragCells,
          showGridLines: true,
        });
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  destroy(): void {
    this.stopReplay();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }
}
