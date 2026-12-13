import './style.css';
import { App } from './app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const app = new App(canvas);
// Handy for debugging from the browser console.
(window as unknown as { app: App }).app = app;
