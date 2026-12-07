import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localIsoDate } from '../src/catalog-hand.ts';
import { editProjectCatalog, emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import { saveJourneyTemplate } from '../server/journey-templates.ts';

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-journey-templates-sweep-'));
  roots.push(root);
  for (const directory of ['features', 'docs', 'tasks']) await mkdir(path.join(root, directory));
  await writeFile(path.join(root, 'features/vehicle.md'), '# Vehicles\n\n## 1 — Tiger\n### 1.0 Legacy task (план)\nExisting content.\n');
  const manifest = emptyManifest();
  manifest.spaces.push({ id: 'production', title: 'Production' });
  for (const [id, kind] of [['assets', 'asset'], ['code', 'task']] as const) {
    manifest.decks.push({ id, kind, spaceId: 'production', title: id, icon: 'box', color: '#123456', description: '' });
  }
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(manifest));
  return root;
}

it('save-journey-template stamps the update date of the local calendar day', async () => {
  const root = await fixture();
  await editProjectCatalog(root, { action: 'create-journey', title: 'Vehicle pipeline', deckId: 'assets', manifestHash: (await readProjectCatalog(root)).manifestHash,
    steps: [{ id: 'review', title: 'Review %PARENT_TITLE%', markdown: 'Verify %PARENT_TITLE%.', deckId: 'code', owner: null, dependsOn: [] }] });
  const catalog = await readProjectCatalog(root);
  const journey = catalog.journeys![0];
  await saveJourneyTemplate(root, catalog, { action: 'save-journey-template', journeyId: journey.id, journeyHash: journey.fileHash,
    title: 'Vehicle template', description: '', category: 'Production', tags: [], manifestHash: catalog.manifestHash });
  const saved = await readProjectCatalog(root);
  // 2026-11-16: UTC midnight must not stamp yesterday's date for a user still before local midnight.
  expect(saved.journeyTemplates!.find(template => template.source === 'project')!.updated).toBe(localIsoDate());
  expect(saved.warnings).toEqual([]);
});
