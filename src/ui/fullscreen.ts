export function isFullscreenSupported(): boolean {
  return Boolean(
    typeof document !== 'undefined' &&
      document.fullscreenEnabled &&
      typeof document.documentElement?.requestFullscreen === 'function',
  );
}

export function isFullscreenActive(): boolean {
  return Boolean(typeof document !== 'undefined' && document.fullscreenElement);
}

export function toggleFullscreen(): void {
  if (!isFullscreenSupported()) return;
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  } else {
    void document.documentElement.requestFullscreen().catch(() => {});
  }
}
