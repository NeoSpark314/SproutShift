import { ThemeId } from './themes.ts';

/**
 * Lazy-loaded asset cache with instant procedural fallbacks.
 * Uses Vite's BASE_URL so GitHub Pages subpath hosting works seamlessly.
 */
function assetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/${relPath}`;
}

export const WORLD_BOX_ASSETS: Readonly<Record<string, string>> = {
  gears: assetUrl('world-gears.webp'),
  oneway: assetUrl('world-oneway.webp'),
  vault: assetUrl('world-vault.webp'),
  legacy: assetUrl('world-legacy.webp'),
};

const BIOME_BG_FILES: Readonly<Record<ThemeId, string>> = {
  courtyard: 'bg-courtyard.webp',
  foundry: 'bg-foundry.webp',
  cloister: 'bg-cloister.webp',
  terrace: 'bg-terrace.webp',
};

class AssetCache {
  private images = new Map<string, HTMLImageElement>();
  private loading = new Set<string>();

  /**
   * Returns the loaded HTMLImageElement for a biome backdrop, or null while loading
   * (renderer falls back cleanly to the procedural gradient until ready).
   */
  getBiomeBackdrop(themeId: ThemeId): HTMLImageElement | null {
    const file = BIOME_BG_FILES[themeId] ?? BIOME_BG_FILES.courtyard;
    return this.getImage(file);
  }

  preloadMenuAssets(): void {
    this.getImage('bg-courtyard.webp');
    this.getImage('world-legacy.webp');
    this.getImage('world-gears.webp');
    this.getImage('world-oneway.webp');
    this.getImage('world-vault.webp');
  }

  private getImage(file: string): HTMLImageElement | null {
    const existing = this.images.get(file);
    if (existing) return existing;
    if (this.loading.has(file) || typeof Image === 'undefined') return null;

    this.loading.add(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.loading.delete(file);
      this.images.set(file, img);
    };
    img.onerror = () => {
      this.loading.delete(file);
    };
    img.src = assetUrl(file);
    return null;
  }
}

export const assetCache = new AssetCache();
