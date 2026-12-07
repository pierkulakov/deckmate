import type { CatalogCard, CatalogMember, CatalogView } from '../src/catalog-contracts.ts';
import { openDependencies } from '../src/dependency-contracts.ts';
import { familyChildren, type CatalogLookups, type ChecklistProgress } from './catalog-lookups.ts';

export type CardTileLookups = Pick<CatalogLookups, 'cardById' | 'childrenByParent' | 'outgoingByCard' | 'milestoneProgress' | 'checklistByCard'>;
// 2026-11-28: a projection holds only its tile's entries, as ordinary maps; the full lookups parse checklists on read.
type CompactTileLookups = Omit<CardTileLookups, 'checklistByCard'> & { checklistByCard: Map<string, ChecklistProgress> };
export type CardTileCatalog = Pick<CatalogView, 'runs' | 'milestones'> & {
  // A full catalog can identify its revision; that timestamp alone does not change a tile.
  indexedAt?: string;
};

export interface TileData {
  card: CatalogCard;
  lookups: CardTileLookups;
  members: CatalogMember[];
  tagDefinitions?: CatalogView['projectTags'];
  catalog?: CardTileCatalog;
}

const noIds: readonly string[] = [];

function sameData(previous: unknown, next: unknown): boolean {
  return previous === next || JSON.stringify(previous) === JSON.stringify(next);
}

function sameAcceptance(ids: readonly string[], previous: CardTileLookups, next: CardTileLookups): boolean {
  return ids.every(id => (previous.cardById.get(id)?.state === 'done') === (next.cardById.get(id)?.state === 'done'));
}

function samePrerequisites(ids: readonly string[], previous: CardTileLookups, next: CardTileLookups): boolean {
  return sameAcceptance(ids, previous, next)
    && openDependencies(ids, previous.cardById).length === openDependencies(ids, next.cardById).length;
}

/** 2026-11-05: memoized tiles must not retain an entire old catalog revision for each edited card. */
function projectLookups(card: CatalogCard, lookups: CatalogLookups): CompactTileLookups {
  const childrenByParent: CardTileLookups['childrenByParent'] = new Map();
  const relatedIds = new Set([card.id, ...card.dependsOn ?? [], ...lookups.outgoingByCard.get(card.id) ?? []]);
  for (const parentId of [card.parentId, card.kind === 'hero' ? card.id : null]) {
    if (!parentId) continue;
    relatedIds.add(parentId);
    const children = familyChildren(lookups, parentId);
    if (!children.length) continue;
    childrenByParent.set(parentId, children);
    for (const child of children) {
      relatedIds.add(child.id);
      for (const dependencyId of child.dependsOn ?? []) relatedIds.add(dependencyId);
    }
  }
  const cardById: CardTileLookups['cardById'] = new Map();
  for (const id of relatedIds) {
    const related = lookups.cardById.get(id);
    if (related) cardById.set(id, related);
  }
  const outgoingByCard: CardTileLookups['outgoingByCard'] = new Map();
  const outgoing = lookups.outgoingByCard.get(card.id);
  if (outgoing) outgoingByCard.set(card.id, outgoing);
  const milestoneProgress: CardTileLookups['milestoneProgress'] = new Map();
  const progress = card.milestone ? lookups.milestoneProgress.get(card.milestone) : undefined;
  if (card.milestone && progress) milestoneProgress.set(card.milestone, progress);
  const checklistByCard: CompactTileLookups['checklistByCard'] = new Map();
  const checklist = lookups.checklistByCard.get(card.id);
  if (checklist) checklistByCard.set(card.id, checklist);
  return { cardById, childrenByParent, outgoingByCard, milestoneProgress, checklistByCard };
}

export type TileProjection = Omit<TileData, 'lookups'> & { lookups: CompactTileLookups; handPositions?: Record<string, number> };

/** 2026-11-26: windowing decides which cards need a projection. Across revisions retain only small,
 * equivalent projections, never the index of the revision that produced them. */
export function tileProjector(previous: WeakMap<CatalogCard, TileProjection>, lookups: CatalogLookups, catalog: CatalogView,
  hands: ReadonlyMap<string, Record<string, number>>) {
  const current = new WeakMap<CatalogCard, TileProjection>();
  const runs = new Map(catalog.runs?.map(run => [run.id, run]));
  const milestones = new Map(catalog.milestones?.map(milestone => [milestone.id, milestone]));
  const members = catalog.members ?? [];
  return (card: CatalogCard) => {
    const cached = current.get(card);
    if (cached) return cached;
    const run = card.run && runs.get(card.run), milestone = card.milestone && milestones.get(card.milestone);
    const data = { card, members, tagDefinitions: catalog.projectTags, lookups: projectLookups(card, lookups),
      catalog: { runs: run ? [run] : [], milestones: milestone ? [milestone] : [] }, handPositions: hands.get(card.id) };
    const old = previous.get(card);
    const projection = old && sameCardTileData(old, data) && sameData(old.handPositions, data.handPositions) ? old : data;
    previous.set(card, projection);
    current.set(card, projection);
    return projection;
  };
}

function sameFamily(previous: TileData, next: TileData): boolean {
  const parentId = next.card.parentId;
  if (parentId && (!sameData(previous.lookups.cardById.get(parentId), next.lookups.cardById.get(parentId))
    || !sameData(familyChildren(previous.lookups, parentId), familyChildren(next.lookups, parentId)))) return false;
  if (next.card.kind !== 'hero') return true;
  const previousChildren = familyChildren(previous.lookups, next.card.id);
  const nextChildren = familyChildren(next.lookups, next.card.id);
  if (!sameData(previousChildren, nextChildren)) return false;
  // 2026-11-26: an external prerequisite can stop blocking a segment without changing its workflow state.
  return nextChildren.every(child => samePrerequisites(child.dependsOn ?? noIds, previous.lookups, next.lookups));
}

function samePlanning(previous: TileData, next: TileData): boolean {
  const { run, milestone } = next.card;
  if ((run || milestone) && Boolean(previous.catalog) !== Boolean(next.catalog)) return false;
  if (run && !sameData(previous.catalog?.runs?.find(candidate => candidate.id === run), next.catalog?.runs?.find(candidate => candidate.id === run))) return false;
  if (!milestone) return true;
  return sameData(previous.catalog?.milestones?.find(candidate => candidate.id === milestone), next.catalog?.milestones?.find(candidate => candidate.id === milestone))
    && sameData(previous.lookups.milestoneProgress.get(milestone), next.lookups.milestoneProgress.get(milestone));
}

/** 2026-11-05: compare only the catalog data the tile presents; attachment refresh has its own subscription. */
export function sameCardTileData(previous: TileData, next: TileData): boolean {
  // sourceHash alone misses optimistic properties and options/manifest fields projected onto the card.
  if (!sameData(previous.card, next.card) || !sameData(previous.members, next.members)
    || !sameData(previous.tagDefinitions, next.tagDefinitions)) return false;
  if (previous.lookups !== next.lookups) {
    const previousOutgoing = previous.lookups.outgoingByCard.get(next.card.id) ?? noIds;
    const nextOutgoing = next.lookups.outgoingByCard.get(next.card.id) ?? noIds;
    if (!sameData(previousOutgoing, nextOutgoing)
      || !samePrerequisites(next.card.dependsOn ?? noIds, previous.lookups, next.lookups)
      || !sameData(previous.lookups.checklistByCard.get(next.card.id), next.lookups.checklistByCard.get(next.card.id))
      || !sameAcceptance(nextOutgoing, previous.lookups, next.lookups)
      || !sameFamily(previous, next)) return false;
  }
  return samePlanning(previous, next);
}
