# HTTP actions used by this skill

These actions cover only what the `deckmate` MCP server and `deckmate project` commands cannot do: card text edits, dependencies, Hand, tags, Runs and milestones, members, decks and Tracks, Journeys, Vision boards. Card creation is MCP `create_cards` / `deckmate project create`, and state or property changes are MCP `update_card` / `deckmate project update` — neither needs this page. HTTP writes still need a running local Deckmate server with the intended project open, never card files by hand. If `http://127.0.0.1:4317` does not answer, start `npx deckmate --no-open` in the project folder in the background and wait for a response; add `--data <project>` when `DECKMATE_DATA` is set in the environment or in that folder's `.env.local`, because it wins over the folder. If it cannot start, stop and tell the person; do not use a file-based fallback. Stop a server you started yourself when finished. CLI `report`, `state`, `ask`, `create` and `update` find the project's own running server and otherwise write the files ([common options](cli.md#common-options)). Do not write to an unrelated server or use these action names as `deckmate project` commands.

## Authorize and protect writes

1. `GET http://127.0.0.1:4317/api/snapshot?source=sandbox` returns `token`, `editMode`, effective source and write availability. If it does not answer, start the server as described above and wait; if startup fails, stop and tell the person. A read-only restriction is not permission to restart in writable mode. If the intended server uses another approved loopback port, use its URL instead and verify the project before writing.
2. `GET /api/catalog?source=sandbox` returns canonical IDs, members, current objects and hashes. Resolve c-refs/p-refs with CLI `show`/`pipeline` when needed. Catalog reads in writable mode may perform housekeeping; for read-only research prefer CLI `--read-only` or an already read-only server.
3. Send writes as JSON to `POST /api/catalog` with `Content-Type: application/json`, `x-deckmate-token: <token>`, and `x-deckmate-actor: <registered-member-id>`. The actor is recorded in activity; without the header it is unknown.
4. Every action sends `action`, `source: "sandbox"`, and fresh `manifestHash`, plus its listed fields. Card updates also need the card's current whole-file `sourceHash`; CardOptions, Run, Milestone, Journey and attachment operations use their respective current hashes.
5. On HTTP 409, reread and reconcile before retrying. On `saved: true` or a nonempty `savedWarning`, a write or stage landed: inspect the persisted result before retrying, even on an error response. On HTTP 200 inspect both `warnings` and `savedWarning`, then use returned fresh hashes. Keep the same creation UUID when retrying the same entity; never overwrite different content.

`optionsHash: ""` is valid when `tasks/deckmate-card-options.md` does not exist yet; send the catalog value unchanged.

## Card content

Use `POST /api/catalog` with the shared fields above; success returns the updated catalog. Creation through this action is for tools without the MCP or CLI route: prefer MCP `create_cards` or `deckmate project create`, which derive the retry-safe ID and need no hashes.
- `create-card`: `cardId: "card:<uuid>"`, `kind: "task" | "hero" | "doc"`, `title`, `markdown`, `deckId`, `trackIds`, `parentId`, `owner`, `effort`, `priority`. Send unset parent/owner/effort/priority as `null`, Tracks as `[]`; an empty body and a null owner, effort or priority then take the deck's template values, if it has them. `deckId: null` uses a compatible Inbox or leaves the card Unassigned; optional `zoneId` places the card in that zone of the deck. Task starts `not-started`; Hero/Doc state is null.

Minimal creation sequence: (1) `GET /api/snapshot?source=sandbox` for `token`; (2) `GET /api/catalog?source=sandbox` for `manifestHash`; (3) `POST /api/catalog` with the token/actor headers above and this body:

```json
{"action":"create-card","source":"sandbox","manifestHash":"<manifestHash>","cardId":"card:<new UUID>","kind":"task","title":"<title>","markdown":"","deckId":null,"trackIds":[],"parentId":null,"owner":null,"effort":null,"priority":null}
```

`deckId: null` sends the card to Inbox when compatible; take `manifestHash` for the next request from the response.

- `update-card-content`: `cardId`, `sourceHash`, `title`, `markdown`. Read the full editable text first with `GET /api/card-content?source=sandbox&cardId=<URL-encoded canonical ID>` → `{ cardId, title, markdown, sourceHash }`; catalog previews are not complete bodies. Only title/body change, not properties.
- Title: nonempty single line, ≤1000 characters; Markdown: ≤200000 characters, may be empty. Explicit Deck/Track IDs must exist; the Deck must accept the card kind. Hero has no parent; Task/Doc may have one active top-level Hero/Doc parent.

## Change an existing card

Keep the canonical `cardId`; use `POST /api/catalog` with the shared fields and the card's fresh `sourceHash`. State, owner, effort, priority, deck, tracks and parent change through MCP `update_card` / `deckmate project update` without hashes; these HTTP actions remain for clients that write through the server. Preserve unchanged values in actions that replace a complete property/link list.
- `set-card-properties`: `cardId`, `sourceHash`, `owner`, `effort`, `priority` (all required). Owner is a nonblank single line ≤120 characters or null; effort is finite ≥0 or null; priority is `high | medium | low` or null. Text that starts with a registered label or alias, or is exactly a member ID (letter case ignored), is saved as that member's label; any other text is saved as written. Owner does not assign a Hand.
- `set-card-links`: `cardId`, `sourceHash`, `deckId`, `trackIds` (all required). Deck is a compatible existing ID or null; Tracks are the full unique list of existing IDs (≤100), or `[]` to clear. Take IDs from `map`; moving the card preserves its identity.
- `set-card-dependencies`: `cardId`, `sourceHash`, `dependsOn` (all required). Send the full unique list of canonical prerequisite IDs (≤200), or `[]` to clear. Only active native non-Journey cards support this action; prerequisites must exist and be active, with no self-link or cycle. Legacy dependencies stay source-managed; Journey dependencies stay Journey-managed.
- `set-card-parent`: `cardId`, `sourceHash`, `expectedParentId` (current canonical parent ID or null), `parentId` (new canonical parent ID or null), `parentSourceHash` (new parent's fresh `sourceHash`, or null when detaching), all required. The current parent must match; the target must be an active top-level Hero/Doc and the child an eligible Task/Doc without children. A Journey child cannot change parent.
- Planning/options: `bulk-edit-cards` with `cards: [{ cardId, sourceHash }]` (1–1000 unique cards), fresh `optionsHash`, and `change: { kind: "options", patch: { run: "<run-id>", milestone: "<milestone-id>", dueDate: "2026-11-20" } }`. The patch must be nonempty; permitted keys are `bookmarked`, `run`, `milestone`, `dueDate`, `archived`, `deleted`. Flags are booleans; Run/Milestone values are IDs (bounded strings ≤200), and `dueDate` is a real YYYY-MM-DD date; null clears a value. Omitted keys stay unchanged. On a Hero or Doc, a patch with `deleted` applies as a whole, every key in it, to all its Sub Cards; `archived` alone does not. Tags use `change: { kind: "tags", tags: ["<name>"], mode: "add" | "remove" }` (1–100 names, ≤80 characters each) and Hand membership its own kind [below](#hand-membership-and-order), not this patch. Inspect `bulkOutcome.applied/unchanged/pending/warnings` before retrying.

`find` hides Archive/Trash. Restore an archived/deleted card in the UI's Archive/Trash or with the options patch above, sending only the flag that is set: `deleted: false` for Trash, `archived: false` for Archive (`GET /api/catalog` still lists the card). Restoring a Hero or Doc from Trash also restores Sub Cards that were deleted on their own: note their flags first and set them again afterwards. Then reread its ID and hashes; never recreate it as a replacement.

## Card attachments and project-file links

Prefer `deckmate project attach <c-ref> --file ArtSource/Props/Birch/Birch.blend --data <project>` and `deckmate project detach <c-ref> --file <same-path>`. Optional `--member <id>` attributes the link. MCP `update_card` accepts `attach: "ArtSource/Props/Birch/Birch.blend"` or `detach: "<same-path>"` with the ordinary `ref` and `member`. Both wrappers read the current registry hash, route through the running project server when present, and otherwise use the same guarded file writer. Read-only restrictions still apply. These operations do not launch applications.

For HTTP clients, read `GET /api/attachments?source=sandbox&cardId=<canonical-ID>` → `{ hash, files, projectFiles?, warnings }`. `files` remains the upload list; `projectFiles` entries have `kind: "project-file"`, `file`, `name`, `mime: "application/octet-stream"`, `bytes`, `addedAt`, `addedBy`, optional `missing: true`, and computed `canOpen` / `openBlockedReason`. The reason is stable across languages: `null` when allowed, `"UNSAFE_FILE_TYPE"` for a blocked extension, or `"FILE_UNAVAILABLE"` for a missing/filesystem-unsafe target (taking precedence over type). Current size is read from disk; unavailable targets retain their stored path and size with a warning. Launch policy fields are never written to the registry.

Send `POST /api/catalog` with shared fields, `cardId`, `attachmentsHash: <hash>`, and:
- `attach-project-file`: `file`, a forward-slash path relative to the data project root, not the card's directory. The file must already exist and be regular with exactly one hardlink (`nlink === 1`); any extension/size may be attached because no bytes are copied, but opening is restricted separately. An uploaded attachment or an already linked file is refused. The registry keeps the on-disk spelling of the path: pass that `file` to detach, open and reveal. Absolute paths, traversal, symlinks and junctions (even internal ones), hardlinks and directories are rejected. The filesystem checks also apply to read/open/reveal. Links live in `projectFiles` in the card's existing schema-1 `attachments.md` registry; never edit it by hand.
- `detach-project-file`: `file`; removes the registry link without deleting the original, even when the target is missing.
- `upload-attachment`: `dataUrl` (PNG/JPEG/WebP/GIF/PDF, ≤10 MiB), optional `fileName` / `addedBy`; `remove-attachment`: uploaded `file` (deletes those managed bytes). Do not upload a generated `.blend` copy: link its original path instead.

The shared registry hash guards all four actions; stale writes return 409. The combined limit is 500 entries. Actor headers override `addedBy`. Card Markdown, unrelated registry bytes and original project-file bytes remain untouched.

For a person's explicit request to inspect a linked file, `POST /api/attachments/open` or `/api/attachments/reveal` with token header and `{ source, cardId, file }` launches the default application or reveals its folder on the server's machine. These are local side effects, not downloads or previews: do not call them merely to attach a result. They require the existing link and a fresh guarded-path check, reject foreign origins and missing tokens, and are allowed in read-only mode; missing/filesystem-unsafe/unattached targets return 404. The Desktop board uses the same endpoints. Success confirms dispatch, not that the application opened the file.

The server permits `open` only for the last, case-insensitive extension in `.txt .md .markdown .json .jsonc .csv .tsv .yaml .yml .toml .png .jpg .jpeg .webp .gif .pdf .blend .fbx .obj .gltf .glb .wav .mp3 .ogg .flac .mp4 .webm`. Every other type, unknown extension, extensionless file and double extension ending in an executable type (such as `invoice.pdf.exe`) returns 422 `UNSAFE_FILE_TYPE`. No confirmation bypass is offered. `reveal` is allowed for any valid regular, singly-linked file, including blocked open types. The UI hides blocked Open actions and gives a localized Show in folder explanation. Allowed formats may still contain scripts or exploit their parser; this is not a content safety guarantee.

System launchers use only absolute, existing regular-file paths and a trusted launcher-directory `cwd`, never project cwd or inherited PATH: Windows `%SystemRoot%\explorer.exe` (unset variable defaults to `C:\Windows`; non-absolute values fail), macOS `/usr/bin/open`, Linux `/usr/bin/xdg-open`, `/bin/xdg-open`, then `/usr/local/bin/xdg-open`. Windows passes `"<absolute path>"` or `/select,"<absolute path>"` with `windowsVerbatimArguments: true`; macOS uses a literal path, with `-R` for reveal; Linux reveals the parent directory. All use `shell: false`; missing launchers fail without a fallback.

Before dispatch, ancestors are rechecked and a final bigint `lstat` must still match device/inode/size/mtime and `nlink === 1`. A concurrent replacement after this check can still affect the pathname opened by the OS. Eliminating that remaining TOCTOU risk requires a handle-based OS broker; do not treat these checks as atomic.

## Hand membership and order

These `POST /api/catalog` actions change CardOptions, not Owner, and never launch an agent.
- `bulk-edit-cards`: `cards: [{ cardId, sourceHash }]` (1–1000 unique cards), `optionsHash`, and `change: { kind: "hand", memberId, mode: "add" | "remove" }`. Inspect `bulkOutcome.applied/unchanged/pending/warnings` as well as the catalog warnings.
- `reorder-hand`: `memberId` and `cards: [{ cardId, sourceHash }]` as the complete unique permutation of that member's open Hand cards. Membership changes or stale hashes conflict; the UI exposes seven open slots plus a queue.

## Runs and milestones

Use `POST /api/planning` with `source: "sandbox"`, the token/actor headers, and the listed hashes; success returns an updated catalog.
- Runs: `update-run` (`run`, `runsHash`), `save-run-configuration` (`configuration`, `runsHash`), `finish-run` (`runId`, `carryOver`, `runsHash`, `optionsHash`), `delete-run` (`runId`, `runsHash`, `optionsHash`), and `resume-runs` (`configurationId`, `runsHash`).
- Deleting a scheduled Run also stops its schedule at that Run's start, removes the later unfinished Runs of the schedule and clears their assignments from cards; `resume-runs` continues the schedule. An expired Run cannot be deleted.
- Milestones: `create-milestone` and `update-milestone` (`milestone`, `milestonesHash`), `delete-milestone` (`milestoneId`, `milestonesHash`, `optionsHash`, `manifestHash`), and `pin-milestone` (`milestoneId` or null to unpin, `milestonesHash`, `manifestHash`).
- Preserve the nested object shapes read from the current catalog. Finishing or deleting planning entities can also update CardOptions or the manifest, which is why their extra hashes are required.

For a first schedule, this Node.js example reads a fresh `runsHash` and sends every required configuration field. Set `base` and `actor` for the approved local project/member; confirm the snapshot's project and write availability before running the POST. Choose an unused configuration ID and the approved start date; do not reuse this example to overwrite an existing schedule.

```js
const base = 'http://127.0.0.1:4317';
const actor = 'maya';
const snapshot = await (await fetch(`${base}/api/snapshot?source=sandbox`)).json();
const catalog = await (await fetch(`${base}/api/catalog?source=sandbox`)).json();
const response = await fetch(`${base}/api/planning`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-deckmate-token': snapshot.token, 'x-deckmate-actor': actor },
  body: JSON.stringify({
    source: 'sandbox', action: 'save-run-configuration', runsHash: catalog.runsHash,
    configuration: {
      id: 'production', shortName: 'PROD', color: '#7C5CFF', labelTemplate: 'Run %RUN_NR%',
      startDate: '2026-11-16', durationWeeks: 1, upcomingCount: 2,
      finishTime: '18:00', timeZone: 'UTC',
      carryOver: { review: true, blocked: false, other: false },
    },
  }),
});
const result = await response.json();
console.log(response.status, result);
```

Success returns `runConfigurations` and generated `runs`; inspect warnings as above. Duration and upcoming count are integers 1–52; `shortName` is 1–5 characters, `finishTime` is HH:mm (also accepts `24:00`), and `timeZone` must be a valid time zone. `projectSpecific` is optional; preserve lifecycle-managed `stopDate` unchanged when editing, and omit it for a first schedule. An absent Runs file has `runsHash: ""`.

## Members, Spaces and decks

Use `POST /api/catalog` after approval.
- `configure-members` replaces the full `members` registry in `tasks/deckmate.md`, not `membership`; preserve existing entries. Exact body: `{ "action": "configure-members", "source": "sandbox", "manifestHash": "<current hash>", "members": [{ "id": "builder", "label": "Builder Agent", "kind": "agent", "aliases": [] }] }`. All four member fields are required, even empty `aliases`; `kind` is `human` or `agent`. See [team setup](../workflows/team.md).
- `create-space`: `title`. `create-deck`: `title`, existing `spaceId`, `kind: asset | task | knowledge | mixed`, `icon`, `color`, `description`; optional caller-generated `deckId` makes a create retry safe, but only as a lowercase UUID: any other value is ignored, and a retry creates a second deck.
- `create-track`: `title`, `description` (may be empty). Read the generated Track ID from the returned `tracks`; creation is not UI-only.
- `set-inbox-deck`: `deckId` or null; only a Task/Mixed deck can receive new Tasks. `set-deck-guardians`: `deckId`, full `guardianIds`; configured guardians restrict acceptance.
- `set-deck-automation`: `deckId`, `autoTag`, `autoTagKeep`, `templateMarkdown`, `templateOwner`, `templateEffort`, `templatePriority`; null clears any field but the boolean `autoTagKeep`, and template defaults do not overwrite explicit card properties. A card gains `autoTag` when it enters the deck and loses it on leaving unless `autoTagKeep` is true; cards already there are not retagged.
- `delete-space`: existing `spaceId`, fresh `manifestHash`, optional `optionsHash`. First move every referring Deck (`move-deck`: `deckId`, `spaceId`, `beforeDeckId` or null) or delete it (`delete-deck`: `deckId`; its cards become Unassigned, and a deck used by a Journey is refused), including inactive/legacy piled Decks, otherwise 422. Unknown Space → 422; stale hashes → 409. The last Space may be deleted; only its manifest entry is removed, while its title remains in activity. Reread instead of reusing removed IDs.

## Journeys

Use `POST /api/catalog`; obtain canonical IDs and hashes from the catalog or CLI `pipeline`.
- Every `journeyHash` below is the Journey's `fileHash` from `GET /api/catalog` (`journeys[]`); demo boards already contain earlier instances, so compare metrics as a delta.
- `import-journey-template`: required fields are `deckId`, `templateId`, `templateSource`, `templateHash`, `mode`, `journeyId`, `journeyHash`, `roleMapping`, plus shared `action/source/manifestHash`. Choose a template from catalog `journeyTemplates[]`: copy its `id`, `source` (`bundled | project`) and `fileHash` into `templateId`, `templateSource`, `templateHash`. For a new Journey, use an Asset/Mixed `deckId`, `mode: "add"`, `journeyId: null`, `journeyHash: null`, and `roleMapping: { "<role-id>": { "deckId": "<task-deck-id>" } }` for every used role. A role can instead map to `{ "createDeck": { "title": "QA", "spaceId": "<existing-space-id>" } }`; use exactly one target per role. Existing targets must be Task/Mixed decks; unknown roles or missing used roles fail. Imported owners are null: assign them before applying. To append or replace an existing Journey, send its canonical `journeyId`, fresh `journeyHash` and matching `deckId`, with `mode: "add" | "replace"`; this increments its version without rewriting existing Tasks.
- `create-journey`: `deckId`, `title`, `steps`. `apply-journey`: `cardId`, `journeyId`, `journeyHash`, selected `stepIds`, `deckAssignments`, and the Hero's `sourceHash`. Apply to an active top-level Hero in the Journey's own deck; each selected step creates a Task, or keeps the one already created for this Hero and version, and does not start an agent.
- Each `steps` element requires `id`, `title`, `markdown`, `deckId`, `owner`, `dependsOn`. Minimal example: `{ "id": "verify", "title": "Verify scene", "markdown": "## Done\nThe scene passes the approved playtest.", "deckId": "production", "owner": null, "dependsOn": [] }`; replace `production` with an existing Task/Mixed deck ID. Step IDs use lowercase letters, digits and hyphens (1–80 characters), title is 1–200 characters, Markdown ≤50000 characters, Owner ≤200 characters or null. Optional `effort` is ≥0 or null, `priority` is `high | medium | low | null`, and `zoneId` names a zone declared in the Journey's `zones`: `create-journey` declares none and refuses any but `default`, so add zones with `update-journey`. There are 1–30 steps; `dependsOn` contains unique step IDs, not card IDs, with no missing reference or cycle.
- `deckAssignments` is a step-ID → Task/Mixed deck-ID object, for example `{ "build": "production" }`; `{}` keeps all step defaults. Entries override step decks; include each selected step's prerequisites unless already created for this Hero/Journey/version.
- `update-journey`: `journeyId`, `journeyHash`, `title`, `description`, `zones`, `steps`. Revising a template does not rewrite cards already created from it.
- `save-journey-template`: `journeyId`, `journeyHash`, `title`, `description`, `category` and `tags` save a copy of the Journey as a project template. Each step deck becomes a role and step Owners are left out; the template then appears in `journeyTemplates[]`.
- `add-journey-step-lesson`: `journeyId`, `journeyHash`, `stepId`, `cardId` of a Task created from that step, `text` (one line, ≤500 characters), with a known actor header. It appends to `## Lessons` (legacy `## Грабли`) without increasing Journey version.
- An unfinished update exposes `pendingOperation` with its `journalHash`; the next edit of that Journey first tries to finish it, so a 409 can mean that its hash has moved. `abandon-journey-operation` (`journeyId`, `journalHash`) deletes only the saved intent, never rolls back working files; reread after conflicts and inspect `savedWarning` for partial publication.

## Questions and answers

Prefer CLI `question`, `answer` and `apply` (or their MCP tools) for the complete route. The underlying actions require fresh card and manifest hashes.
- `ask-question`: the concerned card's `cardId` and `sourceHash`, `text`, registered-member `assignee` (human or agent, or null), and optional `target` (`c-ref` or `c-ref#section`). It stores the question on that same card and does not create a separate Task. The CLI/MCP `ask` wrapper only permits a human addressee; without `to`, it picks the first registered human or leaves the question unaddressed if there is none.
- `assign-question`: the card's `cardId` and `sourceHash`, zero-based `questionIndex`, exact `questionText` and `assignee` (member ID or null) change who an open question waits for, without asking it again.
- `record-decision`: the same card's `cardId`, `sourceHash`, zero-based `questionIndex`, exact `questionText`, `answer`, and human `memberId`. With that human's approval it moves the answer to `## Decided` (legacy `## Решено`) and removes the open item.
- `apply-decision`: `cardId`, `sourceHash`, zero-based `decisionIndex`, the saved `answer`, and an optional `note` of at most 2000 characters (CLI and MCP), saved beside the applied mark as an application note. Call it only after editing the decision target; then reread the card's `applied` mark.
- A Task with any open question is excluded from `next` until the question is answered, even if no addressee is named. An applied decision leaves the pending pool. Read the saved card to verify both transitions because a bounded brief may omit their text.

## Vision boards

Vision boards are saved through their own endpoint, not a catalog action: read `GET /api/boards/<id>?source=sandbox`, then `POST /api/boards` with token/actor headers and `{ source: "sandbox", id, title, hash, scene }`, using the returned full scene and current board hash (no `manifestHash`). If the reply has `warnings`, unsafe parts of the scene were left out: do not save it back without the person's approval. `access: "locked"` refuses every save (403). `"readonly"` refuses every save but one whose `appState.deckmateAccess` names another access: leave both kinds to the person.
For a new board, retain a generated UUID `id`, use `hash: ""` and `scene: { type: "excalidraw", version: 2, elements: [], appState: {}, files: {} }`. Success returns the saved board and fresh hash; never save the CLI's image-stripped scene over a board containing images. A live card on the canvas is an `embeddable` element with `link: "/r/<c-ref>?source=sandbox"` and `customData: { deckmateCardId: "<canonical card ID>", deckmateCardView: "mini" }`; after the save its ID appears in `linkedCardIds`.

## Audit reads without CLI equivalents

- `GET /api/activity?source=sandbox&deckId=<deck-id>&limit=10` → `{ events, nextCursor, warnings }`. Follow `cursor=<URL-encoded nextCursor>` even after an empty page until it is null; limit is 1–50. Activity is secondary: a journal failure can warn after the card saves.
- `GET /api/card-activity?source=sandbox&cardId=<canonical-card-id>` pages up to 20 events with the same `cursor`, including transitions without a deck (`deckIds: []`). `actorMemberId` is the acting member, not Owner; absent/null means unknown. Prefer CLI `changes` for a checkpoint-aware read.
- `GET /api/journey-metrics?source=sandbox&journeyId=<canonical-uuid>` → `{ journeyId, steps, warnings }`. It includes all Journey versions and Archive, excludes Trash, and counts structured review transitions only; old or missing events do not prove there were no returns.
