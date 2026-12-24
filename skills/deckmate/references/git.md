# Team through git

Keep the board in the repository with the code when the team wants one reviewable history. Deckmate writes files but never commits or merges them. Finish or explicitly abandon pending Journey operations before a commit or pull, resolve conflicts as structured data, then check the board before resuming work.

## Project files

Commit shared project data. Where an existing legacy `tasks/freetion-*` counterpart is supported, it follows the same merge policy.

| Project file | Commit? | How to merge |
|---|---|---|
| `cards/<uuid>.md` | Yes | Merge YAML and Markdown deliberately when both sides changed the same card; preserve its ID and card grammar, then run `map`. Different cards have different files. |
| Imported source Markdown in `features/**`, `docs/**`, and other top-level `tasks/*.md` | Yes | Merge the text without renumbering or duplicating card slices; preserve IDs, states and decisions, then run `map`. Managed registries have their own rows below. |
| `tasks/deckmate.md` | Yes | Merge YAML by hand: keep one value for each changed setting and combine distinct Spaces, Decks, Tracks, members and order entries. Do not concatenate documents; run `map`. |
| `tasks/deckmate-card-options.md` | Yes | Merge YAML by hand under the single `cards:` map, keeping both sides' distinct card IDs and combining fields within a shared ID. Run `map` afterwards. |
| `tasks/deckmate-tags.md` | Yes | Merge the `tags:` map by hand and keep one appearance per exact tag name; run `map`. |
| `tasks/deckmate-runs.md`, `tasks/deckmate-milestones.md` | Yes | Merge YAML records by ID without duplicate IDs or dates that contradict the agreed plan. `map` does not read these files: open the board and check Timeline and the warnings. |
| `tasks/deckmate-planning-history.md` | Yes | Use `merge=union`: observations are append-only lines, and a repeated plan+date is read as one observation. Do not edit the observations into another format. |
| `tasks/deckmate-notifications.md` | Optional | Ignore it when seen/dismiss marks and Watching lists may stay local. An absent file reads as empty state and is recreated on the next notification write. Commit and merge its YAML by hand if Watching must be shared. |
| `tasks/deckmate-activity/<timestamp>-<uuid>.md` | Yes | Keep the immutable event files. Unique names normally avoid conflicts; for a collision, retain one complete valid event rather than combining fragments. |
| `tasks/journeys/<uuid>/index.md`, `steps/*.md` | Yes | Merge YAML and instructions together, preserving step IDs, references and dependencies; run `map` and inspect the Journey. |
| `tasks/journey-templates/<uuid>/index.md`, `steps/*.md` | Yes | Merge as a Journey template, preserving its step list and IDs; run `map`. Existing Journey instances do not change. |
| `tasks/journeys/<uuid>/.deckmate-operation.json` | Not in a finished state | Do not ignore this recovery journal. Resume the Journey through a writing action or choose **Stop saving** in the UI (HTTP `abandon-journey-operation` with its current `journalHash`); confirm the journal is gone before committing. Never hand-merge its before/after payload. |
| `boards/<uuid>.excalidraw` | Yes | Treat the scene as structured JSON, not text for union merging. Choose a coherent scene and reapply the other side's edits in Vision, then save and review it. |
| `tasks/deckmate-assets/cards/<key>/attachments.md` and adjacent uploads | Yes | Merge the registry YAML by hand. Uploaded UUID filenames do not need textual merging; keep the referenced binary files and check the attachments panel. |
| `tasks/deckmate-assets/covers/*` | Yes | Keep the intended binary image and the manifest, Run, Milestone or Vision reference to it; binary contents are not line-merged. Replacing a cover does not remove the old file. |
| `tasks/deckmate-project.md`, `tasks/deckmate-agents.md`, `tasks/deckmate-genres/**`, `tasks/deckmate-lenses/**` | Yes | Merge profile/config YAML and guide Markdown by hand. Keep secrets out of agent configuration; validate changed launchers with `deckmate agents run … --dry`. |
| `tasks/iterations.md`, `tasks/iteration-board.md`, and the generated Tasks table declared by `Tools/board.py` | Yes, for legacy projects | Merge `iterations.md` and the source mechanics first. Rebuild generated board/table files from those sources instead of combining generated conflicts, then run `map`. |
| `research_notes/<area>-<date>/**` | Optional | Ignore generated assignments and role results by default. Commit a note as ordinary Markdown when the team decides its evidence or summary is shared project knowledge. |
| `AGENTS.md`, `.claude/skills/deckmate/**`, `.agents/skills/deckmate/**` | Yes, or reinstall the managed copies | Preserve text outside the marked AGENTS.md block. For skill-copy conflicts, reinstall the agreed package version rather than merging two generated trees; commit the resulting copies if the team versions them. |
| `.mcp.json`, `.cursor/mcp.json` when written by skill installation | Yes | Merge JSON objects, retaining other servers and the portable `deckmate mcp` entry. Never add a machine-specific launch path or secret. |
| `README.md` created by `deckmate init` | Yes | Merge as ordinary Markdown; initialization never overwrites an existing file. |

SQLite indexes, server registration and coordination files live outside the data project; do not copy them into the repository. Temporary publication files are removed by the write path and are not board data.

After a pull that changes the board:

1. Resolve every conflict using the table; in particular, hand-merge `tasks/deckmate.md` and `tasks/deckmate-card-options.md` as YAML rather than choosing whole sides.
2. Run `npx deckmate project map --read-only --data .` and require no warnings. `map` does not read the Run, Milestone and planning-history files, so also look for leftover conflict markers with `git grep -nE '^(<{7}|>{7}) ' -- tasks cards`. Read errors and unresolved conflict markers must be fixed before continuing.
3. Reopen the affected card, Journey or Timeline and verify the merged behavior before new writes.

## Git settings

Use union merging only for the append-only planning history; its reader accepts repeated plan+date observations. Do not apply it to YAML registries, cards, Journeys or Excalidraw scenes.

```gitattributes
tasks/deckmate-planning-history.md merge=union
```

A starting `.gitignore` for local state and generated research:

```gitignore
.env.local
research_notes/
tasks/deckmate-notifications.md
```

Remove the notifications line when the team shares Watching lists. If managed skill copies are deliberately not versioned, ignore `.claude/skills/deckmate/` and `.agents/skills/deckmate/` instead and reinstall them on each checkout. Do not add `.deckmate-operation.json` to `.gitignore`: an unfinished operation must be recovered or abandoned, not hidden.

## Card references in code review

Use one convention without adding card metadata:

- Branch: `<c-ref>-<slug>`, for example `c-58gsp6mfu4-export-json`.
- Commit trailer: `Deckmate: <c-ref>`.
- Put the same `Deckmate: <c-ref>` line in the pull-request description.
- In the work report, name the branch, base commit and recent commits; review from the agreed base or the branch's merge-base with the mainline.

A bare c-ref in global search is ordinary text. Use `$c-…` there for card navigation, or open `/r/<c-ref>` directly.

Example `.github/pull_request_template.md`:

```markdown
## Result
<what changed and how it was checked>

Deckmate: <c-ref>
```

Example `.git/hooks/commit-msg` for card branches; other branches remain unrestricted:

```sh
#!/bin/sh
branch=$(git branch --show-current)
case "$branch" in
  c-??????????-*)
    suffix=${branch#c-}
    ref="c-${suffix%%-*}"
    if ! grep -Eq "^Deckmate: ${ref}[[:space:]]*$" "$1"; then
      echo "Add commit trailer: Deckmate: $ref" >&2
      exit 1
    fi
    ;;
esac
```

Make the hook executable on platforms that require it. This local hook is not installed by Deckmate.

## Agents in git worktrees

Choose and record one board-location policy in the profile or team setup:

1. **Default: the board lives in the main checkout.** An agent editing code in another worktree passes `--data <absolute-main-checkout>` to every `deckmate project` command and `--project <absolute-main-checkout>` to `deckmate agents run`. It does not commit `cards/` or `tasks/` changes from its own worktree copy; state, questions and reports go to the main board.
2. **The board travels with the branch.** Use the worktree as the data project and include its board edits in the branch. Merge them by the file rules above; simultaneous state and report edits then need the same review as code.

The separate writable copy selected by `DECKMATE_WRITE` on `deckmate/sandbox` is an application sandbox, not the agent's working worktree. Do not substitute one for the other. See [team setup](../workflows/team.md) and [work](../workflows/work.md).

## Import GitHub Issues through CSV

Export issues with GitHub CLI and convert them to the CSV columns accepted by **Import CSV**. This example uses standard UUIDv5 with the URL namespace, so an issue keeps its ID even when its title or body changes:

```sh
gh issue list --repo <owner>/<repo> --json number,title,body,labels,assignees,url --limit 500 \
  | node scripts/gh-issues-to-csv.mjs <owner>/<repo> > deckmate-issues.csv
```

Example `scripts/gh-issues-to-csv.mjs`:

```js
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const repository = process.argv[2];
if (!repository) throw new Error('Pass <owner>/<repo>');

function uuidV5(value) {
  const namespace = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const bytes = createHash('sha1').update(namespace).update(value, 'utf8').digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function cell(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

const issues = JSON.parse(readFileSync(0, 'utf8'));
const lines = ['ID;Title;Type;Owner;Tags;Markdown'];
for (const issue of issues) {
  const key = `gh:${repository}#${issue.number}`;
  const labels = issue.labels.map(label => label.name);
  if (labels.some(label => label.includes(','))) throw new Error(`Comma in label on issue #${issue.number}`);
  const markdown = `Source: ${issue.url}\n\n${issue.body ?? ''}`;
  lines.push([`card:${uuidV5(key)}`, issue.title, 'task', issue.assignees[0]?.login ?? '', labels.join(', '), markdown]
    .map(cell).join(';'));
}
process.stdout.write(lines.join('\r\n') + '\r\n');
```

Register GitHub logins as explicit member aliases so the first assignee resolves to Owner; an unresolved login remains Owner text. Labels become Tags, and the source URL begins the card body. The selected import dialog supplies the Deck; the CSV's Deck, Run, Milestone, Due date, Hero, Tracks and Hand columns are not imported.

Preview the CSV in the UI, select a Task/Mixed deck, then apply. Reusing these explicit IDs prevents duplicate creation on reimport. Import does not update an existing card: changed issue content is reported as skipped/unchanged rather than overwriting the card.

## Check the board in CI

Run the check for changes to board sources. `map` only reads; `--strict` makes any `map` warning produce a nonzero exit code, while read errors already fail:

```yaml
name: board
on:
  pull_request:
    paths:
      - 'cards/**'
      - 'tasks/**'
jobs:
  map:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 26
      - run: npx deckmate project map --read-only --strict --data .
```

Keep ordinary `map` output available in the CI log to identify every warning. This check validates the catalog, not the Run, Milestone and planning-history files; it does not replace the project's code tests or visual review.
