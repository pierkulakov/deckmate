---
area: accessibility
title: Accessibility
---
## Requirements
- Operate every control and complete every flow with the keyboard alone: no trap, visible focus, logical focus order (WCAG 2.1.1, 2.1.2, 2.4.7).
- Meet 4.5:1 contrast for text and 3:1 for large text, interface components, and graphics in every theme and state (WCAG 1.4.3, 1.4.11).
- Give every control a programmatically determinable name and role that matches its visible label (WCAG 4.1.2).
- Keep pointer targets at least 24 by 24 CSS pixels or meet one of the criterion's exceptions (WCAG 2.5.8).
- Let the user disable animation triggered by interaction, including parallax and background motion (WCAG 2.3.3).
- Fix the target conformance level, A or AA, for the whole product before auditing.
## Area questions
- Which conformance level is required, and where is the commitment written down?
- Which users rely on assistive technology: screen reader, keyboard only, magnification, switch, or voice?
- Which flows lose the most time or become impossible under keyboard-only operation?
- Which theme, background, and state pairs produce the worst contrast ratios on real screens?
- Which custom widgets have no native element equivalent, and where do their roles and states come from?
- Which interface motion continues without user action, and what disables it per user?
## References
- WCAG 2.2 — verify every claim against the success criterion by number and level ([W3C](https://www.w3.org/TR/WCAG22/)).
- WAI-ARIA Authoring Practices Guide — keyboard interaction, roles, and states per widget pattern ([W3C](https://www.w3.org/WAI/ARIA/apg/)).
- MDN, Accessibility — keyboard-navigable widgets, focus management, and semantics ([MDN](https://developer.mozilla.org/en-US/docs/Web/Accessibility)).
- WAI Easy Checks — a first manual pass anyone can run before a formal audit ([W3C](https://www.w3.org/WAI/test-evaluate/easy-checks/)).
## Warning signs
- A modal, menu, or overlay traps the Tab key or leaves focus on a removed element.
- Controls are icon-only with no accessible name; state changes are conveyed by color alone.
- Text over images or video fails contrast in one theme; the focused control cannot be told apart from its neighbors.
- Buttons and links sit closer together or smaller than the target minimum and mis-tap on touch devices.
- Motion cannot be turned off and plays regardless of the user's system setting.
## How to verify
- Complete each user flow with the keyboard alone on video; note every point where focus disappears or the order jumps.
- Measure contrast ratios of the real theme and state pairs and record them against the criterion thresholds.
- Navigate one full flow with a screen reader and check that names, roles, and state changes are announced.
