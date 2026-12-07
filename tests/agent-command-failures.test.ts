import { afterEach, expect, it, vi } from 'vitest';
import { AgentToolError } from '../src/agent-tools.ts';
import { callAgentTool, reportAgentCard } from '../server/agent-ops.ts';
import { run as create } from '../tools/commands/create.ts';
import { run as update } from '../tools/commands/update.ts';
import { run as report } from '../tools/commands/report.ts';
import type { CommandContext } from '../tools/commands/types.ts';

vi.mock('../server/agent-ops.ts', () => ({ callAgentTool: vi.fn(), reportAgentCard: vi.fn() }));
const exitCode = process.exitCode;
const context: CommandContext = {
  root: 'fixture', source: 'sandbox',
  config: { dataRoot: 'fixture', writeRoot: 'fixture', editMode: 'direct', projectName: 'Test', port: 4317, python: 'python' },
  catalog: { rootIdentity: 'fixture', documents: [], cards: [], spaces: [], decks: [], tracks: [], warnings: [], formatLanguage: 'en', manifestHash: '',
    configured: true, indexedAt: '', members: [{ id: 'explicit', label: 'Explicit', kind: 'agent', aliases: [] }] },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  process.exitCode = exitCode;
});

it.each([create, update])('prints the complete agent failure and exits 1', async run => {
  const failure = new AgentToolError('Saved, but reread failed', 'call brief before retrying', true);
  vi.mocked(callAgentTool).mockRejectedValueOnce(failure);
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  await run(context, ['card-or-title'], new Map());
  expect(JSON.parse(output.mock.calls[0][0])).toEqual(failure.toFailure());
  expect(process.exitCode).toBe(1);
});

// 2026-11-22: a stale --rev must print the same {error, next} refusal the MCP transport sends, hint included.
it('prints the stale-rev report refusal with its next-step hint', async () => {
  const failure = new AgentToolError('card changed since rev', 'call brief with since=deaddeaddead, then retry with the new rev');
  vi.mocked(reportAgentCard).mockRejectedValueOnce(failure);
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  await report(context, ['c-1a2b3c4d5e'], new Map([['file', 'report.md'], ['member', 'explicit'], ['rev', 'deaddeaddead']]));
  expect(JSON.parse(output.mock.calls[0][0])).toEqual(failure.toFailure());
  expect(process.exitCode).toBe(1);
  expect(reportAgentCard).toHaveBeenCalledWith(context, 'c-1a2b3c4d5e', 'explicit',
    { file: 'report.md', state: undefined, rev: 'deaddeaddead' });
});

it('passes the report rev through and omits it when absent', async () => {
  vi.mocked(reportAgentCard).mockResolvedValue({ card: { ref: 'c-1a2b3c4d5e', title: 'T', rev: '0123456789ab' }, result: { warnings: [], via: 'files' } } as never);
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  await report(context, ['c-1a2b3c4d5e'], new Map([['file', 'report.md'], ['member', 'explicit']]));
  expect(reportAgentCard).toHaveBeenCalledWith(context, 'c-1a2b3c4d5e', 'explicit',
    { file: 'report.md', state: undefined, rev: undefined });
  expect(JSON.parse(output.mock.calls[0][0])).toMatchObject({ via: 'files' });
});

it.each([create, update])('uses DECKMATE_MEMBER as the default while preserving explicit member', async run => {
  vi.stubEnv('DECKMATE_MEMBER', 'ambient');
  vi.mocked(callAgentTool).mockResolvedValue({} as never);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  await run(context, ['card-or-title'], new Map());
  expect(callAgentTool).toHaveBeenLastCalledWith(context, expect.any(String), expect.objectContaining({ member: undefined }),
    { defaultMember: 'ambient', source: 'cli' });
  await run(context, ['card-or-title'], new Map([['member', 'explicit']]));
  expect(callAgentTool).toHaveBeenLastCalledWith(context, expect.any(String), expect.objectContaining({ member: 'explicit' }),
    { defaultMember: 'ambient', source: 'cli' });
});
