import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// quests.ts imports client/i18n.ts, which touches document and localStorage while the module loads.
vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const { chapters, questText } = await import('../client/onboarding/quests.ts');

const questById = new Map(chapters.flatMap(chapter => chapter.quests).map(quest => [quest.id, quest]));

// Sources instead of a browser: a Show me selector names classes and aria-labels of a specific component,
// so checking that the named hook still exists there catches the drift a control rename would introduce.
const sources = {
  app: readFileSync('client/App.tsx', 'utf8'),
  card: readFileSync('client/components/CardPreview.tsx', 'utf8'),
  deck: readFileSync('client/components/Deck.tsx', 'utf8'),
  properties: readFileSync('client/components/CardPropertiesPanel.tsx', 'utf8'),
  toggle: readFileSync('client/ThemeToggle.tsx', 'utf8'),
};

const parts = (id: string): string[] => (questById.get(id)!.target ?? '').split(',').map(part => part.trim());

describe('onboarding Show me targets (sweep)', () => {
  it('points state-action quests at the state buttons, which say "state — action" in aria-label', () => {
    expect(parts('start-card')).toContain('.card-preview-state-actions .card-state-play');
    expect(parts('request-review')).toContain('.card-preview-state-actions .card-state-review');
    for (const id of ['finish-card', 'resolve-review', 'agent-review']) expect(parts(id)).toContain('.card-preview-state-actions .card-state-done');
    for (const button of ['card-state-play', 'card-state-review', 'card-state-done']) expect(sources.card).toContain(button);
  });

  it('points the preference quest at the top bar theme button first and the phone menu second', () => {
    // 2026-11-22: above 480 px the theme control exists only in the top bar; the phone keeps it behind the mark.
    expect(parts('pick-preference')).toEqual(['.topbar-actions button[aria-label="Theme"]', '.topbar-actions button[aria-label="Тема"]', '.mission-control-trigger']);
    expect(sources.app).toMatch(/<Button [^>]*className="mission-control-trigger"[^>]*aria-label=\{t\.openMenu\}[^>]*onClick=\{\(\) => setSidebarOpen\(true\)\}/u);
    expect(sources.app).toContain('<Dialog.Root open={sidebarOpen}');
    for (const label of ['Main menu', 'Главное меню']) expect(sources.app).toContain(`openMenu: '${label}'`);
    const menu = sources.app.match(/<nav className="mission-control-menu"[^>]*>([\s\S]*?)<\/nav>/u)?.[1];
    expect(menu).toContain('<LanguageToggle ');
    expect(menu).toContain('phoneHeader && <ThemeToggle variant="menu"');
    expect(sources.app).toContain('<div className="topbar-actions">');
    expect(sources.app).toContain('!phoneHeader && <ThemeToggle ');
    expect(sources.toggle).toContain('aria-label={t.theme}');
    for (const label of ['Theme', 'Тема']) expect(sources.toggle).toContain(`theme: '${label}'`);
  });

  it('points the activity quest at the deck rail button by its stable attribute', () => {
    expect(parts('activity-feed')[0]).toBe('.deck-action-rail [data-deck-panel="activity"]');
    expect(sources.deck).toContain('data-deck-panel="activity"');
  });

  it('points the effort quest at the scale the properties panel really renders', () => {
    // 2026-11-22: the -values wrapper left the markup; the scale group is the section's stable hook.
    expect(parts('set-effort')[0]).toBe('[data-property="effort"] .card-properties-effort-scale');
    expect(parts('set-priority')[0]).toBe('[data-property="priority"] .card-properties-priorities');
    expect(sources.properties).toContain('card-properties-effort-scale');
    expect(sources.properties).toContain('card-properties-priorities');
    expect(sources.properties).not.toContain('card-properties-effort-values');
  });

  it('names the buttons the interface really has', () => {
    expect(questText.ru.startCardBody).toContain('`Начать работу`');
    expect(sources.card).toContain("start: 'Начать работу'");
    expect(questText.en.requestReviewBody).toContain('`Submit for review`');
    expect(sources.card).toContain("review: 'Submit for review'");
  });
});
