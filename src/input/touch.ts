import { Direction } from '../engine/types.ts';

export interface SwipeHandlers {
  isEnabled: () => boolean;
  getTileSize: () => number;
  onMove: (dir: Direction) => void;
  onTap?: (clientX: number, clientY: number) => void;
}

/**
 * Finger-friendly touch & pointer swipe controller:
 * - A quick flick of ANY length moves EXACTLY 1 tile (no accidental overshoot!).
 * - Keeping your finger pressed and deliberately dragging/holding steps calmly
 *   at a comfortable human rhythm (~215ms cadence) so it's easy to stop on any tile.
 * - Clean short tap (<14px) triggers onTap (switch character by tapping them).
 */
export function attachSwipeControls(
  element: HTMLElement,
  handlers: SwipeHandlers,
): () => void {
  const FIRST_STEP_PX = 34;
  const REPEAT_STEP_PX = 46;
  const HOLD_REPEAT_DEADZONE_PX = 42;
  const STEP_COOLDOWN_MS = 215;
  const HOLD_INTERVAL_MS = 235;

  let activePointerId: number | null = null;
  let anchorX = 0;
  let anchorY = 0;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let startTime = 0;
  let lastStepTime = 0;
  let stepsFired = 0;
  let holdDir: Direction | null = null;
  let holdTimer: number | null = null;

  const stopHoldTimer = (): void => {
    if (holdTimer !== null) {
      window.clearInterval(holdTimer);
      holdTimer = null;
    }
    holdDir = null;
  };

  const fireStep = (dir: Direction, now: number, curX: number, curY: number): void => {
    stepsFired++;
    lastStepTime = now;
    // Reset anchor to current finger position so flick follow-through never queues extra steps
    anchorX = curX;
    anchorY = curY;
    handlers.onMove(dir);
  };

  const getCardinalDir = (dx: number, dy: number): Direction => {
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx > 0 ? 'E' : 'W';
    }
    return dy > 0 ? 'S' : 'N';
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!handlers.isEnabled()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stopHoldTimer();
    activePointerId = e.pointerId;
    anchorX = e.clientX;
    anchorY = e.clientY;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    startTime = performance.now();
    lastStepTime = 0;
    stepsFired = 0;
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (activePointerId !== e.pointerId || !handlers.isEnabled()) return;
    lastX = e.clientX;
    lastY = e.clientY;
    const now = performance.now();

    const dx = e.clientX - anchorX;
    const dy = e.clientY - anchorY;
    const dist = Math.hypot(dx, dy);

    // During cooldown after a step, let the anchor ride smoothly with flick momentum
    // so a fast long swipe NEVER bursts multiple accidental moves.
    if (stepsFired > 0 && now - lastStepTime < STEP_COOLDOWN_MS) {
      const totalDx = e.clientX - startX;
      const totalDy = e.clientY - startY;
      if (Math.hypot(totalDx, totalDy) >= HOLD_REPEAT_DEADZONE_PX) {
        holdDir = getCardinalDir(totalDx, totalDy);
      }
      anchorX = e.clientX;
      anchorY = e.clientY;
      return;
    }

    const threshold = stepsFired === 0 ? FIRST_STEP_PX : REPEAT_STEP_PX;
    if (dist >= threshold) {
      const dir = getCardinalDir(dx, dy);
      fireStep(dir, now, e.clientX, e.clientY);

      // Start gentle hold-to-walk timer only if user keeps finger held down
      if (holdTimer === null) {
        holdDir = dir;
        holdTimer = window.setInterval(() => {
          if (activePointerId === null || !handlers.isEnabled()) {
            stopHoldTimer();
            return;
          }
          const tNow = performance.now();
          if (tNow - lastStepTime < STEP_COOLDOWN_MS) return;
          // Only auto-step if finger is still deliberately displaced from start
          const offDx = lastX - startX;
          const offDy = lastY - startY;
          if (Math.hypot(offDx, offDy) >= HOLD_REPEAT_DEADZONE_PX) {
            const steerDir = holdDir ?? getCardinalDir(offDx, offDy);
            fireStep(steerDir, tNow, lastX, lastY);
          }
        }, HOLD_INTERVAL_MS);
      } else {
        holdDir = dir;
      }
    }
  };

  const finishPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    stopHoldTimer();
    try {
      if (element.hasPointerCapture(e.pointerId)) {
        element.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (cancelled || !handlers.isEnabled()) return;

    const totalDx = e.clientX - startX;
    const totalDy = e.clientY - startY;
    const dist = Math.hypot(totalDx, totalDy);
    const elapsed = performance.now() - startTime;

    if (stepsFired === 0) {
      if (dist >= 20) {
        // Short flick registers as exactly 1 clean directional move
        handlers.onMove(getCardinalDir(totalDx, totalDy));
      } else if (dist < 14 && elapsed < 320 && handlers.onTap) {
        handlers.onTap(e.clientX, e.clientY);
      }
    }
  };

  const onPointerUp = (e: PointerEvent): void => finishPointer(e, false);
  const onPointerCancel = (e: PointerEvent): void => finishPointer(e, true);

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerCancel);

  return () => {
    stopHoldTimer();
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerCancel);
  };
}
