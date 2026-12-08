import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 2026-11-28: the table frame shares the results edge; the lane heading follows the columns inside it.
// card-scale.test.ts compares the actual checkbox and Priority axes so a changed track cannot silently misalign them.
const css = readFileSync(new URL('../client/deck-table.css', import.meta.url), 'utf8');
const surface = readFileSync(new URL('../client/surface.css', import.meta.url), 'utf8');

describe('deck table surface (2026-11-10)', () => {
  it('starts at the results edge without an outer gutter or a sliding lane heading', () => {
    const scroll = /\.deck-table-scroll \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(scroll).toContain('padding: 0 0 var(--space-3);');
    expect(css).not.toMatch(/\.catalog-card-group-heading[^{]*\{[^}]*translateX\(/);
  });

  it('draws each lane as one quiet 4 px block of card-face rows, not a glass panel', () => {
    const lane = /\.deck-table > tbody::before \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(lane).toContain('border-radius: 4px;');
    expect(lane).toContain('background: var(--card-edge);');
    expect(lane).not.toContain('--glass');
    expect(css).toContain('.deck-table > tbody + tbody { margin-top: var(--space-6); }');
  });

  it('keeps a compact 24 px table heading with muted 12 px text and a visible rule', () => {
    const heading = /\.deck-table \.catalog-card-group-heading \{[^}]*\}/.exec(css)?.[0] ?? '';
    const wideLayout = css.slice(0, css.indexOf('@container deck-table (max-width: 460px)'));
    expect(heading).toContain('height: 24px;');
    expect(heading).toContain('font-size: 12px;');
    expect(heading).toContain('color: var(--muted);');
    expect(wideLayout).not.toContain('.catalog-group-rule { display: none; }');
    expect(css).not.toContain('font-size: 17px');
  });

  it('keeps short desktop rows on a 35 px pitch with the state strip inside the lane corners', () => {
    const row = /\.deck-table-row \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(row).toContain('min-height: 34px;');
    expect(row).toContain('margin-bottom: 1px;');
    expect(row).toContain('border-left: 4px solid var(--row-strip);');
    expect(row).toContain('background: var(--card-face);');
    expect(css).toContain('border-top-left-radius: 4px; border-top-right-radius: 4px;');
    expect(css).toContain('border-bottom-left-radius: 4px; border-bottom-right-radius: 4px;');
  });

  it('sets counters in Geist Mono and project tags on a flat face', () => {
    expect(css).toMatch(/\.deck-table-effort \{[^}]*font-family: 'Geist Mono', monospace;[^}]*font-variant-numeric: tabular-nums;/);
    expect(css).toMatch(/\.deck-table-checklist \{[^}]*font-family: 'Geist Mono', monospace;/);
    expect(css).toMatch(/\.deck-table \.catalog-card-group-heading > \.catalog-group-effort \{[^}]*font: var\(--page-number-font\);[^}]*font-variant-numeric: tabular-nums;/);
    expect(surface).toContain("--page-number-font: 500 11px/16px 'Geist Mono', monospace;");
    // 2026-11-10: the Table keeps the shared tag plaque corner (a 6px radius made capsules, the Foil Rule).
    expect(css).not.toContain('--tag-radius');
    expect(css).toMatch(/\.tag-badge\.is-project \{ background: var\(--hover\);[^}]*\}/);
  });
});
