import { Component, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import type { CatalogCard, CatalogView } from '../src/catalog-contracts.ts';
import type { DataSource } from '../src/workspace-contracts.ts';
import { isActiveCatalogCard } from '../src/catalog-hand.ts';
import { buildCatalogLookups, familyChildren, type CatalogLookups } from './catalog-lookups.ts';
import { tileProjector } from './card-tile-equality.ts';
import { catalogStore } from './catalog-store.ts';
import { firstDeckStickyLayout } from './catalog-sticky-layout.ts';
import { entranceTileStep } from './useDeckEntrance.ts';
import { stagedOpening } from './useDeckTransition.ts';
import { SubCardProgress } from './components/CardFamily.tsx';
import { CardIdChip } from './components/CardPreview.tsx';
import { cardHeroEffort } from './components/CardPropertiesPanel.tsx';
import { CardSheet, CardSheetMarks, CardSheetTitle } from './components/CardSheet.tsx';
import { CardTags } from './components/CardTags.tsx';
import { JourneyTrack, heroJourneyRun } from './components/JourneyTrack.tsx';
import { CatalogCardTile } from './components/CatalogCardTile.tsx';
import { countDeckCards, DeckNeighborRail, ReaderFitAnchor } from './components/Deck.tsx';
import { DeckPicker } from './components/DeckPicker.tsx';
import { Button } from './components/ui/button.tsx';

/** About the first screen of a deck, the part of an opening deck that reaches the first frames. */
const deckViewportCards = 30;
const sampleLimit = 48;
const noop = () => {};
const noHands = new Map<string, Record<string, number>>();

/**
 * What the sample shows before its cards, in order: a copy of the gallery on the sample's page, as the board's main
 * area holds it before a deck opens; a pointer arriving on the cover of that deck; the gallery row frozen on the stage
 * with that cover's feedback part-way, as a press leaves it until the deck arrives; the flight of the row to the
 * deck's shelf, with the deck taking the gallery's place under the stage; and the landed deck with a pointer arriving
 * on one of its tiles. A card of each kind the sample holds then opens on that deck in turn, the pointed one first.
 * The page holds the gallery first because an opening deck is drawn into the raster tiles the gallery leaves, and a
 * tile that is drawn into again takes other GPU programs than a new one.
 */
const deckSteps = ['gallery', 'hover', 'held', 'flight', 'landed'] as const;
const sheetKinds = ['hero', 'task', 'doc'] as const;

/** The properties that change how a tile face is drawn: one tile per combination present in the project. */
function faceSignature(card: CatalogCard): string {
  return [card.kind, card.state ?? '', Boolean(card.owner), Boolean(card.tags?.length), card.priority ?? '', card.effort != null,
    Boolean(card.openQuestions?.length), Boolean(card.parentId), Boolean(card.dependsOn?.length)].join('|');
}

/** The decks whose covers the gallery on the page shows: a flight can be staged only from one of them. */
function coversOnScreen(gallery: HTMLElement | null): Set<string> {
  const shown = new Set<string>();
  for (const cover of gallery?.querySelectorAll<HTMLElement>('.catalog-cover-item [data-deck-cover]') ?? []) {
    const box = cover.getBoundingClientRect();
    if (box.width && box.bottom > 0 && box.top < innerHeight && cover.dataset.deckCover) shown.add(cover.dataset.deckCover);
  }
  return shown;
}

/**
 * The largest deck with the first screen of its tiles, and one more tile for every other kind of face in the project.
 * A deck whose cover the gallery shows comes first, so that its flight can be staged.
 */
function sampleDeck(catalog: CatalogView, onScreen: ReadonlySet<string>) {
  const active = catalog.cards.filter(isActiveCatalogCard);
  const cardsByDeck = buildCatalogLookups(active).cardsByDeck;
  const largest = [...cardsByDeck].filter(([id]) => id).sort((first, second) => second[1].length - first[1].length);
  const [deckId, deckCards] = largest.find(([id]) => onScreen.has(id!)) ?? largest[0] ?? [null, []];
  const cards = deckCards.slice(0, deckViewportCards);
  const seen = new Set(cards.map(faceSignature));
  for (const card of active) {
    if (cards.length >= sampleLimit) break;
    const signature = faceSignature(card);
    if (!seen.has(signature)) { seen.add(signature); cards.push(card); }
  }
  const counts = new Map([...cardsByDeck].map(([id, members]) => [id, countDeckCards(members)]));
  return { deck: catalog.decks.find(candidate => candidate.id === deckId), cards, counts };
}

/**
 * A card open on the sample deck: the sheet's material with the title of a real card, the dock above its band (the
 * Journey its Sub Cards follow, its tags and its reference chip) and the band's marks. The text of the card and its
 * controls are not drawn: they would be read from the project.
 */
function SampleSheet({ card, catalog, lookups, source, height }: { card: CatalogCard; catalog: CatalogView; lookups: CatalogLookups; source: DataSource; height: string }) {
  const deck = catalog.decks.find(candidate => candidate.id === card.deckId);
  const children = card.kind === 'hero' ? familyChildren(lookups, card.id) : [];
  const run = heroJourneyRun(children, catalog.journeys);
  const tags = [...new Set(card.tags ?? [])];
  return <CardSheet glare frame={{ className: 'card-preview-' + card.kind, style: height ? { '--preview-height': height } as CSSProperties : undefined }}
    context={<DeckPicker catalog={catalog} source={source} decks={catalog.decks} current={card.deckId} shown={deck} text={deck?.title ?? ''} />}
    tools={<Button type="button" variant="ghost" size="icon"><X size={20} /></Button>}
    sheet={{ 'data-state': card.kind === 'task' ? card.state ?? undefined : undefined }}
    band={{ children: <CardSheetMarks card={card} members={catalog.members ?? []} effort={card.kind === 'hero' ? cardHeroEffort(card, catalog) : card.effort}>
      {card.kind === 'hero' && <SubCardProgress cards={children.filter(child => child.kind === 'task')} cardsById={lookups.cardById} />}
    </CardSheetMarks> }}
    rail={{ children: <Button type="button" variant="ghost" size="icon"><SlidersHorizontal size={17} /></Button> }}>
    <div className="card-preview-scroll">
      <div className="card-preview-panels"><CardSheetTitle card={card} definitions={catalog.projectTags} /></div>
      <div className="card-preview-dock">
        {run && run.cards.length > 0 && <div className="card-preview-dock-journey"><JourneyTrack title={run.definition?.title ?? run.reference.journeyId}
          version={run.reference.version} steps={run.definition?.steps ?? []} cards={run.cards} description={run.definition?.description}
          members={catalog.members} cardsById={lookups.cardById} /></div>}
        {tags.length > 0 && <div className="card-preview-tags"><CardTags tags={tags} definitions={catalog.projectTags} cardsById={lookups.cardById} /></div>}
        <div className="card-preview-dock-row"><CardIdChip cardId={card.id} onCopy={noop} /></div>
      </div>
    </div>
  </CardSheet>;
}

/** A still copy of the gallery, laid over the sample's page where the gallery lies on the board's main area. */
function galleryCopy(gallery: HTMLElement, main: HTMLElement): HTMLElement {
  const copy = gallery.cloneNode(true) as HTMLElement;
  for (const element of [copy, ...copy.querySelectorAll('[id]')]) element.removeAttribute('id');
  const box = gallery.getBoundingClientRect(), area = main.getBoundingClientRect();
  Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${box.left - area.left + main.scrollLeft}px`, top: `${box.top - area.top + main.scrollTop}px`, width: `${box.width}px` });
  return copy;
}

const finite = (motion: Animation) => Number.isFinite(motion.effect?.getComputedTiming().endTime);
const coverItem = (gallery: HTMLElement, id: string) => gallery.querySelector(`[data-deck-cover="${CSS.escape(id)}"]`)?.closest<HTMLElement>('.catalog-cover-item');
const transitions = (element: Element | null | undefined) => (element?.getAnimations({ subtree: true }) ?? []).filter(finite);
/**
 * The transitions a staged pointer has started on an element, at twice their pace: one frame of an easing layer is what
 * the GPU needs a program for, and the opening scene waits for the sample.
 */
function eased(element: Element | null | undefined) {
  const motions = transitions(element);
  for (const motion of motions) motion.updatePlaybackRate(2);
  return Promise.allSettled(motions.map(motion => motion.finished));
}
/**
 * The pointer's feedback on a cover, stopped half-way out. A press seldom waits for that feedback to finish, and the
 * row is frozen with what was painted (useDeckTransition.ts): a satin and a pencil that are part-way take other GPU
 * programs than whole ones.
 */
function halfPointed(cover: HTMLElement) {
  cover.classList.remove('is-transition-hover');
  for (const motion of transitions(cover)) { motion.pause(); motion.currentTime = Number(motion.effect!.getComputedTiming().endTime) / 2; }
}

interface MaterialSampleProps { source: DataSource; settle: () => Promise<void>; onDrawn: (whole: boolean) => void }

/** 2026-12-26: a fault in the sample ends the sample, not the board it is drawn behind. */
class SampleBoundary extends Component<{ children: ReactNode; onFault: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFault(); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** A sample with a fault counts as drawn: the same project would bring the fault back on every start. */
export function MaterialSample(props: MaterialSampleProps) {
  return <SampleBoundary onFault={() => props.onDrawn(true)}><SampleSteps {...props} /></SampleBoundary>;
}

/**
 * 2026-12-07: on a first run the GPU compiles a program for every material the first time it is drawn, and an opening
 * deck or card that draws them first freezes its motion for hundreds of milliseconds. Behind the opening scene the
 * sample draws what those two gestures draw, in their order: the pointer on a gallery cover, the flight of the frozen
 * gallery row to the deck's shelf (useDeckTransition.ts), tiles of the real catalog and the shelf of their space
 * arriving under its stage in the wrappers of an open deck, the pointer on a tile, and the sheet of an open card
 * (CardSheet.tsx). `settle` lets each step reach the screen; `onDrawn` tells whether there was a deck to draw.
 */
function SampleSteps({ source, settle, onDrawn }: MaterialSampleProps) {
  const [sample] = useState(() => {
    const catalog = catalogStore(source).getSnapshot().catalog;
    const main = document.querySelector<HTMLElement>('.first-screen .workspace-main');
    if (!catalog || !main) return null;
    const gallery = main.querySelector<HTMLElement>('.deck-gallery');
    const picked = sampleDeck(catalog, coversOnScreen(gallery));
    if (!picked.deck) return null;
    // The page has the box of the main area and, like it, keeps a gutter for its scrollbar.
    const box = main.getBoundingClientRect();
    const area: CSSProperties = { left: box.left, top: box.top, width: box.width, height: box.height };
    const copy = gallery && coverItem(gallery, picked.deck.id) ? galleryCopy(gallery, main) : null;
    return { catalog, copy, area, sticky: firstDeckStickyLayout(), cards: picked.cards, counts: picked.counts, deck: picked.deck };
  });
  const lookups = useMemo(() => sample && buildCatalogLookups(sample.catalog.cards, sample.catalog.subCardOrder), [sample]);
  const project = useMemo(() => sample && lookups && tileProjector(new WeakMap(), lookups, sample.catalog, noHands), [sample, lookups]);
  const root = useRef<HTMLDivElement>(null), ground = useRef<HTMLDivElement>(null), page = useRef<HTMLElement>(null), rail = useRef<HTMLElement>(null);
  const scene = useRef<ReturnType<typeof stagedOpening>>(null);
  const flown = useRef<Promise<void> | null>(null);
  const [shown, setShown] = useState(0);
  const [step, setStep] = useState(0);
  const total = sample?.cards.length ?? 0;
  const sheets = useMemo(() => sheetKinds.flatMap(kind => sample?.cards.find(card => card.kind === kind) ?? []), [sample]);
  const name = step < deckSteps.length ? deckSteps[step] : 'card';
  const opened = name === 'card' ? sheets[step - deckSteps.length] : undefined;
  const [filled] = useState(() => { let whole = () => {}; return { promise: new Promise<void>(resolve => { whole = resolve; }), whole }; });
  const deckShown = step >= deckSteps.indexOf('flight');

  // Under the stage the tiles mount a step at a time, as in an opening deck.
  useEffect(() => {
    if (!deckShown) return;
    if (shown >= total) { filled.whole(); return; }
    const frame = requestAnimationFrame(() => startTransition(() => setShown(shown + entranceTileStep)));
    return () => cancelAnimationFrame(frame);
  }, [deckShown, shown, total, filled]);

  // The copy of the gallery lies on the page until the flight; its entrances have nothing to play.
  useLayoutEffect(() => {
    const copy = sample?.copy;
    if (!copy || !ground.current) return;
    ground.current.prepend(copy);
    for (const motion of copy.getAnimations({ subtree: true }).filter(finite)) motion.finish();
    return () => copy.remove();
  }, [sample]);
  // The stage holds the frozen row over the copy, then flies it in the frame that puts the deck in the copy's place.
  useLayoutEffect(() => {
    const copy = sample?.copy;
    if (name === 'held' && copy?.isConnected && ground.current && root.current && !scene.current) {
      const cover = coverItem(copy, sample!.deck.id);
      if (cover) halfPointed(cover);
      scene.current = stagedOpening(copy, ground.current, root.current, sample!.deck.id);
    } else if (name === 'flight' && page.current) {
      flown.current ??= scene.current?.fly(page.current) ?? null;
      copy?.remove();
    } else if (name === 'landed') { scene.current?.land(); scene.current = null; }
  }, [sample, name]);
  useEffect(() => {
    if (!sample) { onDrawn(false); return; }
    let active = true;
    const next = () => { if (!active) return; if (step < deckSteps.length + sheets.length - 1) setStep(step + 1); else onDrawn(true); };
    const settled = (motion: Promise<unknown>) => motion.then(() => active ? settle() : undefined).then(next);
    if (name === 'gallery') void (sample.copy ? settle().then(next) : next());
    else if (name === 'hover') {
      // The pointer arrives on the cover: its satin and its pencil ease in over their own transitions (deck-cover.css).
      const cover = sample.copy && coverItem(sample.copy, sample.deck.id);
      if (!cover) next();
      else { cover.classList.add('is-transition-hover'); void eased(cover).then(next); }
    } else if (name === 'held') void (scene.current ? settle().then(next) : next());
    else if (name === 'flight') void Promise.all([flown.current, filled.promise]).then(next);
    else if (name === 'landed') {
      // The pointer arrives on the tile of the first card to open: its ring, its light and its controls ease in (styles.css).
      const tile = sheets[0] && page.current?.querySelector<HTMLElement>(`.deck-card-space[data-card-id="${CSS.escape(sheets[0].id)}"]`);
      if (tile) tile.dataset.pointed = '';
      void settled(eased(tile));
    } else void settle().then(next);
    return () => { active = false; };
  }, [sample, sheets, filled, opened, name, step, settle, onDrawn]);
  useEffect(() => () => { scene.current?.leave(); scene.current = null; }, []);

  if (!sample || !lookups || !project) return null;
  const { area, cards, catalog, counts, deck, sticky } = sample;
  const open = Boolean(opened);
  // An open card ends at the visible bottom of the page, as the deck fits it (Deck.tsx).
  const fit = opened ? rail.current?.style.getPropertyValue('--reader-fit') ?? '' : '';
  return <div ref={root} className="material-sample" data-material-sample={opened ? 'card-' + opened.kind : name} aria-hidden="true" inert>
    <div ref={ground} className="material-sample-page board-main" style={area}>
      <section ref={page} className={'deck-view catalog-view is-deck-open' + (open ? ' has-preview' : '')} {...sticky}
        style={{ ...sticky.style, visibility: deckShown ? undefined : 'hidden' }}>
        <DeckNeighborRail catalog={catalog} current={deck} counts={counts} source={source} disabled={false} baseline={null}
          catalogCards={catalog.cards} onOpen={noop} />
        <header className="deck-open-toolbar page-head" />
        <div className="catalog-workbench has-action-rail">
          <nav ref={rail} className="deck-action-rail"><ReaderFitAnchor /></nav>
          <div className={'catalog-content-layout ' + (open ? 'has-preview' : 'has-summary')} style={fit ? { '--preview-height': fit } as CSSProperties : undefined}>
            {opened ? <div className="catalog-preview-slot"><div className="card-preview-layout"><SampleSheet key={opened.id} card={opened} catalog={catalog} lookups={lookups} source={source} height={fit} /></div></div>
              : <aside className="deck-overview glass-sheet" />}
            <div className="catalog-resize-handle" />
            <div className="catalog-results">
              <div className="catalog-results-body"><section className="catalog-card-group">
                <div className="deck-grid catalog-card-grid">
                  {cards.slice(0, shown).map(card => <CatalogCardTile key={card.id} {...project(card)} selected={card === opened} checked={false}
                    selectionActive={false} disabled={false} onOpen={noop} onToggle={noop} onFamilyOpen={noop} onQuickSettings={noop} />)}
                </div>
              </section></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>;
}
