// 2026-11-13: Tab intent must be tracked before autofocus and the first application event handler.
import './focus.ts';
import App from './App.tsx';
import { renderBoard } from './board-root.ts';
import './styles.css';
import './motion.css';
import { followEntrances } from './exit-from-entrance.ts';
import './select.css';
import './surface.css';
import './card-material.css';

followEntrances();
const mount = () => renderBoard(document.getElementById('root')!, <App />);
// 2026-11-27: the built entry is async (tools/classic-scripts.ts) and can run before the parser reaches the root. A
// top-level await here would also make the bundler split the startup bundle into many more chunks.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
else mount();
