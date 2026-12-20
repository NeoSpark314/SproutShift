import { Direction } from '../engine/types.ts';

export interface KeyboardHandlers {
  isEnabled: () => boolean;
  onMove: (dir: Direction) => void;
  onUndo: () => void;
  onRestart: () => void;
  onSwitch: () => void;
  onNextLevel?: () => void;
  onPrevLevel?: () => void;
}

const KEY_TO_DIR: Record<string, Direction> = {
  ArrowUp: 'N',
  KeyW: 'N',
  ArrowRight: 'E',
  KeyD: 'E',
  ArrowDown: 'S',
  KeyS: 'S',
  ArrowLeft: 'W',
  KeyA: 'W',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Desktop keyboard controller with responsive initial tap + smooth repeat
 * for movement and hold-to-rewind Undo.
 */
export function attachKeyboardControls(handlers: KeyboardHandlers): () => void {
  let heldAction: (() => void) | null = null;
  let heldCode: string | null = null;
  let delayTimer: number | null = null;
  let repeatTimer: number | null = null;

  const stopRepeat = (): void => {
    if (delayTimer !== null) {
      window.clearTimeout(delayTimer);
      delayTimer = null;
    }
    if (repeatTimer !== null) {
      window.clearInterval(repeatTimer);
      repeatTimer = null;
    }
    heldAction = null;
    heldCode = null;
  };

  const startRepeat = (code: string, action: () => void, initialDelay: number, interval: number): void => {
    stopRepeat();
    heldCode = code;
    heldAction = action;
    action();
    delayTimer = window.setTimeout(() => {
      repeatTimer = window.setInterval(() => {
        if (handlers.isEnabled() && heldAction) {
          heldAction();
        } else {
          stopRepeat();
        }
      }, interval);
    }, initialDelay);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!handlers.isEnabled()) return;
    if (isEditableElement(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const dir = KEY_TO_DIR[e.code];
    if (dir) {
      e.preventDefault();
      if (e.repeat) return;
      startRepeat(e.code, () => handlers.onMove(dir), 175, 95);
      return;
    }

    if (e.code === 'KeyZ' || e.code === 'KeyU' || e.code === 'Backspace') {
      e.preventDefault();
      if (e.repeat) return;
      startRepeat(e.code, () => handlers.onUndo(), 240, 80);
      return;
    }

    if (e.repeat) return;

    if (e.code === 'KeyR') {
      e.preventDefault();
      handlers.onRestart();
    } else if (e.code === 'Space' || e.code === 'Tab') {
      e.preventDefault();
      handlers.onSwitch();
    } else if (e.code === 'BracketRight' && handlers.onNextLevel) {
      e.preventDefault();
      handlers.onNextLevel();
    } else if (e.code === 'BracketLeft' && handlers.onPrevLevel) {
      e.preventDefault();
      handlers.onPrevLevel();
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === heldCode) {
      stopRepeat();
    }
  };

  const onBlur = (): void => {
    stopRepeat();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return () => {
    stopRepeat();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
