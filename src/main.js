import './style.css';
import { Game } from './game.js';

const game = new Game();
game.boot();

// Prevent browser gestures from fighting the controls inside the WebView
['gesturestart', 'contextmenu'].forEach(ev =>
  window.addEventListener(ev, e => e.preventDefault(), { passive: false })
);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.pause();
});
