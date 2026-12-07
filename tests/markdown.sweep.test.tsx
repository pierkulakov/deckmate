import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { markdownParser } from '../src/markdown-model.ts';
import { Markdown } from '../client/components/Markdown.tsx';
import { setLang } from '../client/i18n.ts';

// 2026-11-16: remark omits an initial BOM from its offsets, so raw text slices used for escaped-tag
// detection must drop that byte too; otherwise tags in a BOM file stop rendering as badges.

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
});

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { origin: 'http://localhost' } }));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  setLang('en');
});
afterEach(() => vi.unstubAllGlobals());

function renderMarkdown(markdown: string): string {
  return renderToStaticMarkup(<Markdown tree={markdownParser.parse(markdown)} rawMarkdown={markdown} source="sandbox" path="cards/example.md" />);
}

it('keeps a real tag as a badge in a BOM file when another tag is escaped', () => {
  const html = renderMarkdown('\uFEFFТекст \\#экранированный и #настоящий\n');
  expect(html).toContain('#настоящий');
  expect(html.match(/tag-badge /gu)).toHaveLength(1);
  // The escaped hash stays literal prose, never a badge.
  expect(html).toContain('#экранированный');
});

it('renders tags in a BOM file exactly like the same file without the BOM', () => {
  const body = 'Заголовок\n\nТекст с #тегом и \\#экранированным\n';
  expect(renderMarkdown('\uFEFF' + body)).toBe(renderMarkdown(body));
});
