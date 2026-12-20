import { parseLevel } from './parser.ts';
import { applyMove, switchPlayer } from './rules.ts';
import { Direction, GameState, LevelDef, StepResult } from './types.ts';

/**
 * Stateful session manager with unlimited lossless Undo, including undo-past-restart.
 */
export class GameSession {
  readonly level: LevelDef;
  private initialState: GameState;
  private currentState: GameState;
  private history: GameState[] = [];

  constructor(level: LevelDef) {
    this.level = level;
    this.initialState = parseLevel(level);
    this.currentState = this.initialState;
  }

  get state(): GameState {
    return this.currentState;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get undoDepth(): number {
    return this.history.length;
  }

  move(dir: Direction): StepResult {
    const res = applyMove(this.currentState, dir);
    if (res.moved) {
      this.history.push(this.currentState);
      this.currentState = res.state;
    } else {
      // Update facing direction even on bump without polluting undo stack
      this.currentState = res.state;
    }
    return res;
  }

  switchCharacter(targetIndex?: number): StepResult {
    const res = switchPlayer(this.currentState, targetIndex);
    if (res.moved) {
      this.history.push(this.currentState);
      this.currentState = res.state;
    }
    return res;
  }

  undo(): GameState | null {
    const prev = this.history.pop();
    if (!prev) return null;
    this.currentState = prev;
    return prev;
  }

  /**
   * Restart pushes the current state onto the undo stack (unless already at initial state),
   * so an accidental Restart can always be undone in one tap!
   */
  restart(): boolean {
    if (this.currentState === this.initialState) {
      return false;
    }
    this.history.push(this.currentState);
    this.currentState = this.initialState;
    return true;
  }
}
