import './style.css';
import { Engine } from './core/Engine';

const container = document.getElementById('app');
if (!container) throw new Error('Container #app não encontrado');

const engine = new Engine(container);
engine.start();

// Expose for quick debugging in devtools
(window as unknown as { __westrrn: Engine }).__westrrn = engine;
