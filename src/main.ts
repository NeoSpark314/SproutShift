import './styles.css';
import { LevelDef } from './engine/types.ts';
import { CAMPAIGN_LEVELS, getWorldInfo, WorldCategory } from './levels/index.ts';
import { decodeLevelFromHash } from './storage/share.ts';
import { EditorView } from './ui/editorView.ts';
import { GameView } from './ui/gameView.ts';
import { MenuView } from './ui/menuView.ts';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app root element.');
}

let activeView: { destroy(): void } | null = null;

function mountMenu(openLevels = false, category: WorldCategory = 'campaign'): void {
  activeView?.destroy();
  activeView = new MenuView(
    app!,
    {
      onPlayLevel: (level) => mountGame(level, false),
      onOpenEditor: (level) => mountEditor(level),
    },
    openLevels,
    category,
  );
}

function mountGame(level: LevelDef, isCustom = false): void {
  activeView?.destroy();
  const cat: WorldCategory = isCustom ? 'campaign' : getWorldInfo(level.world).category;
  activeView = new GameView(
    app!,
    {
      onOpenMenu: (openLevels = false) => mountMenu(openLevels, cat),
    },
    level,
    isCustom,
  );
}

function mountEditor(initialLevel: LevelDef): void {
  activeView?.destroy();
  activeView = new EditorView(app!, initialLevel, {
    onBackToGame: (levelToPlay) => {
      if (levelToPlay) mountGame(levelToPlay, true);
      else mountMenu(false);
    },
  });
}

function bootFromLocation(): void {
  const hash = window.location.hash;
  if (hash === '#editor') {
    mountEditor(CAMPAIGN_LEVELS[0]);
    return;
  }
  const shared = decodeLevelFromHash(hash);
  if (shared) {
    mountGame(shared, true);
    return;
  }
  mountMenu(false);
}

window.addEventListener('hashchange', () => {
  const shared = decodeLevelFromHash(window.location.hash);
  if (shared) {
    mountGame(shared, true);
  }
});

bootFromLocation();
