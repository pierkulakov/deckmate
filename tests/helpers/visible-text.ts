import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const voidTags = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
// One step of the tag walk: an opening or closing tag with its attribute text, or a run of text between tags.
const markupToken = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/gu;

/**
 * 2026-11-29: the text a person reads in a rendered element. Subtrees marked aria-hidden are skipped, so a label that
 * reserves the width of its other translation (ReservedGroup in client/ReservedText.tsx) reads in the shown language only.
 */
export function visibleText(element: ReactElement): string {
  return textOfMarkup(renderToStaticMarkup(element), true);
}

/**
 * 2026-12-07: all text of static markup, hidden subtrees included, read by walking its tags instead of deleting
 * them with a pattern, so a fragment can never reassemble into a tag after a removal.
 */
export function markupText(markup: string): string {
  return textOfMarkup(markup, false);
}

/**
 * 2026-12-08: the opening tags of one element in markup, with the name as written and the attribute text up to `>`.
 * HTML element names are case-insensitive, so `<SCRIPT>` is found for `script` like any other spelling.
 */
export function tagsNamed(markup: string, name: string): { name: string; attributes: string }[] {
  const wanted = name.toLowerCase();
  return [...markup.matchAll(markupToken)]
    .filter(([, closing, tag]) => tag !== undefined && !closing && tag.toLowerCase() === wanted)
    .map(([, , tag, attributes]) => ({ name: tag, attributes }));
}

function textOfMarkup(markup: string, skipHidden: boolean): string {
  let hiddenDepth = 0;
  let text = '';
  for (const [, closing, tag, attributes, content] of markup.matchAll(markupToken)) {
    if (content !== undefined) {
      if (hiddenDepth === 0) text += content.replace(/&(?:amp|lt|gt|quot|#x27);/gu, entity => entities[entity]);
      continue;
    }
    if (closing) {
      if (hiddenDepth > 0) hiddenDepth--;
      continue;
    }
    if (attributes.endsWith('/') || voidTags.has(tag.toLowerCase())) continue;
    if (hiddenDepth > 0 || (skipHidden && /\saria-hidden="true"/u.test(attributes))) hiddenDepth++;
  }
  return text;
}
