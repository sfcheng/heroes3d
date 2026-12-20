import './style.css';
import { showMainMenu } from './ui/title';
import type { App } from './app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
// Windows can send contextmenu after pointerup has opened a panel under the
// pointer. Only the original canvas click should act on that gesture.
let canvasPress = false;
document.addEventListener('pointerdown', (event) => {
  canvasPress = event.button === 2 && event.target === canvas;
}, true);
document.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  if (canvasPress && event.button === 2 && event.target !== canvas) event.stopPropagation();
  canvasPress = false;
}, true);

let instance: App | undefined;
showMainMenu(async () => {
  const { App } = await import('./app');
  if (!instance) {
    instance = new App(canvas);
    (window as unknown as { app: App }).app = instance;
  }
  return instance;
});
