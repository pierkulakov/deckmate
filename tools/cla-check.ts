// The CLA check of pull requests, run by .github/workflows/cla.yml from the default branch with a write token.
// A pull request is only read through the API here: its files are never checked out, imported or run.
import { readFile } from 'node:fs/promises';
import { runAsScript } from '../server/cli-entry.ts';

export const signingPhrase = 'I have read the CLA Document and I hereby sign the CLA';

const signatureBranch = 'cla-signatures';
const signaturePath = 'contents/signatures/version1/cla.json';
const commentMarker = '<!-- deckmate:cla -->';
const pageSize = 100;
// GitHub lists no more commits of one pull request.
const listedCommits = 250;
const descriptionLimit = 140;
const signedStatus = 'All required signatures are in place';
const othersNote = 'Everyone signs from their own account. A bot or a coding agent cannot sign: ask the maintainer about its commits. '
  + 'If a commit names the wrong author, correct it and push again.';

interface Account { id: number; login: string; type: string }
interface Commit { sha: string; author: Account | null }
interface Comment { id: number; user: Account | null; body: string; created_at: string; updated_at: string }
interface PullRequest {
  number: number;
  user: Account;
  commits: number;
  head: { sha: string };
  base: { repo: { id: number; html_url: string } };
}
interface GitHubEvent {
  issue?: { number: number; pull_request?: object };
  workflow_run?: { head_branch: string; head_repository: { owner: { login: string } } | null };
}

/** One entry of the signature file. The names and their order are the file's format. */
interface Signature { name: string; id: number; comment_id: number; created_at: string; repoId: number; pullRequestNo: number }
interface SignatureFile { sha?: string; document: { signedContributors: Signature[] } }

/** What stops a pull request: a line for the commit status and paragraphs for the comment. */
interface Obstacle { status: string; comment: string[] }

export class GitHubError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A request to the repository's REST API; `path` follows `/repos/<owner>/<name>/`. */
export type GitHub = <T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, json?: object) => Promise<T>;

export function githubClient(repository: string, token: string, request: typeof fetch = fetch): GitHub {
  return async <T>(method: string, path: string, json?: object) => {
    const response = await request(`https://api.github.com/repos/${repository}/${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: json && JSON.stringify(json),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new GitHubError(response.status, `GitHub ${method} ${path}: HTTP ${response.status}: ${await response.text()}`);
    return await response.json() as T;
  };
}

async function listAll<T>(github: GitHub, path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const batch = await github<T[]>('GET', `${path}?per_page=${pageSize}&page=${page}`);
    items.push(...batch);
    if (batch.length < pageSize) return items;
  }
}

/** The event only says which pull requests to look at; everything a verdict rests on is read from GitHub. */
async function pullRequestsOf(eventName: string, event: GitHubEvent, github: GitHub): Promise<number[]> {
  if (eventName === 'issue_comment') return event.issue?.pull_request ? [event.issue.number] : [];
  if (eventName !== 'workflow_run' || !event.workflow_run) throw new Error(`Unsupported event: ${eventName}`);
  const { head_branch: branch, head_repository: source } = event.workflow_run;
  // A deleted fork; its pull request can no longer be updated.
  if (!source) return [];
  // The event's own list of pull requests is empty for a fork, so they are found by owner and branch.
  const head = encodeURIComponent(`${source.owner.login}:${branch}`);
  const pulls = await github<{ number: number }[]>('GET', `pulls?state=open&per_page=${pageSize}&head=${head}`);
  return pulls.map(pull => pull.number);
}

/** The commits include the head that gets the status, unless there are more of them than GitHub lists. */
async function readPullRequest(github: GitHub, number: number): Promise<{ pull: PullRequest; commits: Commit[] }> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const pull = await github<PullRequest>('GET', `pulls/${number}`);
    const commits = await listAll<Commit>(github, `pulls/${number}/commits`);
    // A push between the two requests would lend the verdict on the new commits to the old head.
    if (pull.commits > listedCommits || commits.some(commit => commit.sha === pull.head.sha)) return { pull, commits };
  }
  throw new Error(`Pull request #${number} kept changing while it was read`);
}

/** Who has to sign, login by account id: a login can be renamed and then taken by somebody else. */
function requiredSigners(pull: PullRequest, commits: Commit[], allowlist: string): Map<number, string> {
  // Anyone can put another person's email into a commit, so the account that opened the pull request always counts.
  const signers = new Map([[pull.user.id, pull.user.login]]);
  for (const { author } of commits) if (author?.id) signers.set(author.id, author.login);
  for (const id of allowlist.split(',')) signers.delete(Number(id));
  return signers;
}

async function readSignatures(github: GitHub): Promise<SignatureFile> {
  let file: { sha: string; content: string };
  try {
    file = await github('GET', `${signaturePath}?ref=${signatureBranch}`);
  } catch (error) {
    // The first signature creates the file.
    if (error instanceof GitHubError && error.status === 404) return { document: { signedContributors: [] } };
    throw error;
  }
  try {
    const document = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')) as SignatureFile['document'];
    if (document.signedContributors.every(signature => Number.isInteger(signature.id))) return { sha: file.sha, document };
  } catch { /* Every kind of damage gets the message below. */ }
  throw new Error(`signatures/version1/cla.json on ${signatureBranch} is damaged. Repair it by hand: a new signature would replace the ones in it.`);
}

/** Letter case, spacing and a closing full stop may differ; any other text beside the sentence makes it no signature. */
function isSignature(text: string): boolean {
  const plain = text.trim().replace(/\s+/gu, ' ').replace(/\.$/u, '');
  return plain.toLowerCase() === signingPhrase.toLowerCase();
}

/** Signatures of the people still waited for, one each, from the comments of the pull request. */
function newSignatures(pull: PullRequest, comments: Comment[], waiting: Map<number, string>): Signature[] {
  const signatures = new Map<number, Signature>();
  for (const { id, user, body, created_at, updated_at } of comments) {
    if (!user || !waiting.has(user.id) || signatures.has(user.id) || !isSignature(body)) continue;
    // A bot agrees to nothing, and GitHub shows every deleted account as the same `ghost`.
    if (user.type !== 'User' || user.login === 'ghost') continue;
    // Maintainers can edit any comment; only an untouched one is certainly its writer's own words.
    if (created_at !== updated_at) continue;
    signatures.set(user.id, { name: user.login, id: user.id, comment_id: id, created_at, repoId: pull.base.repo.id, pullRequestNo: pull.number });
  }
  return [...signatures.values()];
}

/** `sha` makes GitHub refuse the write if the file changed since it was read. The comments stay, so the next check repeats it. */
async function recordSignatures(github: GitHub, { sha, document }: SignatureFile, signatures: Signature[], number: number): Promise<void> {
  const signedContributors = [...document.signedContributors, ...signatures];
  await github('PUT', signaturePath, {
    branch: signatureBranch,
    sha,
    message: `Record CLA signatures from #${number}: ${signatures.map(signature => signature.name).join(', ')}`,
    content: Buffer.from(`${JSON.stringify({ ...document, signedContributors }, null, 2)}\n`).toString('base64'),
  });
}

function obstaclesOf(pull: PullRequest, commits: Commit[], waiting: string[]): Obstacle[] {
  const obstacles: Obstacle[] = [];
  const code = (names: string[]) => names.map(name => `\`${name}\``).join(', ');
  if (waiting.length) {
    const onlyOpener = pull.user.type === 'User' && waiting.every(login => login === pull.user.login);
    obstacles.push({
      status: `Waiting for a signature: ${waiting.join(', ')}`,
      // Names without @: a commit can carry a stranger's email, and the bot must not call strangers here.
      comment: [
        `Waiting for ${code(waiting)}. To sign, post a new comment with only this sentence (an edited comment does not count):`,
        `\`\`\`text\n${signingPhrase}\n\`\`\``,
        ...(onlyOpener ? [] : [othersNote]),
      ],
    });
  }
  const unlinked = commits.filter(commit => !commit.author?.id).map(commit => commit.sha.slice(0, 7));
  if (unlinked.length) {
    obstacles.push({
      status: `Commits without a GitHub account: ${unlinked.join(', ')}`,
      comment: [`These commits carry an email address that belongs to no GitHub account: ${code(unlinked)}. Add the address to your account, or change it in the commits and push again.`],
    });
  }
  if (pull.commits > listedCommits) {
    obstacles.push({
      status: 'Too many commits to check every one',
      comment: [`GitHub lists only ${listedCommits} commits of a pull request, so the rest cannot be checked. Squash some of them and push again.`],
    });
  }
  return obstacles;
}

function commentText(obstacles: Obstacle[], repositoryUrl: string): string {
  const agreement = `[Contributor License Agreement](${repositoryUrl}/blob/main/CLA.md)`;
  const paragraphs = obstacles.length ? [
    `Thank you for the contribution. Before it is merged, the person who opened it and everyone who wrote a commit here sign the ${agreement} once.`,
    ...obstacles.flatMap(obstacle => obstacle.comment),
    'A comment `recheck` repeats the check.',
  ] : [`All required signatures of the ${agreement} are in place. Thank you.`];
  return [commentMarker, ...paragraphs].join('\n\n');
}

async function postStatus(github: GitHub, pull: PullRequest, obstacles: Obstacle[]): Promise<void> {
  const description = obstacles[0]?.status ?? signedStatus;
  await github('POST', `statuses/${pull.head.sha}`, {
    context: 'CLA',
    state: obstacles.length ? 'failure' : 'success',
    description: description.length > descriptionLimit ? `${description.slice(0, descriptionLimit - 1)}…` : description,
    target_url: `${pull.base.repo.html_url}/blob/main/CONTRIBUTING.md#contributor-license-agreement`,
  });
}

/** One comment per pull request, kept current. A pull request that never lacked a signature gets none. */
async function postComment(github: GitHub, pull: PullRequest, comments: Comment[], obstacles: Obstacle[]): Promise<void> {
  const previous = comments.find(comment => comment.user?.login === 'github-actions[bot]' && comment.body.startsWith(commentMarker));
  const body = commentText(obstacles, pull.base.repo.html_url);
  if (previous) {
    if (previous.body !== body) await github('PATCH', `issues/comments/${previous.id}`, { body });
  } else if (obstacles.length) {
    await github('POST', `issues/${pull.number}/comments`, { body });
  }
}

async function checkPullRequest(github: GitHub, number: number, allowlist: string): Promise<void> {
  const { pull, commits } = await readPullRequest(github, number);
  const comments = await listAll<Comment>(github, `issues/${number}/comments`);
  const file = await readSignatures(github);
  const waiting = requiredSigners(pull, commits, allowlist);
  for (const signature of file.document.signedContributors) waiting.delete(signature.id);
  const signatures = newSignatures(pull, comments, waiting);
  if (signatures.length) await recordSignatures(github, file, signatures, number);
  for (const signature of signatures) waiting.delete(signature.id);
  const obstacles = obstaclesOf(pull, commits, [...waiting.values()]);
  await postStatus(github, pull, obstacles);
  await postComment(github, pull, comments, obstacles);
  console.log(`#${number}: ${obstacles[0]?.status ?? signedStatus}`);
}

/** `allowlist` holds the ids of the accounts that need no signature, separated by commas. */
export async function handleEvent(eventName: string, event: GitHubEvent, github: GitHub, allowlist: string): Promise<void> {
  for (const number of await pullRequestsOf(eventName, event, github)) await checkPullRequest(github, number, allowlist);
}

function variable(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

runAsScript(import.meta.url, async () => {
  const event = JSON.parse(await readFile(variable('GITHUB_EVENT_PATH'), 'utf8')) as GitHubEvent;
  const github = githubClient(variable('GITHUB_REPOSITORY'), variable('GITHUB_TOKEN'));
  await handleEvent(variable('GITHUB_EVENT_NAME'), event, github, variable('CLA_ALLOWLIST'));
});
