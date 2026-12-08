import type { SVGProps } from 'react';

// 2026-11-11: effort reads as weight — a kettlebell. The solid body carries as much mass as the bold number beside it,
// where an outline mark was lost on the metal band.
// 2026-11-22: the handle flares outward and is wider than the body's top. With straight legs narrower than the body
// the mark read as a padlock at 12–16 px, and a padlock already means a blocked card; a shackle never flares.
export function EffortIcon({ size = 16, className = '', ...props }: SVGProps<SVGSVGElement> & { size?: number | string }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} className={`effort-icon${className ? ' ' + className : ''}`}>
    <path d="M7 10.5 5.6 6.2A1.7 1.7 0 0 1 7.2 4h9.6a1.7 1.7 0 0 1 1.6 2.2L17 10.5" />
    <path d="M7.4 21.5A6.8 6.8 0 1 1 16.6 21.5Z" fill="currentColor" stroke="none" />
  </svg>;
}
