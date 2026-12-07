(() => {
'use strict';
  const texts = {
    en: { heading: version => `What’s new in Deckmate${version ? ` ${version}` : ''}`, since: version => `Since ${version}`, all: 'All changes on GitHub', empty: 'No changes found for this version range.', error: 'Could not load the changelog.', retry: 'Try again', details: 'Technical details' },
    ru: { heading: version => `Что нового в Deckmate${version ? ` ${version}` : ''}`, since: version => `После версии ${version}`, all: 'Все изменения на GitHub', empty: 'Для этого диапазона версий изменений не найдено.', error: 'Не удалось загрузить список изменений.', retry: 'Повторить', details: 'Технические подробности' },
  };

  function parseChangelog(markdown) {
    const sections = [];
    let current = null;
    for (const line of markdown.split(/\r?\n/)) {
      const heading = /^##\s+\[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/.exec(line);
      if (heading) {
        current = { version: heading[1], date: heading[2] || '', lines: [] };
        sections.push(current);
      } else if (/^##\s/.test(line)) current = null;
      else if (current) current.lines.push(line);
    }
    return sections;
  }

  function versionParts(version) {
    const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(version);
    if (!match) return null;
    const pre = match[4] ? match[4].split('.') : [];
    if (pre.some(part => /^0\d+$/.test(part))) return null;
    return { core: match.slice(1, 4).map(BigInt), pre };
  }
  function compare(a, b) {
    for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i] ? 1 : -1;
    if (!a.pre.length || !b.pre.length) return Number(!a.pre.length) - Number(!b.pre.length);
    for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
      const left = a.pre[i], right = b.pre[i];
      if (left === undefined || right === undefined) return a.pre.length - b.pre.length;
      if (left === right) continue;
      const leftNumeric = /^\d+$/.test(left), rightNumeric = /^\d+$/.test(right);
      if (leftNumeric && rightNumeric) return BigInt(left) > BigInt(right) ? 1 : -1;
      if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
      return left > right ? 1 : -1;
    }
    return 0;
  }
  function pickSections(sections, from, to) {
    const upper = versionParts(to);
    const lower = from === null ? null : versionParts(from);
    if (!upper || (from !== null && !lower)) return [];
    return sections.map(section => ({ section, version: versionParts(section.version) }))
      .filter(item => item.version && !item.version.pre.length && compare(item.version, upper) <= 0 && (lower ? compare(item.version, lower) > 0 : compare(item.version, upper) === 0))
      .sort((a, b) => compare(b.version, a.version)).map(item => item.section);
  }

  function safeLink(url) {
    try { const parsed = new URL(url); return parsed.protocol === 'https:' || parsed.protocol === 'http:'; } catch { return false; }
  }
  function renderInline(parent, text, doc) {
    const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^\s)]+)\)/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      parent.append(doc.createTextNode(text.slice(last, match.index)));
      if (match[3] && !safeLink(match[4])) parent.append(doc.createTextNode(match[0]));
      else {
        const node = doc.createElement(match[1] ? 'strong' : match[2] ? 'code' : 'a');
        node.textContent = match[1] || match[2] || match[3];
        if (match[3]) node.href = match[4];
        parent.append(node);
      }
      last = match.index + match[0].length;
    }
    parent.append(doc.createTextNode(text.slice(last)));
  }
  function renderSection(section, doc = document, expanded = true) {
    const article = doc.createElement('section');
    article.className = 'release';
    const details = doc.createElement('details'); details.open = expanded;
    const header = doc.createElement('summary'); header.className = 'release-header';
    const title = doc.createElement('h2'); title.textContent = section.version; header.append(title);
    if (section.date) { const date = doc.createElement('time'); date.dateTime = section.date; date.textContent = section.date; header.append(date); }
    details.append(header); article.append(details);
    let list = null;
    for (const line of section.lines) {
      const heading = /^###\s+(.+)$/.exec(line);
      const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
      if (heading) { list = null; const node = doc.createElement('h3'); renderInline(node, heading[1], doc); details.append(node); }
      else if (bullet) {
        if (!list) { list = doc.createElement('ul'); details.append(list); }
        const item = doc.createElement('li'); renderInline(item, bullet[1], doc); list.append(item);
      } else if (line.trim()) { list = null; const node = doc.createElement('p'); renderInline(node, line, doc); details.append(node); }
    }
    return article;
  }
  globalThis.DeckmateWhatsNew = { parseChangelog, pickSections, renderSection };

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const mock = () => {
    let language = 'en';
    try { if (localStorage.getItem('deckmate-language') === 'ru') language = 'ru'; } catch {}
    const changelog = language === 'ru' ? `## [0.5.0] - 2026-11-09\n### Добавлено\n- **Пространства.** Меняйте порядок пространств в заголовке или настройках.\n- **Выполнение Hero.** Отмечайте Hero без задач выполненной.\n### Изменено\n- **Doc Cards.** Плитка Doc Card выглядит как страница.\n## [0.4.0] - 2026-11-09\n### Добавлено\n- **Шаблоны на русском.** У шаблонов Journey и проектов теперь русские названия.` : `## [0.5.0] - 2026-11-09\n### Added\n- **Spaces.** Reorder spaces in the header or space settings.\n- **Hero completion.** Mark a Hero without tasks as done.\n### Changed\n- **Doc Cards.** A Doc Card tile looks like a page.\n## [0.4.0] - 2026-11-09\n### Added\n- **Templates in Russian.** Journey and project templates now have Russian titles.`;
    return { language, from: '0.3.0', to: '0.5.0', changelog, releasesUrl: 'https://github.com/pierkulakov/deckmate/releases' };
  };
  (async () => {
    const root = document.getElementById('whats-new');
    let language = document.documentElement.getAttribute('data-shell-lang');
    if (language !== 'ru' && language !== 'en') {
      try { language = localStorage.getItem('deckmate-language'); } catch {}
    }
    language = language === 'ru' ? 'ru' : 'en';
    const link = document.getElementById('releases');
    link.href = 'https://github.com/pierkulakov/deckmate/releases';
    const content = document.getElementById('content');
    function setLanguage(value, version = '') {
      language = value === 'ru' ? 'ru' : 'en';
      const t = texts[language];
      document.documentElement.lang = language;
      document.getElementById('heading').textContent = t.heading(version);
      document.title = t.heading(version);
      link.textContent = t.all;
    }
    setLanguage(language);
    async function load() {
      root.setAttribute('aria-busy', 'true');
      // 2026-11-22: replacing the children drops the retry button that may hold focus; remember it so focus stays inside.
      const hadFocus = Boolean(document.activeElement) && typeof content.contains === 'function' && content.contains(document.activeElement);
      content.replaceChildren();
      try {
      const data = window.__TAURI_INTERNALS__ ? await window.__TAURI_INTERNALS__.invoke('whats_new_get') : mock();
      if (data.ok === false) throw new Error(data.message);
      setLanguage(data.language, data.to);
      const t = texts[language];
      const since = document.getElementById('since');
      if (data.from !== null) { since.textContent = t.since(data.from); since.hidden = false; }
      if (safeLink(data.releasesUrl)) link.href = data.releasesUrl;
      const sections = pickSections(parseChangelog(data.changelog), data.from, data.to);
      if (sections.length) content.replaceChildren(...sections.map((section, index) => renderSection(section, document, index === 0)));
      else { const empty = document.createElement('p'); empty.textContent = t.empty; content.append(empty); }
      if (hadFocus && typeof content.querySelector === 'function') {
        const summary = content.querySelector('summary');
        if (summary) summary.focus();
        else { const note = content.querySelector('h2, p'); if (note) { note.tabIndex = -1; note.focus(); } }
      }
      } catch (error) {
        const t = texts[language];
        const message = document.createElement('p'); message.textContent = t.error;
        const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = t.retry; retry.addEventListener('click', load);
        content.append(message, retry);
        if (error?.message) {
          const details = document.createElement('details'); const summary = document.createElement('summary'); const reason = document.createElement('pre');
          summary.textContent = t.details; reason.textContent = error.message; details.append(summary, reason); content.append(details);
        }
        if (hadFocus) retry.focus();
      } finally {
        await window.prepareDeckmatePage();
        root.removeAttribute('aria-busy');
      }
    }
    await load();
  })();
})();
