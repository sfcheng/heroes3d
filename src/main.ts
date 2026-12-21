import './style.css';
import { showMainMenu } from './ui/title';
import type { App } from './app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
// Inspection starts on press. A delayed contextmenu must never reopen it.
document.addEventListener('contextmenu', (event) => event.preventDefault(), true);

let instance: App | undefined;
showMainMenu(async () => {
  const { App } = await import('./app');
  if (!instance) {
    instance = new App(canvas);
    (window as unknown as { app: App }).app = instance;
  }
  return instance;
});
