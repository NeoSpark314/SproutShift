import './styles.css';
import { decodeLevelFromHash } from './storage/share.ts';
import { GameView } from './ui/gameView.ts';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app root element.');
}

const shared = decodeLevelFromHash(window.location.hash);
new GameView(
  app,
  {
    onOpenEditor: () => {
      // Wired in Step 6
    },
  },
  shared,
);
