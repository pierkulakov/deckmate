import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatNumber, locale, useLang } from '../i18n.ts';
import { addDays, dayDistance, formatPlanningDate, isoWeek, monthStart } from '../planning-metrics.ts';
import { ReservedGroup, ReservedText } from '../ReservedText.tsx';

export const dayWidth = 10;
const weekWidth = dayWidth * 7;
// 2026-11-18: a 0001–9999 plan at 10 px/day exceeds browser layout limits. Compress only the scrollbar's travel.
const maxScrollWidth = 8_000_000;

export function daysInMonth(month: string) {
  const last = new Date(`${month}T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return last.getUTCDate();
}

function visibleTicks(start: string, days: number, first: number, last: number) {
  const months: { date: string; day: number; length: number }[] = [];
  const weeks: { date: string; day: number }[] = [];
  const month = monthStart(addDays(start, first));
  for (let day = dayDistance(start, month); day <= last;) {
    const date = addDays(start, day);
    const length = daysInMonth(date);
    months.push({ date, day, length });
    day += length;
  }
  const firstMonday = (8 - (new Date(`${start}T00:00:00Z`).getUTCDay() || 7)) % 7;
  for (let day = firstMonday + Math.max(0, Math.floor((first - firstMonday) / 7)) * 7; day <= last && day < days; day += 7) {
    weeks.push({ date: addDays(start, day), day });
  }
  return { months, weeks };
}

const monthNames = Object.fromEntries((['en', 'ru'] as const).map(lang => [lang,
  new Intl.DateTimeFormat(locale(lang), { month: 'long', timeZone: 'UTC' })]));

export function PlanningAxisScale({ start, days, today, inset, height, stripTop, weekTop, monthTop, lineTop, label, children }: {
  start: string; days: number; today: string; inset: number; height: number; stripTop: number; weekTop: number; monthTop: number; lineTop: number; label: string;
  children: (project: (x: number) => number) => ReactNode;
}) {
  const lang = useLang();
  const scroll = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ pointer: number; left: number; start: number } | null>(null);
  const [view, setView] = useState({ left: 0, width: 0, badge: 0 });
  const width = days * dayWidth + inset * 2;
  const track = Math.min(width, maxScrollWidth);
  const scaleAt = (viewport: number) => track < width ? (width - viewport) / (track - viewport) : 1;
  const scale = scaleAt(view.width);
  const left = view.left * scale;
  const todayDay = dayDistance(start, today);
  const todayX = inset + todayDay * dayWidth;
  function home(element: HTMLDivElement) { element.scrollLeft = (todayX - element.clientWidth * .22) / scaleAt(element.clientWidth); }
  useLayoutEffect(() => {
    const element = scroll.current!;
    let frame = 0;
    let viewport = element.clientWidth;
    const measure = () => {
      viewport = element.clientWidth;
      const next = { left: element.scrollLeft, width: viewport, badge: badge.current!.offsetWidth };
      setView(previous => next.left === previous.left && next.width === previous.width && next.badge === previous.badge ? previous : next);
    };
    home(element);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    resize.observe(badge.current!);
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const before = element.scrollLeft;
      element.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1) / scaleAt(viewport);
      if (before !== element.scrollLeft) event.preventDefault();
    };
    element.addEventListener('wheel', wheel, { passive: false });
    const scrolled = () => { if (!frame) frame = requestAnimationFrame(() => {
      frame = 0; const left = element.scrollLeft;
      setView(previous => previous.left === left ? previous : { ...previous, left });
    }); };
    element.addEventListener('scroll', scrolled);
    return () => { resize.disconnect(); cancelAnimationFrame(frame); element.removeEventListener('wheel', wheel); element.removeEventListener('scroll', scrolled); };
  }, [start, width, todayX]);

  // 2026-11-18: render a month's buffer either side; never format a year-10000 sentinel as a four-digit date.
  const first = Math.min(days - 1, Math.max(0, Math.floor((left - inset) / dayWidth / 31) * 31 - 31));
  const last = Math.min(days - 1, Math.ceil((left + view.width) / dayWidth / 31) * 31 + 31);
  const ticks = useMemo(() => visibleTicks(start, days, first, last), [start, days, first, last]);
  const shift = left - view.left;
  const tickX = (day: number) => inset + day * dayWidth - shift;
  const clock = new Date();
  const nowX = tickX(todayDay + (clock.getHours() * 60 + clock.getMinutes()) / 1440);
  const todayLabels = useMemo(() => ({ en: formatPlanningDate(today, 'en'), ru: formatPlanningDate(today, 'ru') }), [today]);
  // 2026-11-18: real controls keep their Tab stops, including distant records. Only offscreen distances can be compressed.
  const compressedLeft = scale === 1 ? 0 : left;
  const events = useMemo(() => children(x => {
    if (scale === 1) return x;
    const visible = Math.min(view.width, Math.max(0, x - compressedLeft));
    return (x - visible) / scale + visible;
  }), [children, compressedLeft, view.width, scale]);
  return <div className="timeline-axis-panel glass-panel"><div className="timeline-band"><div className="timeline-scroll" ref={scroll} tabIndex={0} role="region" aria-label={label}
    onFocusCapture={event => {
      const target = event.target;
      const date = target.dataset.axisDate;
      if (scale === 1 || !date) return;
      const element = event.currentTarget;
      const x = inset + dayDistance(start, date) * dayWidth;
      const end = target.dataset.axisEnd ? inset + (dayDistance(start, target.dataset.axisEnd) + 1) * dayWidth : x;
      const outside = () => end < element.scrollLeft * scale || x > element.scrollLeft * scale + element.clientWidth;
      if (!outside()) return;
      requestAnimationFrame(() => {
        if (target === document.activeElement && outside()) element.scrollLeft = (x - element.clientWidth * .22) / scale;
      });
    }}
    onKeyDown={event => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Home') { event.preventDefault(); home(event.currentTarget); }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); event.currentTarget.scrollLeft += (event.key === 'ArrowRight' ? weekWidth : -weekWidth) / scale; }
    }}
    onPointerDown={event => {
      if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return;
      drag.current = { pointer: event.pointerId, start: event.clientX, left: event.currentTarget.scrollLeft };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => { if (drag.current?.pointer === event.pointerId) event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.start) / scale; }}
    onLostPointerCapture={event => { if (drag.current?.pointer === event.pointerId) drag.current = null; }}>
    <div className="timeline-canvas" style={{ width: track, height }}>
      {ticks.months.map(({ date, day, length }) => {
        const month = new Date(`${date}T00:00:00Z`);
        const size = { left: tickX(day), width: length * dayWidth };
        return <Fragment key={date}><span className="timeline-month" style={{ ...size, top: monthTop }}><span className="timeline-month-label"><ReservedGroup>{language => <>{monthNames[language].format(month)}<small>{date.slice(0, 4)}</small></>}</ReservedGroup></span></span>
          <span className="timeline-month-strip" style={{ ...size, top: stripTop }} aria-hidden="true" /></Fragment>;
      })}
      <span className="timeline-now-line" style={{ left: nowX, top: lineTop }} aria-hidden="true" />
      {ticks.weeks.map(({ date, day }) => <span key={date} className={`timeline-week-label${day <= todayDay && todayDay < day + 7 ? ' is-current' : ''}`} style={{ left: tickX(day), top: weekTop, width: weekWidth }}>{formatNumber(isoWeek(date), 0, lang)}</span>)}
      <span ref={badge} className={`timeline-now${nowX - view.left < view.badge ? ' is-forward' : ''}`} style={{ left: nowX, top: stripTop }}><ReservedText values={todayLabels} /></span>
      <div className="timeline-past" style={{ width: Math.min(track, Math.max(0, nowX)) }} aria-hidden="true" />
      {events}
    </div>
  </div></div></div>;
}
