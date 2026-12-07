import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const voidTags = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };

/**
 * 2026-11-29: the text a person reads in a rendered element. Subtrees marked aria-hidden are skipped, so a label that
 * reserves the width of its other translation (ReservedGroup in client/ReservedText.tsx) reads in the shown language only.
 */
export function visibleText(element: ReactElement): string {
  let hiddenDepth = 0;
  let text = '';
  for (const [, closing, tag, attributes, content] of renderToStaticMarkup(element).matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/gu)) {
    if (content !== undefined) {
      if (hiddenDepth === 0) text += content.replace(/&(?:amp|lt|gt|quot|#x27);/gu, entity => entities[entity]);
      continue;
    }
    if (closing) {
      if (hiddenDepth > 0) hiddenDepth--;
      continue;
    }
    if (attributes.endsWith('/') || voidTags.has(tag.toLowerCase())) continue;
    if (hiddenDepth > 0 || /\saria-hidden="true"/u.test(attributes)) hiddenDepth++;
  }
  return text;
}
