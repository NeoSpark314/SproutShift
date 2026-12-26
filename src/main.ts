import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import './styles.css';
import { AudioSynth } from './audio/synth.ts';
import { LevelDef } from './engine/types.ts';
import { WORLD_PACKS } from './levels/index.ts';
import { assetCache } from './render/assets.ts';
import { loadProgress } from './storage/progress.ts';
import { decodeLevelFromHash } from './storage/share.ts';
import { EditorView } from './ui/editorView.ts';
import { GameView } from './ui/gameView.ts';
import { MenuView } from './ui/menuView.ts';

assetCache.preloadMenuAssets();

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app root element.');
}

const audio = new AudioSynth(loadProgress().muted);
let activeView: { destroy(): void } | null = null;

function mountMenu(activePackId?: string): void {
  activeView?.destroy();
  activeView = new MenuView(
    app!,
    audio,
    {
      onPlayLevel: (level, opts) => mountGame(level, false, opts?.fromPicker ?? false),
      onOpenEditor: (level) => mountEditor(level),
    },
    activePackId,
  );
}

function mountGame(level: LevelDef, isCustom = false, fromPicker = false): void {
  activeView?.destroy();
  activeView = new GameView(
    app!,
    audio,
    {
      onOpenMenu: (activePackId) => mountMenu(activePackId),
    },
    level,
    isCustom,
    fromPicker,
  );
}

function mountEditor(initialLevel: LevelDef): void {
  activeView?.destroy();
  activeView = new EditorView(app!, audio, initialLevel, {
    onBackToGame: (levelToPlay) => {
      if (levelToPlay) mountGame(levelToPlay, true);
      else mountMenu();
    },
  });
}

function bootFromLocation(): void {
  const hash = window.location.hash;
  if (hash === '#editor') {
    mountEditor(WORLD_PACKS[0].levels[0]);
    return;
  }
  const shared = decodeLevelFromHash(hash);
  if (shared) {
    mountGame(shared, true);
    return;
  }
  mountMenu();
}

window.addEventListener('hashchange', () => {
  const shared = decodeLevelFromHash(window.location.hash);
  if (shared) {
    mountGame(shared, true);
  }
});

bootFromLocation();
