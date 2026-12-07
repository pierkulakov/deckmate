import './focus.js';

/** 2026-11-13: sharing Tab intent with the launcher keeps Escape, shortcuts and pointer returns quiet.
 *  The CSS guard also covers engines that ignore focusVisible and focus restored by dialog libraries. */
export function moveFocus(element: HTMLElement | null | undefined, options: Omit<FocusOptions, 'focusVisible'> & { quiet?: boolean } = {}): void {
  const { quiet = false, ...focusOptions } = options;
  element?.focus({ ...focusOptions, focusVisible: !quiet && document.documentElement?.hasAttribute('data-tab-focus') === true });
}

/** 2026-12-07: keys that move focus from item to item are navigation as Tab is; focus.js keeps the flag for Tab itself. */
export function showKeyboardFocus(): void {
  document.documentElement.setAttribute('data-tab-focus', '');
}
