import './styles.css';
import { LevelDef } from './engine/types.ts';
import { CAMPAIGN_LEVELS } from './levels/index.ts';
import { decodeLevelFromHash } from './storage/share.ts';
import { EditorView } from './ui/editorView.ts';
import { GameView } from './ui/gameView.ts';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app root element.');
}

let activeView: { destroy(): void } | null = null;

function mountGame(sharedLevel?: LevelDef | null): void {
  activeView?.destroy();
  activeView = new GameView(
    app!,
    {
      onOpenEditor: (level) => mountEditor(level),
    },
    sharedLevel,
  );
}

function mountEditor(initialLevel: LevelDef): void {
  activeView?.destroy();
  activeView = new EditorView(app!, initialLevel, {
    onBackToGame: (levelToPlay) => mountGame(levelToPlay),
  });
}

function bootFromLocation(): void {
  const hash = window.location.hash;
  if (hash === '#editor') {
    mountEditor(CAMPAIGN_LEVELS[0]);
    return;
  }
  const shared = decodeLevelFromHash(hash);
  mountGame(shared);
}

window.addEventListener('hashchange', () => {
  const shared = decodeLevelFromHash(window.location.hash);
  if (shared) {
    mountGame(shared);
  }
});

bootFromLocation();
