import { useMemo } from 'react';
import { useText } from '../i18n.ts';
import { desktopBoard } from '../desktop-bridge.ts';
import { shortcutGroupsFor, type ShortcutDefinition, type ShortcutScreen } from '../keyboard-shortcuts.ts';
import { formatShortcut, shortcutDisplay, type KeyCombo } from '../shortcut-format.ts';
import { Keys } from './Keys.tsx';
import { shortcutsHelpText } from './shortcuts-help-text.ts';
import { moveFocus } from '../focus.ts';
import { useSingleKeyShortcuts } from '../single-key-preference.ts';

function rowsOf(items: readonly ShortcutDefinition[]) {
  const rows: { label: string; keys: KeyCombo[] }[] = [];
  for (const item of items) {
    const last = rows[rows.length - 1];
    if (last?.label === item.label) last.keys.push(item.combo);
    else rows.push({ label: item.label, keys: [item.combo] });
  }
  return rows;
}

export function ShortcutsHelpContent({ screens, writable, vision }: {
  screens: readonly ShortcutScreen[]; writable: boolean; vision: boolean;
}) {
  const t = useText(shortcutsHelpText);
  const singleKeys = useSingleKeyShortcuts();
  const groups = useMemo(() => shortcutGroupsFor(screens, writable, singleKeys), [screens, writable, singleKeys]);
  function windowsLabel(combo: KeyCombo) {
    if (combo.key === 'ArrowKeys') return t.arrows;
    if (combo.key === 'Space') return t.space;
    if (combo.key === 'KeyA' && combo.modifiers?.includes('primary')) return t.selectAllKeys;
    return undefined;
  }
  // 2026-12-07: the list outgrows the panel; a Tab stop on the scrolling body lets arrows and Page keys read all of it.
  return <div className="shortcuts-panel-body dialog-body" tabIndex={0} role="region" aria-label={t.title}>
    {!singleKeys && <p className="shortcuts-panel-note">{t.singleKeysOff}</p>}
    {singleKeys && groups.some(group => group.id !== 'general' && group.id !== 'search') && <p className="shortcuts-panel-note">{t.singleKeysFocus}</p>}
    {vision && <p className="shortcuts-panel-note">{t.canvasHelp(formatShortcut({ key: '?' }).display)}</p>}
    {vision && desktopBoard() && <>
      <p className="shortcuts-panel-note">{t.desktopPalette(formatShortcut({ key: '/', modifiers: ['control'] }).display, formatShortcut({ key: 'KeyP', modifiers: ['control', 'shift'] }).display)}</p>
      <p className="shortcuts-panel-note">{t.desktopZoom(formatShortcut({ key: '=', modifiers: ['control'] }).display, formatShortcut({ key: '−', modifiers: ['control'] }).display, formatShortcut({ key: 'Digit0', modifiers: ['control'] }).display, shortcutDisplay({ key: 'Wheel', modifiers: ['control'] }, t.wheelKeys))}</p>
    </>}
    {groups.some(group => group.id === 'mini-card' || group.id === 'bulk') && <nav className="shortcuts-panel-jump" aria-label={t.jumpTo}>
      {groups.filter(group => group.id === 'mini-card' || group.id === 'bulk').map(group => <button type="button" className="control" key={group.id}
        onClick={() => moveFocus(document.getElementById('shortcuts-group-' + group.id))}>{group.title}</button>)}
    </nav>}
    {groups.map(group => <section className="shortcuts-panel-group" key={group.id} aria-labelledby={'shortcuts-group-' + group.id}>
      <h3 className="panel-title" id={'shortcuts-group-' + group.id} tabIndex={-1}>{group.title}</h3>
      {group.id === 'mini-card' && <p className="shortcuts-panel-note">{t.miniCardPointer}</p>}
      <ul>
        {rowsOf(group.items).map(row => <li key={row.label}>
          <span className="shortcuts-panel-keys">{row.keys.map((combo, index) => <Keys className="shortcuts-panel-key" combo={combo} key={index} windowsLabel={windowsLabel(combo)} />)}</span>
          <span className="shortcuts-panel-label">{row.label}</span>
        </li>)}
      </ul>
    </section>)}
  </div>;
}
