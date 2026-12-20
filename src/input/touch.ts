import { Direction } from '../engine/types.ts';

export interface SwipeHandlers {
  isEnabled: () => boolean;
  getTileSize: () => number;
  onMove: (dir: Direction) => void;
  onTap?: (clientX: number, clientY: number) => void;
}

/**
 * Unified touch & mouse drag-stepping swipe controller.
 * - Quick flick (>16px) moves 1 tile.
 * - Holding and dragging continuously steps tile-by-tile along corridors and around turns.
 * - Short clean tap (<12px) triggers onTap (used for tapping another sprout to switch).
 */
export function attachSwipeControls(
  element: HTMLElement,
  handlers: SwipeHandlers,
): () => void {
  let activePointerId: number | null = null;
  let anchorX = 0;
  let anchorY = 0;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let stepsFired = 0;

  const getStepThreshold = (): number => {
    const ts = handlers.getTileSize();
    return Math.max(24, Math.min(44, ts * 0.62));
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (!handlers.isEnabled()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointerId = e.pointerId;
    anchorX = e.clientX;
    anchorY = e.clientY;
    startX = e.clientX;
    startY = e.clientY;
    startTime = performance.now();
    stepsFired = 0;
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (activePointerId !== e.pointerId || !handlers.isEnabled()) return;

    const threshold = getStepThreshold();
    let dx = e.clientX - anchorX;
    let dy = e.clientY - anchorY;
    let guard = 0;

    while ((Math.abs(dx) >= threshold || Math.abs(dy) >= threshold) && guard < 4) {
      guard++;
      let dir: Direction;
      if (Math.abs(dx) >= Math.abs(dy)) {
        dir = dx > 0 ? 'E' : 'W';
        anchorX += dx > 0 ? threshold : -threshold;
        // Softly re-center perpendicular axis for responsive corner turns
        anchorY = anchorY + (e.clientY - anchorY) * 0.65;
      } else {
        dir = dy > 0 ? 'S' : 'N';
        anchorY += dy > 0 ? threshold : -threshold;
        anchorX = anchorX + (e.clientX - anchorX) * 0.65;
      }
      stepsFired++;
      handlers.onMove(dir);
      dx = e.clientX - anchorX;
      dy = e.clientY - anchorY;
    }
  };

  const finishPointer = (e: PointerEvent, cancelled: boolean): void => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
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
      if (dist >= 16) {
        // Short flick registers as 1 clean directional move
        const dir: Direction =
          Math.abs(totalDx) >= Math.abs(totalDy)
            ? totalDx > 0
              ? 'E'
              : 'W'
            : totalDy > 0
              ? 'S'
              : 'N';
        handlers.onMove(dir);
      } else if (dist < 12 && elapsed < 320 && handlers.onTap) {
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
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerCancel);
  };
}
