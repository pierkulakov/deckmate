import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { GitHubError, githubClient, handleEvent, signingPhrase } from '../tools/cla-check.ts';

interface Account { id: number; login: string; type: string }
interface Commit { sha: string; author: Account | object | null; commit?: object }
interface Comment { id: number; pull: number; user: Account; body: string; created_at: string; updated_at: string }
interface Write { request: string; json: Record<string, unknown> }

const root = fileURLToPath(new URL('..', import.meta.url));
const signaturePath = 'contents/signatures/version1/cla.json';
const written = '2026-12-25T12:00:00Z';
const account = (id: number, login: string, type = 'User'): Account => ({ id, login, type });
const alice = account(11, 'alice');
const bob = account(22, 'bob');
const maintainer = account(33, 'maintainer');
const dependabot = account(44, 'dependabot[bot]', 'Bot');
const ghost = account(10137, 'ghost');
const actions = account(41898282, 'github-actions[bot]', 'Bot');
const sha = (index: number) => index.toString(16).padStart(7, '0').padEnd(40, 'f');
const commitsOf = (...authors: Commit['author'][]): Commit[] => authors.map((author, index) => ({ sha: sha(index + 1), author }));
const signature = (user: Account, commentId: number) =>
  ({ name: user.login, id: user.id, comment_id: commentId, created_at: written, repoId: 500, pullRequestNo: 7 });
const signatureFile = (...signatures: object[]) => `${JSON.stringify({ signedContributors: signatures }, null, 2)}\n`;

/** GitHub in memory with pull requests from `alice:feature`. It knows only the requests the check needs and keeps every write. */
class FakeGitHub {
  pulls = [7];
  opener = alice;
  state = 'open';
  commits = commitsOf(alice);
  commitCount: number | null = null;
  /** Heads reported before the current one, as if a push landed between two requests. */
  outdatedHeads: string[] = [];
  comments: Comment[] = [];
  signatures: string | null = null;
  failures: Record<string, number> = {};
  requests: string[] = [];
  writes: Write[] = [];

  readonly client = githubClient('owner/deckmate', 'secret-token', async (input, init) => {
    const url = new URL(String(input));
    const request = `${init?.method} ${url.pathname.replace('/repos/owner/deckmate/', '')}`;
    this.requests.push(request + url.search);
    const json = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    if (init?.method !== 'GET') this.writes.push({ request, json });
    const authorized = new Headers(init?.headers).get('Authorization') === 'Bearer secret-token';
    const answer = this.failures[request] ?? (authorized ? this.answer(request, url.searchParams, json) : 401);
    return typeof answer === 'number' ? new Response('{"message":"Refused"}', { status: answer }) : Response.json(answer);
  });

  private answer(request: string, query: URLSearchParams, json: Record<string, unknown>): unknown {
    const page = <T>(items: T[]) => items.slice((Number(query.get('page')) - 1) * 100, Number(query.get('page')) * 100);
    const blob = this.signatures === null ? undefined : `blob-${this.signatures.length}`;
    const number = Number(/\/(\d+)/u.exec(request)?.[1]);
    if (request === 'GET pulls') return query.get('head') === 'alice:feature' ? this.pulls.map(pull => ({ number: pull })) : [];
    if (request === `GET pulls/${number}`) {
      return { number, state: this.state, user: this.opener, commits: this.commitCount ?? this.commits.length,
        head: { sha: this.outdatedHeads.shift() ?? this.commits.at(-1)?.sha },
        base: { repo: { id: 500, html_url: 'https://github.com/owner/deckmate' } } };
    }
    if (request === `GET pulls/${number}/commits`) return page(this.commits);
    if (request === `GET issues/${number}/comments`) return page(this.comments.filter(comment => comment.pull === number));
    if (request === `GET ${signaturePath}`) {
      return this.signatures === null || query.get('ref') !== 'cla-signatures' ? 404 : { sha: blob, content: Buffer.from(this.signatures).toString('base64').replace(/.{60}/gu, '$&\n') };
    }
    if (request === `PUT ${signaturePath}`) {
      if (json.sha !== blob) return 409;
      this.signatures = Buffer.from(String(json.content), 'base64').toString('utf8');
      return {};
    }
    if (request.startsWith('POST statuses/')) return {};
    if (request === `POST issues/${number}/comments`) return this.post(actions, String(json.body), written, number);
    const edited = this.comments.find(comment => request === `PATCH issues/comments/${comment.id}`);
    if (edited) return Object.assign(edited, json);
    throw new Error(`Unexpected request: ${request}`);
  }

  post(user: Account, body: string, updated = written, pull = 7): Comment {
    const comment = { id: this.comments.length + 1, pull, user, body, created_at: written, updated_at: updated };
    this.comments.push(comment);
    return comment;
  }

  /** CI was requested or completed for the branch. */
  async ci(owner = 'alice'): Promise<void> {
    await this.send('workflow_run', { workflow_run: { head_branch: 'feature', head_repository: { owner: { login: owner } } } });
  }

  /** Somebody comments, and GitHub starts the check for it. */
  async comment(user: Account, body: string): Promise<void> {
    this.post(user, body);
    await this.send('issue_comment', { issue: { number: 7, pull_request: {} } });
  }

  async send(eventName: string, event: object): Promise<void> {
    await handleEvent(eventName, event, this.client, `${maintainer.id},${dependabot.id}`);
  }

  get status(): Record<string, unknown> | undefined {
    return this.writes.findLast(write => write.request.startsWith('POST statuses/'))?.json;
  }

  get botComments(): string[] {
    return this.comments.filter(comment => comment.user === actions && comment.body.startsWith('<!-- deckmate:cla -->')).map(comment => comment.body);
  }
}

describe('CLA check', () => {
  it('asks an unsigned contributor once, however often it runs', async () => {
    const github = new FakeGitHub();
    await github.ci();
    await github.ci();
    expect(github.writes.map(write => write.request)).toEqual([`POST statuses/${sha(1)}`, 'POST issues/7/comments', `POST statuses/${sha(1)}`]);
    expect(github.status).toEqual({ context: 'CLA', state: 'failure', description: 'Waiting for a signature: alice',
      target_url: 'https://github.com/owner/deckmate/blob/main/CONTRIBUTING.md#contributor-license-agreement' });
    expect(github.botComments).toEqual([`<!-- deckmate:cla -->

Thank you for the contribution. Before it is merged, the person who opened it and everyone who wrote a commit here sign the [Contributor License Agreement](https://github.com/owner/deckmate/blob/main/CLA.md) once.

Waiting for \`alice\`. To sign, post a new comment with only this sentence (an edited comment does not count):

\`\`\`text
I have read the CLA Document and I hereby sign the CLA
\`\`\`

A comment \`recheck\` repeats the check.`]);
  });

  it('records the sentence it asked for and replaces the request', async () => {
    const github = new FakeGitHub();
    await github.ci();
    github.writes = [];
    await github.comment(alice, /```text\n(.+)\n```/u.exec(github.botComments[0])![1]);
    expect(github.writes.map(write => write.request)).toEqual([`PUT ${signaturePath}`, `POST statuses/${sha(1)}`, 'PATCH issues/comments/1']);
    expect(github.writes[0].json).toMatchObject({ branch: 'cla-signatures', message: 'Record CLA signatures from #7: alice' });
    expect(github.signatures).toBe(signatureFile(signature(alice, 2)));
    expect(github.status).toMatchObject({ state: 'success', description: 'All required signatures are in place' });
    expect(github.botComments).toEqual(['<!-- deckmate:cla -->\n\nAll required signatures of the '
      + '[Contributor License Agreement](https://github.com/owner/deckmate/blob/main/CLA.md) are in place. Thank you.']);
  });

  it('adds to the stored signatures and changes nothing else in the file', async () => {
    const github = new FakeGitHub();
    const earlier = { ...signature(bob, 1), pullRequestNo: 3, note: 'kept' };
    github.signatures = JSON.stringify({ signedContributors: [earlier], comment: 'kept' });
    await github.comment(alice, signingPhrase);
    expect(JSON.parse(github.signatures)).toEqual({ signedContributors: [earlier, signature(alice, 1)], comment: 'kept' });
  });

  it('finds a signature that an earlier failed run left unrecorded', async () => {
    const github = new FakeGitHub();
    github.failures[`PUT ${signaturePath}`] = 502;
    await expect(github.comment(alice, signingPhrase)).rejects.toThrow('HTTP 502');
    expect(github.status).toBeUndefined();
    github.failures = {};
    await github.ci();
    expect(github.signatures).toBe(signatureFile(signature(alice, 1)));
    expect(github.status).toMatchObject({ state: 'success' });
  });

  it('records a signature that comes after the merge', async () => {
    const github = new FakeGitHub();
    await github.ci();
    github.state = 'closed';
    await github.comment(alice, signingPhrase);
    expect(github.signatures).toBe(signatureFile(signature(alice, 2)));
    expect(github.botComments[0]).toContain('are in place');
  });

  it('takes the signatures of several people in one check, each once', async () => {
    const github = new FakeGitHub();
    github.commits = commitsOf(alice, bob);
    github.post(bob, signingPhrase);
    github.post(bob, signingPhrase);
    await github.comment(alice, signingPhrase);
    expect(github.signatures).toBe(signatureFile(signature(bob, 1), signature(alice, 3)));
    expect(github.writes[0].json.message).toBe('Record CLA signatures from #7: bob, alice');
  });

  it.each([
    'i have read the cla document and i hereby sign the cla',
    `  ${signingPhrase}.\r\n`,
    signingPhrase.replaceAll(' ', '\u00a0 '),
  ])('accepts %j', async text => {
    const github = new FakeGitHub();
    await github.comment(alice, text);
    expect(github.status).toMatchObject({ state: 'success' });
  });

  it.each([`> ${signingPhrase}`, `> ${signingPhrase}\n\nWhat does this mean?`, `${signingPhrase}, but not for this`, `**${signingPhrase}**`, 'recheck'])(
    'does not take %j for a signature', async text => {
      const github = new FakeGitHub();
      await github.comment(alice, text);
      expect(github.signatures).toBeNull();
      expect(github.status).toMatchObject({ state: 'failure' });
    });

  it('records only a person it waits for, from an unedited comment', async () => {
    const github = new FakeGitHub();
    github.post(alice, signingPhrase, '2026-12-25T12:05:00Z');
    await github.comment(bob, signingPhrase);
    await github.comment(actions, signingPhrase);
    expect(github.signatures).toBeNull();
    expect(github.status).toMatchObject({ state: 'failure', description: 'Waiting for a signature: alice' });
  });

  it('accepts no signature from a bot or from the account GitHub shows for every deleted one', async () => {
    for (const opener of [account(55, 'agent[bot]', 'Bot'), ghost]) {
      const github = new FakeGitHub();
      github.opener = opener;
      github.commits = commitsOf(opener);
      await github.comment(opener, signingPhrase);
      expect(github.signatures).toBeNull();
      expect(github.status).toMatchObject({ state: 'failure', description: `Waiting for a signature: ${opener.login}` });
    }
  });

  it('says what to do about commits whose account cannot sign', async () => {
    const note = 'A bot or a coding agent cannot sign: ask the maintainer about its commits.';
    const github = new FakeGitHub();
    github.commits = commitsOf(alice, account(66, 'agent'));
    await github.comment(alice, signingPhrase);
    expect(github.status).toMatchObject({ state: 'failure', description: 'Waiting for a signature: agent' });
    expect(github.botComments[0]).toContain(note);
    const opened = new FakeGitHub();
    opened.opener = account(55, 'agent[bot]', 'Bot');
    opened.commits = commitsOf(opened.opener);
    await opened.ci();
    expect(opened.botComments[0]).toContain(note);
  });

  it('knows a signer by the account id, not by the login', async () => {
    const github = new FakeGitHub();
    github.signatures = signatureFile({ ...signature(alice, 1), name: 'alice-before-a-rename' });
    await github.ci();
    expect(github.status).toMatchObject({ state: 'success' });
    github.signatures = signatureFile({ ...signature(alice, 1), id: 99 });
    await github.ci();
    expect(github.status).toMatchObject({ state: 'failure' });
  });

  it('waits for the account that opened the pull request and for every commit', async () => {
    const github = new FakeGitHub();
    github.commits = commitsOf(maintainer, bob);
    await github.ci();
    expect(github.status).toMatchObject({ description: 'Waiting for a signature: alice, bob' });
    await github.comment(bob, signingPhrase);
    expect(github.status).toMatchObject({ state: 'failure', description: 'Waiting for a signature: alice' });
    await github.comment(alice, signingPhrase);
    expect(github.status).toMatchObject({ state: 'success' });
  });

  it('passes the accounts on the allowlist without a comment, by id', async () => {
    for (const opener of [maintainer, dependabot]) {
      const github = new FakeGitHub();
      github.opener = opener;
      github.commits = commitsOf(opener);
      await github.ci();
      expect(github.status).toMatchObject({ state: 'success' });
      expect(github.comments).toEqual([]);
    }
    const github = new FakeGitHub();
    github.opener = account(99, maintainer.login);
    await github.ci();
    expect(github.status).toMatchObject({ state: 'failure' });
  });

  it('fails a commit without an account and shows neither its name nor its address', async () => {
    const github = new FakeGitHub();
    github.opener = maintainer;
    const stranger = { author: { name: 'Private Name', email: 'private@example.com' } };
    github.commits = [...commitsOf(null, {}).map(commit => ({ ...commit, commit: stranger })), { sha: sha(3), author: maintainer }];
    await github.ci();
    expect(github.status).toMatchObject({ state: 'failure', description: 'Commits without a GitHub account: 0000001, 0000002' });
    expect(github.botComments[0]).toContain('belongs to no GitHub account: `0000001`, `0000002`.');
    expect(JSON.stringify(github.writes)).not.toMatch(/private/iu);
  });

  it('fails more commits than GitHub lists', async () => {
    const github = new FakeGitHub();
    github.opener = maintainer;
    github.commits = commitsOf(...Array.from({ length: 250 }, () => maintainer));
    github.outdatedHeads = [sha(300)];
    github.commitCount = 300;
    await github.ci();
    expect(github.requests.filter(request => request.includes('/commits?'))).toHaveLength(3);
    expect(github.status).toMatchObject({ state: 'failure', description: 'Too many commits to check every one' });
    expect(github.writes[0].request).toBe(`POST statuses/${sha(300)}`);
  });

  it('gives its verdict only to a head whose commits it has read', async () => {
    const github = new FakeGitHub();
    github.outdatedHeads = [sha(9)];
    await github.ci();
    expect(github.writes[0].request).toBe(`POST statuses/${sha(1)}`);
    github.outdatedHeads = [sha(9), sha(9), sha(9)];
    github.writes = [];
    await expect(github.ci()).rejects.toThrow('kept changing');
    expect(github.writes).toEqual([]);
  });

  it('finds its own comment behind a long discussion and rewrites nobody else\'s', async () => {
    const github = new FakeGitHub();
    const imitation = github.post(bob, '<!-- deckmate:cla --> written by hand');
    const otherWorkflow = github.post(actions, 'A comment of another workflow');
    for (let index = 0; index < 120; index += 1) github.post(bob, 'An ordinary comment');
    await github.ci();
    await github.ci();
    expect(github.botComments).toHaveLength(1);
    expect(imitation.body).toBe('<!-- deckmate:cla --> written by hand');
    expect(otherWorkflow.body).toBe('A comment of another workflow');
  });

  it('finds every pull request of a fork by its owner and branch', async () => {
    const github = new FakeGitHub();
    github.pulls = [7, 8];
    await github.ci('somebody');
    expect(github.requests).toEqual(['GET pulls?state=open&per_page=100&head=somebody%3Afeature']);
    await github.ci();
    expect(github.writes.map(write => write.request).filter(request => request.startsWith('POST issues'))).toEqual(['POST issues/7/comments', 'POST issues/8/comments']);
  });

  it('makes no request for a deleted fork or for an issue, and refuses an event it does not know', async () => {
    const github = new FakeGitHub();
    await github.send('workflow_run', { workflow_run: { head_branch: 'feature', head_repository: null } });
    await github.send('issue_comment', { issue: { number: 7 } });
    await expect(github.send('pull_request', {})).rejects.toThrow('Unsupported event: pull_request');
    expect(github.requests).toEqual([]);
  });

  it.each(['', 'not JSON', 'null', '[]', '{}', '{"signedContributors":{}}', signatureFile({ name: 'alice' })])(
    'stops at a damaged signature file: %j', async text => {
      const github = new FakeGitHub();
      github.signatures = text;
      await expect(github.comment(alice, signingPhrase)).rejects.toThrow('is damaged');
      expect(github.writes).toEqual([]);
      expect(github.signatures).toBe(text);
    });

  it('does not take a failed read of the signature file for an empty one', async () => {
    const github = new FakeGitHub();
    github.failures[`GET ${signaturePath}`] = 500;
    await expect(github.comment(alice, signingPhrase)).rejects.toThrow('HTTP 500');
    expect(github.writes).toEqual([]);
  });

  it('does not overwrite a signature file that changed meanwhile', async () => {
    const github = new FakeGitHub();
    github.failures[`GET ${signaturePath}`] = 404;
    github.signatures = signatureFile(signature(bob, 1));
    await expect(github.comment(alice, signingPhrase)).rejects.toThrow('HTTP 409');
    expect(github.signatures).toBe(signatureFile(signature(bob, 1)));
    expect(github.status).toBeUndefined();
  });

  it('keeps the status within the length GitHub accepts and names everyone in the comment', async () => {
    const github = new FakeGitHub();
    const people = Array.from({ length: 30 }, (_, index) => account(100 + index, `contributor-${index}`));
    github.commits = commitsOf(...people);
    await github.ci();
    expect(github.status?.description).toMatch(/^Waiting for a signature: alice, contributor-0, .+…$/u);
    expect(github.status?.description).toHaveLength(140);
    for (const { login } of people) expect(github.botComments[0]).toContain(`\`${login}\``);
  });

  it('reports the failed request without the token', async () => {
    const github = new FakeGitHub();
    github.failures['GET pulls/7'] = 403;
    const failure = await github.ci().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(GitHubError);
    expect(failure).toMatchObject({ status: 403, message: 'GitHub GET pulls/7: HTTP 403: {"message":"Refused"}' });
  });

  it('starts the way the workflow starts it, without a build', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'cla-check-'));
    const eventPath = path.join(folder, 'event.json');
    const run = (token: string) => spawnSync(process.execPath, ['tools/cla-check.ts'], { cwd: root, encoding: 'utf8', env: { ...process.env,
      GITHUB_EVENT_NAME: 'issue_comment', GITHUB_EVENT_PATH: eventPath, GITHUB_REPOSITORY: 'owner/deckmate', GITHUB_TOKEN: token, CLA_ALLOWLIST: 'maintainer' } });
    try {
      // A comment on an issue: the script reads its settings and the event and has nothing to ask GitHub.
      writeFileSync(eventPath, JSON.stringify({ issue: { number: 1 } }));
      expect(run('secret-token').status).toBe(0);
      expect(run('')).toMatchObject({ status: 1, stderr: expect.stringContaining('GITHUB_TOKEN is not set') });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe('CLA workflow', () => {
  interface Step { uses?: string; with?: Record<string, unknown>; run?: string }
  const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
  const workflow = parse(read('.github/workflows/cla.yml')) as {
    on: Record<string, { workflows?: string[] }>;
    permissions: Record<string, string>;
    jobs: { cla: { if: string; concurrency: Record<string, unknown>; steps: Step[] } };
  };
  const { cla } = workflow.jobs;

  it('follows CI by its name: after a rename pull requests would go unchecked without an error', () => {
    const ci = parse(read('.github/workflows/ci.yml')) as { name: string; on: Record<string, unknown> };
    expect(workflow.on.workflow_run.workflows).toEqual([ci.name]);
    expect(ci.on).toHaveProperty('pull_request');
  });

  it('holds write permissions, so it starts only on the default branch and runs only its files', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['issue_comment', 'workflow_run']);
    expect(workflow.permissions).toEqual({ contents: 'write', 'pull-requests': 'write', statuses: 'write' });
    expect(cla.steps.map(step => step.run ?? step.uses?.split('@')[0])).toEqual(['actions/checkout', 'actions/setup-node', 'node tools/cla-check.ts']);
    expect(cla.steps[0].with).toEqual({ 'persist-credentials': false });
  });

  it('runs one check at a time and keeps the others waiting', () => {
    expect(cla.concurrency).toEqual({ group: 'cla', queue: 'max' });
  });

  it('asks for one sentence in every document and lets it past the comment filter', () => {
    for (const file of ['CLA.md', 'CONTRIBUTING.md']) expect(read(file).split(/\r?\n/u)).toContain(`> ${signingPhrase}`);
    const filters = [...cla.if.matchAll(/comment\.body, '([^']+)'/gu)].map(match => match[1]);
    expect(filters).toEqual(['hereby', 'recheck']);
    expect(signingPhrase.split(' ')).toContain(filters[0]);
  });
});
