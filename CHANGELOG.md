# Changelog

Notable changes are grouped by version using [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Russian version: [CHANGELOG.ru.md](CHANGELOG.ru.md).

## [Unreleased]

### Interface

- **A clean edge on the card's section column.** Properties, Sub Cards, Attachments, Dependencies, Questions and History open in a column that stands on the divider beside the card. The divider's line is now the column's left edge, without a second line beside it, and the corners that meet the header and the divider are square; the corner that curved into a hook next to the straight line is gone. Sub Cards now hangs from the card like the other sections: its column reaches the header exactly as History does, where the header used to cover its top edge and the divider stuck out above it. A press on the dimmed cards closes it and returns focus to its button on the rail, as it does for the other sections; its column no longer shows a scroll bar of its own; and while New Card is open, S and Shift+C wait for the card to return.
- **Closing a card from an open section keeps your place.** With Properties, Sub Cards, Attachments, Dependencies, Questions or History open, the × of a Task or a Doc left focus nowhere, and the next Tab started again at the top of the page. Focus now returns to the tile or the table row the card was opened from. In Table, and wherever the card had taken the summary's place, such a closing also moved the page by up to 340 px; a card in view now stays where it was. It is faster too: on a 216-card deck at a quarter of the CPU speed its longest frame fell from about 350 to 230 ms in Cards and from 1.4 to 0.75 s in Table.

### Performance

- **A card opens smoothly beside a collapsed summary.** With the summary collapsed, and in All cards and No deck, which have no summary, a card opens in a column of its own and fewer cards fit in a row. The cards now travel to their new places instead of jumping there: the sheet appears at once, the cards make room over 220 ms, and in a scrolled deck the row of the card you opened stays where it was on the screen. The cards move the same way whenever a press gives them another width: closing the card, New Card, and showing or hiding the summary, Ordering, Tags or Activity. They always come out from under what has just opened. On a 216-card deck at a quarter of the CPU speed the longest frame of the opening fell from 250 to 67 ms and of the closing from 117 to 50 ms, and the layout no longer shifts.
- **Lighter scrolling and pointer travel in an open deck.** A row that scrolls into view, or a step of an opening deck, no longer restyles every tile already in its lane, and a pointer crossing from one lane to the next no longer restyles both.
- **The first deck and the first card after an update.** After an install, and after every update of the browser engine, the graphics card prepares each material of the board the first time it is drawn: the first deck opened used to freeze for up to 0.4 s and the first card for 0.2 s. Deckmate now draws both gestures once behind the opening scene, which stays about a second and a half longer on that one start. In a 1829×999 window at 210% scale the longest frame of the first deck fell from 250–410 ms to under 100 ms, the same as on any later start, and of the first card from 170–250 ms to under 35 ms. Switching to another window does not interrupt the preparation as long as the board stays visible. Other starts are unchanged, and a click, a key press or a turn of the wheel ends the preparation at once.

### Agents

- **The skill matches the commands again.** The `/deckmate` skill was checked against the code of the CLI, the MCP tools and the HTTP actions. `answer` and `apply` are shown with the `--rev` they require and `create` and `update` with the acting member. Its workflows pass the card text when they create a card, where a title alone left the card empty, and deleting a Hero or a scheduled Run lists everything that goes with it. The references also cover card tags, zones, moving decks, changing who a question waits for, saving a Journey as a template and a live card on a Vision board. `deckmate skills install` updates the copies in a project.
- **Owners by member ID.** `--owner` in the CLI, `owner` in the MCP tools and the Owner column of a CSV import take a member's ID as well as the label or an alias. An ID used to be saved as plain text that named nobody; cards already saved that way now show their member. `find`, `track` and `search` accept the same names. A full name also wins over a shorter one it starts with: with both Build and Build Agent on the team, a card of Build Agent is recognized as its own, and it cannot accept that work itself.

### Reliability

- **A read-only Vision board stays as it is.** A save over HTTP that did not name the board's access unlocked a board set to **Read only** and replaced its drawing. Now only a save that names another access, as the board's menu does, switches it.
- **No Journeys that cannot be opened.** A request over HTTP could create a Journey with a step in a zone the Journey does not have, and the board could not load it afterwards. Such a request is now refused before anything is written.
- **Live updates withstand a flood of pings.** The library behind the live connection to the board, `ws`, is now 8.23.4. A client that kept sending pings without reading the answers could fill the server's memory until it stopped (GHSA-37g9-w4hg-h9qr).

## [1.0.0] - 2026-12-07

### Cards

- **Readable card history.** History now presents each change to the open card as a localized before/after entry, grouped by day and author, with icons, return reasons and links to uniquely named related cards. Creation appears only when it was actually recorded, and the panel says when earlier changes predate the journal.
- **Your place while reading.** Switching between cards preserves each card's scroll position and expanded long title until the reader closes. On touch screens the section rail shows labels; a started Task has a Pause action, and the More menu can add or remove the card in your own Hand even when other members hold it.
- **Safer card drafts.** Resuming a browser draft no longer deletes its safety copy before a save is confirmed, and saving cannot erase a newer draft from another tab. A conflict keeps your draft editable and offers the current file text in an expandable, copyable field; **Delete draft** explicitly removes only the browser copy.
- **Keyboard-complete editor.** Tab moves from the Markdown field to its formatting toolbar or suggestion popup, while Shift+Tab and Escape return to the text. Empty suggestion lists offer a reset, editor popups work inside Focus Mode, and confirming an IME composition no longer accidentally inserts media or saves Quick Capture.
- **Clear creation and properties.** New Card, Sub Card and Quick Capture identify a missing title or an over-limit field directly, and Effort accepts the interface language's decimal separator. New Card also offers **Back to text** and **Save** inside Properties.
- **Safer tag editing.** Leaving an edited tag asks before discarding the draft. Conflicts distinguish a tag that was removed elsewhere from a new name that is still available, and assigning or removing a tag reports progress without losing keyboard focus when the list reorders.
- **Clearer relationships.** The dependency picker marks candidates that would create a cycle and keeps the search open after a failed save. An empty Sub Cards list offers **Attach**, the attachment picker counts only available cards and explains exclusions, and an archived or deleted prerequisite no longer marks a Sub Card as blocked.
- **Deliberate attachment changes.** Deleting an uploaded attachment now always asks for confirmation, explains that the copy is permanent and offers to remove its Markdown links when present. Batch uploads stop if the latest revision cannot be verified; the image viewer uses the image's Markdown description, keeps zoomed panning within bounds and supports Shift+arrow keys as well as touch guidance.
- **One head for every card section.** Properties, Attachments, Dependencies, Questions and History open with the same line: the section's name and one close control. On phones this replaces the word button named after the content.
- **Text fades at the dock.** When a card's text continues below the visible area, its last line fades into the sheet instead of being cut through the letters.
- **Clearer Properties.** The selected Priority and Effort stand out from the other values, the Owner reads as a value line like Run and Milestone, and each property has one way to clear it. Section labels keep their own case.
- **Read-only dependencies.** When a Journey sets a card's dependencies, the rows no longer show remove controls that could not be used.
- **New Card opens quietly.** The form states the first-line rule once and reports a missing title only after text has been entered.
- **Attachments.** An empty panel says so first; the drop zone is a dashed invitation rather than a field-like frame.
- **The whole card in a low window.** In a window lower than 880 px, on a tablet and on a phone, an open card scrolls as one sheet while you read: its Journey step, tags and actions follow the text, and only the Effort and Priority band stays in place. A pinned dock used to leave a Task with a Journey step less than 300 px for its text there.
- **Editing in tight spaces.** The text field and the preview stay inside their frame however little room the window leaves them. On a phone the editor ends at the on-screen keyboard and sets aside the rows that typing does not need, so about six lines of the text stay in view.
- **Edits that survive other changes.** A draft moves onto the new revision by itself when only the card's properties changed in its file, and a save refused for that reason repeats without a conflict. A real conflict over the text is reported once, at the editor, not also as a page banner.
- **The caret where you clicked.** Clicking a paragraph or a heading of a card starts editing with the caret at the end of that block. A card whose text holds only open questions shows the prompt to add a description.
- **A tile opens from its band.** With a mouse, a click on the metal band of a tile opens the card like the rest of the tile, while Effort, Priority and the owner keep their own actions. On touch a card lifts only by its grip, so a swipe across tiles scrolls, and a cancelled drag no longer opens the card when the button is released late.

### Interface

- **More informative global search.** A dedicated Syntax panel explains the query language, invalid filter values name the problem and suggest valid examples, and quoted text searches for the phrase itself. Arrow keys navigate without leaving the input; when a shortcut opened search, Escape unwinds help, results and filters before restoring the original focus. A clipped result on touch asks for a second tap instead of opening prematurely.
- **Safer bulk editing.** Mixed values now require an explicit choice or clear action instead of looking like an intentional blank. Removing tags offers only tags present on the selected cards, Tracks already present everywhere are marked, CSV column choices follow the interface language, and unavailable menu actions explain why without dropping out of keyboard navigation.
- **Predictable deck organization.** Touching a deck cover opens or scrolls rather than starting a drag, while keyboard moves announce the destination and restore focus afterward. Dropping within filtered results no longer skips hidden decks, and a Manual zone can be deleted only when the complete zone, not merely its filtered view, is empty.
- **Recoverable deck settings.** The cover library marks the current artwork, names the selected file and provides arrow buttons for positioning; after an upload failure, **Retry upload** repeats only the upload without replaying the saved deck changes. Close or Escape on an edited deck, space or Track form asks before discarding it, and deck deletion names the Journey templates that must be removed or retargeted first.
- **Readable dense screens.** Table titles can wrap instead of hiding differing endings, and narrow rows disclose their tags and labelled indicators in a details popup. Activity entries put extra cards behind a disclosure; panels, empty states, loading feedback and retry controls share steadier spacing and avoid brief spinner flashes.
- **Explicit notification cleanup.** A notification stack says that dismissing affects all its cards and requires a hold or an explicit confirmation from assistive activation, then announces the result and moves focus somewhere useful. Due reminders explain which card changes remove them, and hidden-card counts no longer imply that dismissing the visible cards will reveal the rest.
- **Clear status and shutdown.** The server capsule distinguishes unavailable live updates from saving, shows the selected source and edit access, and appears below the top bar on phones. **Stop Deckmate** now confirms that every open tab will stop and disables actions that require the stopped server.
- **More useful Level guidance.** **Show me** waits for the destination, scrolls to an available action and focuses it, with feedback when none exists. Completed quests and locked chapters have accessible states, and the panel shows how much XP remains to the next level.
- **Consistent controls and wording.** Buttons, fields, switches, disclosures and dialogs use clearer selected, unavailable and focus states across both themes, with larger non-overlapping touch targets. Russian counts now use the correct grammatical forms, and previously English-only CLI and configuration errors are localized.
- **Search shows where it matched.** Query words are marked in result titles, and a result that matched only in the card's text shows a short excerpt around the match. Each result keeps its tags and state on one line under the title.
- **Quick Settings.** The property tabs form one rail with a plate that slides to the selected property, and moving the pointer across a choice list no longer flashes the keyboard ring on the previous row.
- **Even Hand tabs.** Hand tabs share equal columns, so the width reserved for the other language no longer shows as uneven gaps between them.
- **Effort mark.** The kettlebell has a flared handle, so at small sizes it no longer reads as a padlock next to the lock that marks a blocked card.
- **New Deck form.** Space and Type lead the form instead of sitting under More settings.
- **Hand, Timeline and Level.** The Hand header names its Effort sum, empty Hand sections take one quiet line, chapter titles in Level line up with their quests, and Timeline marks today and month boundaries more clearly.
- **The open deck stands out.** On the shelf above an open deck only that deck keeps its full color, and a small pointer joins it to the tools below; the neighbors light up on hover. The rail of panel buttons stays in view while the deck scrolls, and the button of the open panel carries a clearer mark.
- **Steadier lanes and scrolling.** Lane headings no longer shift when the pointer crosses them, and the first row of tiles starts level with an open card. Scrolling with the pointer at rest no longer lights a trail of tiles, while a click right after scrolling still opens the tile under the pointer.
- **Overview at a glance.** Deck metrics close with one Done row and mute zero values; a started deck is never rounded to 0%, nor an unfinished one to 100%. Latest activity gathers a run of changes by one member under a single name and time, so recent changes are visible without scrolling, and an open entry stays open when the feed refreshes. Left panels end above the window edge and scroll inside.
- **Card sheet.** The title leads its sheet at a larger size, and a Hero with a running Journey shows one Journey control instead of two.
- **Labels keep their arrows and icons.** Open tasks →, Create space, All decks 20 and the other labels with an arrow, icon or count no longer leave the spare width of the longer language between the words and what goes with them, in either language.
- **A tidier project pulse.** The strip no longer ends in an empty band: the current Run names itself in its own segment, and a refresh error lies over the strip's lower edge instead of adding a row. Daily details lists only the days that accepted something and is absent for a fortnight without any; "+0 today" is gone.
- **One disclosure marker.** Every expandable section uses the same small chevron instead of the platform triangle.
- **No late jumps in an open deck.** The Overview sheet has its full height from the first frame, so its lower edge no longer jumps when the activity arrives; Latest activity takes the full width of its sheet; a status beside a card's actions keeps one line; and decks from other gallery rows fade into the shelf instead of appearing at once.
- **Fewer surprises under the pointer.** The All Hands switch stays where it was clicked, deck search shows its match count inside the field instead of pushing the spaces down, All cards counts the cards its list shows, a notification stack keeps its hold and collapse controls together, the template dialog loses the empty band under its buttons, the level bar fills instead of snapping, an untitled Vision board keeps New board beside its name, and two Hand tabs no longer stretch across the whole row.
- **Search help in your language.** The examples after the operators in the search syntax help are translated again; the operators themselves stay as typed.
- **Layers leave the way they arrived.** Menus, popovers, dialogs, Quick Settings, search results, the transfer dock and the Copied chips now play a short exit and keep their last picture while they leave; a layer closed during its entrance leaves from where it stands.
- **Keyboard paths completed.** Shift+O opens Ordering on its first control and Escape closes it alone. Arrow keys show the focus ring again after a quiet Escape; focus returns to the tile an action started from after a bulk change, a cancelled draft or Restore; and the shortcuts list scrolls from the keyboard.
- **Quieter key hints.** Key hints are outlined keycaps in the muted text color instead of filled chips, and Quick Capture hides its key hint on touch screens.
- **Quick Settings and search on touch.** Quick Settings opens with focus on the current value rather than its search field, so the on-screen keyboard does not cover the list, and the Syntax button of a narrow search field keeps a full-size touch target.
- **One vocabulary.** The Russian interface uses one word for each thing — «пространство» for a space, «рабочее пространство» for the Workspace, and Hand, Hero and Sub Card as product names — and both languages count correctly after “of” (1 of 1 task, «из 21 задачи»). Messages that sent the reader to a “catalog message” now name the place where the error is shown.
- **Templates and first steps.** Applying a template no longer flashes “The project changed” at its own write, the Apply button keeps its width while it works, and focus moves to the space the template created. In a project without members, Hand quests first point to adding one, and your own changes read “In Deckmate” instead of “Author unknown”.
- **Refreshed buttons.** Buttons, fields, selects and the other controls take a 4px corner, the corner of the panels and dialogs they stand in, and a little more room beside the label. Under the pointer the primary button keeps its violet face and light label and only lightens; it darkens while pressed.
- **Filtered cards fade where they stood.** When the row of active filters appears above the cards, the cards that leave fade in their own places and the rest slide from where they were; before, the fade was cut short after a frame.
- **A steady button in question forms.** Pressing Save or Ask no longer moves the button: its label keeps one width while it reads Saving…, so the row under the pointer does not re-wrap, and the button keeps the face it was pressed with until the write ends.
- **Server status keeps its place on a language switch.** The capsule beside the logo has one width in both languages, so its right end glides to the new label instead of jumping there.
- **Tidier small controls.** Create space takes the width of its own label instead of standing half empty in English; Effort and Priority on a tile light up as one clear plate on every card material, where the pale ones used to turn grey; and the Priority control of an open card sits centred in its plate.

### Planning and Hand

- **Safer Hand planning.** All Hands keeps a member picker in Due cards, Runs and Milestone, so team overview and one member's plan remain distinct. Enter on a reorder handle opens a searchable position picker; a link naming an unknown member no longer silently opens the acting member's Hand for editing.
- **Timeline at any scale.** Month and week labels render only around the visible range, while distant plans use compressed scrolling without making focused records unreachable. Touch markers and short Run bars have room for their targets, Today stays readable at an edge, and the due-date row recognizes a member by ID, label or alias.
- **Clear Run completion.** Run schedules open as a list before creating or editing one, and finishing a Run names its period, destination and whether any cards will move, including stopped schedules. A manually finished standalone Run no longer receives carried-over work, and a deleted Milestone leaves its draft available to copy before closing.
- **More legible project pulse.** The strip exposes daily accepted counts as text, shows the current Run's full title and labels its navigation actions. Empty activity and load failure look different, and incomplete Runs no longer round up to 100%.
- **The calendar opens at once.** The planning calendar draws the months around today first and fills in the rest while it is open, and months outside the view cost nothing until they are scrolled to. Opening takes about a third of the time it took on the same project.
- **Hand and Timeline details.** Hand opens on its first tab that holds cards, and a keyboard move ends on the grip of the moved card. Finishing a Run or deleting a Milestone leaves focus on the plan. A plan that changed elsewhere offers a reload instead of a retry that cannot succeed, its notice no longer pushes the scale down, and a Run that began before the visible range keeps its name in view.
- **Why a Hero cannot be marked done.** The done mark of a Hero that follows its Task Sub Cards stays reachable from the keyboard and says how many of them are accepted.

### Vision and Journeys

- **Safer Vision board actions.** Locking a board for everyone and discarding unsaved drawing changes now require confirmation. Board opening and recovery keep the destination visible, duplicate names gain short IDs in the picker, and a late save or open from another project cannot replace the current project's board.
- **Clearer Vision nodes.** On narrow screens **Add card** brings the card search into view and focuses it. Accepted Tasks use the accepted green band like the rest of the board, and a Smart Node with no matching Tasks explains that state instead of drawing an empty progress scale.
- **Controlled Journey steps.** A new step stays local until **Add step**, so cancelling it cannot change the Journey or trigger autosave. Deleting one or more steps confirms the operation and reports how many dependencies will be removed; keyboard reordering announces the step's zone and position.
- **Explicit Journey mapping and current tracks.** Template deck mapping starts open when roles exist, distinguishes new decks from chosen ones and collapses after every role is assigned. A running track reads owners and dependency names from its actual cards rather than stale template defaults, and phone step details provide a focused trip there and back.

### Agents

- **Structured card history for integrations.** `/api/card-activity` returns the requested card's parsed changes as data, including before/after values and an explicit creation change, with summaries in the request language. Clients no longer need to parse journal prose or infer creation from the first event they happen to load.
- **Better placement and localized agent errors.** `deckmate project organize` can infer a Hero's work deck from an existing Sub Card in a Mixed deck as well as a Task deck. CLI startup, project-file reading and agent-configuration validation errors now follow the selected language.
- **CLI parity.** `deckmate project create` accepts `--tracks`, `report` accepts `--rev` and refuses a stale revision with the next step, and the CLI reference documents `attach` and `detach`.
- **Board check for CI.** `deckmate project map --strict` exits with code 1 when the catalog reports warnings; the JSON output is unchanged.
- **Teams that keep the board in git.** A new reference, Team through git, lists which project files to commit and how to merge each one, a convention for naming the card in branches, commits and pull requests, where the board lives when agents work in git worktrees, and a recipe for importing GitHub Issues through CSV.
- **Journeys and lenses for software.** Feature, Release and Incident Journey templates join Bug Fix, whose reproduction step no longer assumes a game; starter templates use them and show structured defect reports. The skill gains API, security, performance and accessibility lenses.
- **Clearer command line.** `deckmate` names a data folder that does not exist and an unknown option in the selected language, the general help points to `deckmate project --help` for the full list of commands, and a project command that needs a card says so when none is given.

### Desktop shell

- **Start-screen recovery.** A failed project-list load offers **Try again** and direct folder opening instead of looking like a first run, and choosing a demo folder clears stale errors and offers **Change folder**. A full workspace disables adding the current project in the native menu rather than presenting an action that cannot succeed.
- **Easier release notes.** What's new opens the newest version and collapses older ones individually. Load failures offer **Try again** with optional technical details, and the window establishes its language before content appears.
- **One opening scene.** The board page now paints the same opening scene the shell's splash shows and continues its activity pulse in phase, so opening a project no longer shows the scene twice.
- **The update window says what is new.** Installed versions build their summary from sections this changelog stopped using in 0.7.0, so the window showed a title and nothing else. The update manifest now carries notes they can summarise, and this version reads the topic sections itself.

### Performance

- **Lighter card motion.** Pointer materials batch layout reads into one paint, remove the idle glitter loop and return to a resting finish for dragging, selection, touch and reduced motion. List transitions reveal a focused control immediately, and reduced-motion views skip layout-animation measurement rather than merely making it very short.
- **Smoother start and deck opening on slow computers.** The first screen is built in short steps behind the opening scene instead of one long pause, and an opening deck arrives in parts behind the moving cover: the header, the lanes, then the tiles a dozen at a time. On a 216-card deck with the processor slowed fourfold the longest frame fell from 667 ms to under 100 ms at start, from 217 ms to under 100 ms when a deck opens, and from about 100 ms to 50 ms when a card opens. Returning to Decks no longer replays its fade-in.
- **The board is drawn before it is shown.** The opening scene lifts only over a board that has already been drawn behind it, so the first drawing of the board never shares frames with the reveal.
- **Resizing an open deck.** When the number of columns changes, tiles re-flow in the same frame instead of squeezing into strips first, and scrolling no longer restyles the whole deck at the start and end of every wheel gesture.

### Reliability

- **Markdown and concurrent writes.** Native-card edits preserve untouched bytes and line endings, Journey lesson retries handle CR-only files without duplicating entries, and duplicate legacy card numbers are reported instead of creating ambiguous cards. Windows file coordination retries transient sharing failures, preserves the original acquisition error and cleans temporary files without removing another writer's guard.
- **Desktop data boundaries.** Settings cannot replace a readable preferences file with an expanded version that is too large to load again. Blob documents no longer inherit the board's local privileges merely by sharing its origin.
- **Unfinished git merges are named.** A registry or card left with conflict markers reports its file and line range instead of a generic YAML error, and nothing is written over it. Planning history tolerates repeated observations left by a union merge.
- **Card History details.** Removing a bookmark and restoring a card from Archive or Trash appear as readable changes, and changes are attributed correctly, in History and in notifications, when cards in one event share a title.
- **Documents with repeated headings.** Ordinary documents with repeated numbered headings open and save again; the duplicate check applies only to mechanics files.
- **Smaller fixes.** A resumed draft is removed once its text is saved or reverted, Quick Capture reopens on an empty form, pasted and dropped files are not lost while the attachment list refreshes, bulk shortcuts work on Timeline, and single-key shortcuts act on the focused card.
- **Edits keep every other byte.** Saving a card's text rewrites only the changed lines, so a file with mixed line endings keeps them. A document without a first-level heading no longer gains one from its file name, and the first deck added to an empty project is written as a list. Card files, the registry and boards are flushed to disk before they replace the previous version.
- **Errors that say what happened.** A read-only folder, a file held by another program and a full disk are named as such, without system codes or absolute paths. A link to a project file is stored by its real path, so one file is not attached twice under different spellings. When part of a change is already saved, the message still says so and adds the cause.
- **Questions and import.** The member a question is addressed to is notified when it is asked, reassigned or raised, and their open questions are listed once per card. CSV import records who imported and marks owners who are not project members.
- **A card that leaves the index stays open.** An editor opened by a link, a reload or Back keeps its text and what was typed when the card's file disappears, and says that the source is missing.
- **Paths are checked by name first.** A request that names a file outside the project is refused before the file system is asked about it, so the answer no longer depends on whether such a file exists, and the directory guard no longer follows a part of a path that climbs out of its folder.

## [0.8.2] - 2026-11-14

### Cards

- **Project files in a card.** A card can link a file that already lives in the project, such as a Blender `.blend` model, without copying it. The attachments panel shows its name, size and path; **Reveal** opens the file manager at the file, and **Open** starts the default program for documents, images, 3D models and media. Executables, scripts, shortcuts and unknown types can only be revealed. Agents link files with `deckmate project attach <card> --file <path>` or the MCP `update_card` tool.
- **Editing while agents work.** Saving a card's text now checks only that card's own file, so an agent creating cards or moving decks no longer pushes an open draft into a conflict. A change to the card's own file still stops the save and keeps the draft.
- **Line breaks.** A single line break inside a paragraph is shown as a new line, as it is written.
- **Alignment.** The Add deck label and the Hero ribbon title are centred again; long Hero names wrap to a second line.

### Reliability

- **Faster stop.** The server stops in about 10 ms instead of waiting up to 3 seconds for project discovery, so the desktop shell no longer has to end it forcibly.
- **Release build.** The Windows installer is built from the desktop folder, matching the local release build.

## [0.8.1] - 2026-11-13

### Desktop shell

- **Start screen.** Project lists, theme and language controls, fonts, colors and keyboard navigation now share the board's look and behavior.
- **Shared preferences.** The selected theme and language carry between the start screen and the board and survive a restart; native menus use the same language.
- **Clearer project opening.** One “Opening project…” screen names the project throughout startup. The window appears once the page, fonts and artwork are ready; an opening failure returns to the start screen with an explanation.
- **Steadier window.** Changing language, updating project lists or returning to the start screen with Ctrl+Shift+P no longer makes the window's content jump as the native menu changes.
- **Responsive with network folders.** Folder availability checks for the menu run off the window's interface thread, so an unreachable network share cannot freeze the window. What's new opens with the current menu language.
- **Start screen recovery.** Adding a project to a full workspace (30 projects) explains how to free a place; Ctrl+1…9 or Ctrl+O while another project is opening keeps showing the new launch. Project paths can be selected and copied, and history entries without a name show the folder name.

### Performance

- **Smoother first load.** The board prepares fonts and its first screen before showing them; images are decoded before they appear, and entrance animations start without a first-frame jump. Starting on Hand, Timeline, Decisions or Vision keeps the opening screen until the section is on screen, and the project summary shows fresh figures after a reload.
- **Quieter refreshes.** Data updates preserve unchanged cards and sections, reducing redraws and keeping the board steady.
- **Loading screens.** Screens and dialogs show consistent loading feedback while content arrives; Decks has a dedicated loading table instead of briefly showing an empty project.
- **Browser checks.** Browser tests clean up their temporary profiles and build folders, including leftovers from interrupted runs, while preserving folders still used by another run.

### Interface

- **Keyboard focus.** Clicking or tapping no longer leaves a focus halo; Tab navigation keeps a visible ring. Escape closes only the top layer and returns focus to the control that opened it; in search it closes search first, even with Level open.
- **Global search.** Escape always closes search, including when filters are present; Backspace at the end of the input removes the last filter. Enter pressed before the current query's results are ready opens the first match once they arrive.
- **Layout details.** The layout divider reaches the top of its column, recent-project dates align with row buttons, and document previews show a Doc Card label. Switching language no longer shifts any board view, Vision included.
- **Empty projects.** An empty board offers **Start from template**, making it easier to set up the first decks.
- **Vision menus.** Drawing-tool popovers close again with Escape or a click outside, one layer at a time.

### Data reliability and security

- **Project templates.** Requests for the template list are rate-limited to protect the local server from bursts.
- **Write-lock recovery.** Saving on Windows retries when a previous writer's lock file disappears during a path check, avoiding spurious failed saves.
- **File watching.** If automatic file watching stops, the board shows a warning with **Refresh data** and restart guidance, including after reconnecting.

## [0.8.0] - 2026-11-13

### Agents

- **MCP server.** `deckmate mcp` serves MCP clients over standard input and output with eleven tools: `next`, `brief`, `create_cards`, `update_card`, `report`, `ask`, `question`, `answer`, `apply_decision`, `search` and the read-only `organize`. The project comes from `--data`, `DECKMATE_DATA` or the nearest project folder, and the acting member from the call, a configured default or the recognized client; `rev` rejects writes over newer edits, `create_cards` is retry-safe, and every error names its next step. `deckmate project create`, `update` and `organize` run the same operations; `skills install` registers the server where a portable launch line exists and protects differing entries and local skill edits from replacement without `--force`.
- **Questions and decisions.** `ask` writes a question on the card it concerns, with an answer target; a Task with an open question is not eligible for `next` until it is answered. `question` returns the question context for a `c-…#N` ref, `answer` records the approved answer, `next` returns a pending decision before ordinary cards with its exact target, and `apply_decision` records the incorporation once the target has been edited.
- **Board layout and `organize`.** One shared rule set now reaches the installed AGENTS.md block, the `/deckmate` skill and MCP instructions; the read-only `organize` tool and `deckmate project organize` audit placement or recommend a deck, Hero/Sub Card and rule Doc with source pointers. Install also lists possible board-rule conflicts outside its managed AGENTS.md block without changing them.
- **Skill writes through MCP or the CLI.** The `/deckmate` skill creates and changes cards with the MCP tools or `deckmate project create` / `update`; HTTP stays for operations without a tool or command, such as card text, dependencies, Hand, Runs and milestones, Journeys and boards. docs/catalog.md, docs/api.md and the READMEs now point agents at the MCP route first.

### Data reliability and security

- **Questions and decisions on every card.** Questions keep an inline addressee and optional answer target on Task, Hero and Doc cards without creating Decision Tasks. Recorded answers retain the question and its options, enter a pending-application pool and are marked applied separately; legacy answers remain applied. Guarded writes, target line pointers and activity support retrying without duplicates.
- **Coordinated writes.** Agent operations discover the running server by project, or write directly when none is running; an interprocess lock prevents writes to the same project from interleaving. Direct writes skip the project's Python board script and say so, while writes through a running board keep its normal rebuild.
- **Batched card creation.** Batched card creation sends one write request per batch, uses one interprocess lock, and refreshes the catalog index once afterward, reducing per-card requests and refreshes.
- **Safer MCP operations.** MCP `report.file` must be inside the project. Loading `.env.local` is restricted, and MCP messages have a size limit. On Windows a Job Object contains the server process; Desktop warns before updating while agents are connected.
- **Write-lock recovery.** The project write lock and its recovery guard are published complete in one atomic step, so a process paused while recovering a dead lock can no longer remove the lock of a writer that started meanwhile.

### Performance

- **Faster server start.** The server answers its first request before the project is loaded and waits for the project only where a request needs it; the SQLite index is reused when the files are unchanged, and Node's compile cache is enabled. In measurements the first response came 21–58% sooner and a cold catalog 37–41% sooner.
- **Faster MCP handshake.** `deckmate mcp` answers `initialize`, `tools/list` and `ping` without opening the project, about five times faster; the project opens on the first tool call.
- **Faster catalog reads.** Cards are parsed in one pass with bounded reads and a content-verified parse cache; a cold read of 10,000 cards dropped from 18 to 11.5 seconds with identical results.
- **Smaller first load.** Heavy screens and editors load on demand while the previous screen stays visible; the initial JavaScript is 16% smaller and the initial CSS 22% smaller.
- **Faster checks.** Browser tests reuse one browser per run with a disposable context per page, `npm run test:fast` overlaps unit tests with three browser shards on one fixture build, and CI balances its browser shards by measured time and caches Rust build output; the full local suite now finishes in minutes instead of most of an hour.
- **Immediate desktop window.** The desktop window appears at once; when the last project opens automatically, a startup screen shows while the bundled server starts in parallel.

### Interface

- **Questions panel and decisions to apply.** Questions are excluded from reading text: the open card's rail has a Questions tab with a count, and a Task awaiting an answer shows a note that opens it. **Answer** records the decision; the question-link action copies its link, and decisions show their to-apply/applied state. Card tiles also show open-question counts; the main menu's To apply item and its trigger show the pending-decision pool and count.
- **Doc word counts.** Doc tiles, the open card, Hand and Vision show a localized word count of the readable Markdown, so document sizes are comparable at a glance.
- **Card details.** Agent activity has an avatar, and the new Sub Card form has a material band.
- **Board details.** Deck tiles count tasks in review separately from open cards; the sidebar has a focus ring, and family rows show the tag icon.
- **Server-status capsule.** The server-status capsule shows connection and save states without shifting the header.
- **Keyboard hints.** Shortcut labels adapt to the platform and expose readable key names to assistive technology across the board and the editor.
- **Screen polish.** Touch targets no longer overlap in Manual zones, the Table and Focus Mode; Hand and Timeline show dates and remaining effort again, and the Hand queue and Milestone hints stay on screen; Sub Card rows, mobile menus, long document paths, CSV import and keyboard focus in Journey and the start screen were tidied.
- **Question drafts.** A typed answer or question survives a click outside the panel, and an answer is never saved to a different question after the card changes on disk.

### Desktop shell

- **MCP without a separate runtime.** `Deckmate.exe mcp` runs the bundled Node.js runtime, so Windows clients need no separate install; pass the executable's path in the client configuration.
- **Update coordination.** Before an in-app update, Desktop warns about active Desktop MCP sessions and starts no new ones during installation; continuing can interrupt them. Direct Node sessions and a manual portable replacement are not covered.
- **Process cleanup.** Windows starts the server, the project initializer and the Desktop MCP child inside a Job Object before execution, so their process trees close with the shell.

### Documentation

- **MCP guide.** docs/mcp.md describes the `deckmate mcp` server for MCP clients: connecting through `skills install` or a manual launch line (including `Deckmate.exe mcp` and `--check`), how the project and the acting member are found, the eleven tools with their parameters and response shapes, rev guards, retry-safe creation, error `next` steps, response limits, and the matching `deckmate project` commands.
- **Board and data guides.** The catalog contract describes the question and decision format with its write actions, the API reference lists those actions and the CLI question commands, the UI map and design notes cover the Questions panel and the to-apply pool, and the README screenshots are refreshed.

## [0.7.1] - 2026-11-11

### Agents

- **Board rules in the project.** `deckmate skills install` adds a marked block to the project's `AGENTS.md`: the commands for taking and handing in a card, one way to create cards through the running board with a ready request, and when to open the skill. Text outside the markers is never touched; a repeated install rewrites only its own block, and `skills status` reports its state.
- **One way to create cards.** The skill no longer suggests writing card files by hand: cards are created and changed through the running board, and the rules say what to do when no board answers.

### Desktop

- **Documented port.** Desktop serves the open project on port 4317 first, its last port second and any free port last, so an agent or script that follows the documentation finds the board. A shell that used another port moves once; the theme, panel width and acting member kept in the board's browser storage start afresh.

## [0.7.0] - 2026-11-11

### Interface

- **Card tiles.** The row of small icons in the tile body is gone. The bottom band keeps one height on every tile — 24 px for a Task, 29 px for a Hero with its step strip — and the owner's medallion no longer grows it: Effort sits on the left as a kettlebell mark with a bold number (a Hero counts its Sub Cards), Priority on the right as chevrons by level, now on Hero too, and a click on either opens Quick Settings at its own tab. The face names no workflow state — the band and the accessible name do; only blockers and a Doc's open questions keep a quiet line, dates stay in the open card and the Overdue word in the tile's accessible name — and a Hand slot keeps its fan of three cards with the slot number. A started Task turns its band to steel blue and a Task in review to amethyst — on the tile, in Hand, in Vision and on the open card; on the tile the review band also wears a holographic foil of small eyes that lights up under the pointer — a Doc's text fades out instead of being cut, people wear initials in their avatar, and the small selection checkbox appears on hover, dimmed on the other tiles while a selection runs. A Sub Card still carries its Hero's name on a gold strip; glare, the holographic finish of an accepted Hero and the done medallion are unchanged.
- **Open cards.** The card id chip answers "Copied", and Journey and Edit sit in one row with it beside the text. The material band shows Effort, the owner and Priority — Sub Card progress for a Hero, the word count for a Doc — and a Hero's header carries its Sub Cards chip. The Hand button names who holds the card and in which slot: a click opens that Hand, Ctrl+click or H adds the card to your Hand or removes it. The Connections section is gone: tags lie on the card as they are, and their editing — together with Run, Milestone, the due date and Hand slots — lives in Properties, while dependencies and links to the card keep their panels. Open questions appear once as a quiet list, and on narrow screens the card and editor take priority over the deck shelf.
- **Hero and Sub Cards panel.** The Hero and its Sub Cards use one row design with the material stripe on the left and state, blockers and due dates on the right; the rows now carry their tags, and a Sub Card bound by a Journey no longer shows an inactive detach button. Search and list actions sit beside the heading.
- **Tags.** One marker travels with a tag: its emoji or icon stands before the card title, its colors share a single dot beside the tile face with a tooltip naming every tag, and the "+N" chip opens the remaining tags as a menu. Properties pick tags from one search — selected names first, each with its card count — and Configure tags edits the look. Search suggests tags as you type and lifts the ones that matched; the deck tags panel pairs Show with Select, keeps the All/Any modes and per-tag counters, adds a reset and lists the pick among the deck's removable filters; the tag order in Ordering is named "By first tag"; and deck automation picks its auto-tag from the same list, or takes a new name, with the draft kept when the window closes.
- **Light theme.** Softer tinted backgrounds, clearer text and more consistent panels and fields make the board easier to read.
- **Hover feedback.** Moving quickly between buttons, tabs and action rails no longer leaves flashing or lingering highlights; controls keep their size.
- **Notifications.** A bell opens notifications on demand, with a member selector and a scrollable list, instead of stacks permanently covering the board.
- **Quick capture.** New Tasks go to the configured Inbox regardless of the deck's name. If none is assigned, choose an existing Task or Mixed deck in the capture form.
- **Hand.** Section tabs sit above the cards. The Done pile expands into a list and shows the current week's count and effort; cards can be removed from focus slots or the reserve directly.
- **Timeline.** A compact header and expandable details and statistics leave more room for cards; the calendar opens from the local toolbar.
- **Vision.** Explicit 100% and fit-selection controls make navigation clearer, and the canvas follows the interface language when first opened and reopened.
- **Shared marks.** The kettlebell of Effort and the chevrons of Priority are one pair on every screen — tiles, the open card, the new-card form, Hand, search, Vision, Quick Settings and bulk actions — and the divider that widens the card column keeps its place beside the panel while the deck scrolls.

### People and agents

- **Agent queue.** `project next` selects only executable Tasks from the member's Hand, skipping review, accepted, cancelled, blocked and stale work as well as Hero and Doc cards. It returns `card: null` when none qualify.
- **Independent acceptance.** The server rejects a known agent accepting its own card or work it previously reported. An independent reviewer can accept another member's work; people can still accept their own cards, subject to the deck's Guardian rules.
- **Questions.** `project ask` returns warnings even on an unchanged retry: a question does not automatically block the source Task. Without a rule Doc, a supported native card keeps the question in its own text, with an explicit warning that no Decision Task was created and that `--to`, if supplied, was not used.

### Agent skill

- **Cases first.** The skill routes from a situation to one short scenario: starting a project for a genre and engine, cutting a feature into cards, planning a milestone and Run, taking a card through work and review, asking a blocking question, keeping a design document in cards, running a Journey, and handling playtest feedback and bugs.
- **One reference per fact.** `references/cli.md` lists every `deckmate project` command with its output fields and errors, `references/cards.md` describes Task, Hero and Doc files, and `references/api.md` keeps only what the CLI cannot do.
- **Genres and engines.** Each genre names a first playable and the cheapest test for it; each engine explains how to verify a card before review.
- **Checked structure.** A test keeps links, anchors and command names in the skill in step with the CLI.

### Data reliability

- **Text edits.** Editing legacy cards handles CR-only files and preserves BOM and untouched line endings, including unchanged prefixes and suffixes in mixed-line-ending bodies. Title-only edits in the card editor also keep leading body blank lines and original CRLF line endings.
- **Recorded decisions.** Question links and answers preserve surrounding text in files with BOM, CR or mixed line endings; report headings remain boundaries of question sections.
- **Run carry-over.** Cancelled Tasks (`wont-do`) stay out of the next Run when finishing manually or advancing a schedule; they are not marked accepted.

### Windows desktop

- **File drops.** Files dragged from Windows reach the board's file-drop controls again.
- **Links.** HTTP(S) links that request a new window open in the browser, including local document and card-reference links.
- **Window recovery.** Restoring the window checks that its title bar is on a connected monitor, so an off-screen title bar no longer leaves the window out of reach.

### Cleanup

- **Launch scripts.** Removed the old PowerShell/VBS launch and shortcut-installation scripts; Desktop and the `deckmate` CLI remain the entry points.
- **Release checks.** Browser tests run on Windows with Edge, the engine of the desktop app, and a fixture gets a longer first load on slow runners; unit tests still run on Ubuntu and Windows.

## [0.6.0] - 2026-11-10

### Added

- **Deckmate Desktop.** The Windows app now uses Tauri 2; its installer is about 32 MB instead of 121 MB. The installer automatically removes the old Electron installation while keeping `%APPDATA%\Deckmate`, including settings, recent projects and language.
- **Updates.** Installed Desktop downloads updates in the background and verifies their update signature; you can install later or skip a version. The portable build only notifies you and offers the download page.
- **What's new.** A window shows the changes after an update; you can also open it from Help.
- **Workspace.** Pin, remove and reorder projects on the start screen or in the board's side panel; Ctrl+1–9 opens the first nine. The side panel shows shortcut labels and project initials; Ctrl+Shift+P opens the start screen.
- **Deck covers.** Six new covers: Characters, Levels, Story, Agents, Releases and Ideas.
- **Unsaved work.** Desktop warns before closing, switching projects or installing an update if you have unsaved changes. Windows shows why Deckmate is blocking shutdown so you can cancel it and save.
- **Third-party licenses.** Desktop includes licenses for Node.js, Rust dependencies and WebView2 in `THIRD-PARTY-NOTICES.txt` next to the app.
- **Spaces.** Delete a space with no decks from its header.

### Changed

- **Start screen.** Navigate project lists with the keyboard; workspace projects no longer repeat under Recent. The start screen, menus and dialogs use clearer wording, including that Create project makes a sample project.
- **Refreshed look.** Controls, chips, tabs and panels have sharper, flatter shapes instead of pill shapes; the server status badge remains a capsule.
- **Card proportions.** On larger screens, the open-card column is wider and fills the available height, with larger reading text; covers on the open-deck shelf are larger.
- **Card state row.** Four buttons (`▷ [!] [?] ✓`) use their fill to show work, blockers, review and acceptance without a separate state label; `[!]` opens dependencies. `[?]` submits for review or, in Review, offers Accept review and Request changes; requesting changes requires a reason and returns the card to Not started.
- **Card sections.** Properties, Sub Cards, Dependencies, Attachments and History open in a column beside the card's icon rail, over the deck.
- **Card filters.** In All cards and open decks, one row shows the count, removable filters and Clear all. The In progress and In review figures in the project pulse open filtered All cards; Back and Forward restore the view.
- **Smoother board.** Opening and closing decks and cards, moving between cards and hovering tiles do much less work per frame, and these transitions no longer shift the layout. The deck gallery has refreshed hover and focus feedback and a cleaner opening transition; Hand reordering is steadier, and opening or closing a deck no longer shows an unwanted tooltip or focus ring.
- **Installer.** The installer and the Windows app list show the publisher, homepage and license. Deleting app data when you uninstall now also removes `%APPDATA%\Deckmate`. The bundled server is smaller.
- **Agent skill.** The `/deckmate` skill's commands, states and references match the CLI, and the HTTP actions it relies on ship inside the skill, so agents no longer need files from the Deckmate repository. Its project profile also supports software, and the documentation walks through an agent's work from picking a card to review.
- **Release checks.** Releases are prepared as drafts, the update signature is checked before publication, and the update manifest is uploaded last. `npm run desktop:updater-e2e` checks updates end to end, and screenshot capture has timeouts. CI runs browser tests in three parallel shards on Ubuntu and Windows, and a release tag publishes only a commit with green CI instead of running the tests again.
- **Dependency blocking.** Only an existing, active, unfinished prerequisite blocks a card; archived, deleted and missing prerequisites do not. The board, agent briefs and activity history use the same rule.
- **CLI options.** Commands now reject options that do not apply to them and suggest the available options. `--help` works across commands and subcommands; each `project` command has an example.
- **Skill installation.** `deckmate skills install` now refuses to replace locally changed or added files without `--force`; move your changes out first if you want to keep them.
- **README links.** Documentation links and images work from the npm package page.

### Fixed

- **Long paths.** Projects in Windows folders with paths longer than 260 characters can be opened and created.
- **Page recovery.** A page that keeps crashing no longer reloads endlessly: choose Reload or Start screen. A page that stops responding offers Reload or Wait.
- **Board preferences.** Saved card drafts and board preferences remain available after a restart or project switch when the saved local port is free.
- **Desktop settings.** A setting that could not be saved no longer looks applied, and a damaged `desktop.json` is kept as a dated copy before the defaults are used.
- **Drive roots.** A project at the root of a drive is named after the drive instead of showing an empty name.
- **Agent briefs.** Answers recorded under an English `## Decided` heading now appear in `deckmate project brief`.
- **Attachments.** A failed check after publishing the attachment registry no longer deletes the uploaded file. The attachments panel refreshes when another tab or agent changes attachments.
- **Partial saves.** A conflict after an earlier save step now warns that some changes were saved instead of reporting a simple failure; internal conflict codes are hidden.
- **Card state retries.** Repeating a state change completes unfinished Owner, Hand and acceptance-date steps; repeating start does not move a card already in Hand.
- **Review feedback.** Return reasons are recorded even for cards without a deck, and `deckmate project brief` shows agents the latest recorded return feedback.
- **Review shortcuts.** Space and W open review choices rather than accidentally accepting a card in Review.
- **Card refresh.** Ordinary card switches no longer flash a loading label, and short Quick Settings saves no longer flash the card's controls.
- **Manifest writes.** The manifest uses the same guarded writer as cards. Deck, space and Track forms detect changes made since opening and keep the entered values on conflict.
- **Dependencies.** The dependency graph is reread before saving, so a cycle introduced during the request is rejected.
- **CSV import.** Tags are saved in batches, and a repeated import completes missing tags on matching cards.
- **Journey saves.** An operation journal lets a later write targeting the Journey resume an interrupted save. A conflicting external edit names the file; the API can abandon the unfinished operation without rolling back files.
- **Tabs and Vision.** Switching tabs keeps the selected deck, search and Ordering; clicking the active tab no longer closes the deck. Vision refreshes card references and selection properties after edits.
- **Interface text.** Connection errors follow the interface language, Hand keeps its name in Russian, and card tiles no longer show a native title tooltip on hover.
- **Steadier layout.** Rapid filtering no longer duplicates cards; table rows stay together, Quick Settings menus no longer jump or clip, and save-status labels no longer overlap.
- **First load.** The light theme no longer flashes before the saved theme, and the header no longer shifts on first load.
- **Desktop shortcuts.** Menu shortcuts work with focus in the page: Ctrl+Shift+P, Ctrl+O, Ctrl+1–9, Ctrl+R, Ctrl+Q and F11.
- **Desktop reliability.** Update cleanup leaves unrelated folders alone; a stuck project creation times out and can be cancelled by quitting; if the server port is taken, Desktop retries on another port.

### Removed

- Removed: deck piles; all decks are shown on the Decks home screen; existing `piled` keys are ignored.

## [0.5.0] - 2026-11-09

### Added

- **Spaces.** Reorder spaces with Move up and Move down in the space header or the Position field in space settings.
- **Hero done by hand.** A Hero without Task Sub Cards can be marked done and unmarked; with Task Sub Cards it is done once they are all accepted, and the server rejects a manual mark.

### Changed

- **Doc Cards.** A Doc tile reads as a page: copper band with the notebook icon and word count, a chapter mark and the start of the text on its face; the open Doc card uses the same copper.
- **Decks.** Hero Cards come first when a deck is grouped by priority or state.
- **Accepted Hero.** The band keeps the working Hero's gold metal and ribbon; the holographic finish stays on the face and rim.

### Fixed

- The Hero strip on Sub Card tiles starts level with the card title.
- The open editor no longer jumps while a card is dragged between lanes.
- Browser tests wait up to 45 s for headless Chrome on CI instead of about 10 s.

## [0.4.0] - 2026-11-09

### Added

- **Templates in Russian.** Bundled Journey and project templates carry Russian titles and descriptions (`locales.ru` in the template header); the pickers show them in the Russian interface, and importing into a Russian-format project names the Journey in Russian.
- **Accepted Hero foil.** An accepted Hero tile carries a holographic foil and an iridescent rim that follow the pointer; with reduced motion or touch it stays still.
- **Attachments.** Deleting an attachment that is inserted in the card text offers to remove its links as well.
- **Task to Hero.** Dropping a top-level Task without Sub Cards into an Asset deck asks whether to make it a Hero; the server's `promote-parent` accepts an empty Sub Card list for this.

### Changed

- **Decks home.** The document and card counts moved from a footer under the decks to a quiet line under the project name; source warnings open from that line.
- **Hero family.** Doc Sub Cards show in the Hero's family; progress and the finished family count Task Sub Cards only. The Sub Cards panel counts and marks Sub Cards without a deck.
- **Cards.** Tiles tilt up to 8°. A Hero tile's Sub Card progress is a quiet line whose steps are sized by each Sub Card's effort.

### Fixed

- The open Hero card's band again uses the Hero gold for its owner medallion and labels, and an accepted Hero band its accepted metal (regressed in 0.3.0).
- An image in card text whose file is gone shows a "file not found" chip instead of a broken image; pasted images use the same link format as the insert menu.
- Native select lists are readable in the dark theme, and the Sub Card composer's deck picker shows one focus frame.
- `npm run dev` proxies only `/api/` and `/r/` to the server, so the dev board loads again.
- Notification state keeps a member whose id is `constructor` in the file instead of on `Object.prototype`; Journey templates are read only inside the project folder.
- Steadier browser tests on CI (reduced motion on Windows runners, toast animation timing) and test helpers that pass data as arguments instead of building code strings.

## [0.3.0] - 2026-11-09

### Added

- **Desktop projects.** Switch directly to another recent project from the board's project menu.
- **Development.** `npm run dev` runs the watched server and Vite with hot reload.
- **Attachments.** Insert an attachment into card text from the editor, or copy its Markdown link from the attachments panel.

### Changed

- **Inbox and Sub Cards.** A Task or Mixed deck can be designated as Inbox for compatible cards created without a chosen deck; otherwise cards remain Unassigned. Sub Cards can belong to working decks independently of their Hero.
- **Journeys.** Hero cards show compact step mini-cards and a Journey menu; opening a step shows its Sub Card in the Sub Cards tab, with Esc returning to the Hero. The Sub Card displays a step note.
- **Cards and materials.** Open-card properties offer quick settings and clickable tag chips; the card number moves to the footer. Metallic cards gain cursor lighting and tilt.
- **Card attachments.** Card covers were removed; legacy cover entries remain preserved. Deck and planning covers are unaffected.

### Fixed

- Improved narrow layouts, contrast, focus and scrolling, and refined Russian interface wording; added tests for these flows and accessibility.

## [0.2.0] - 2026-11-08

### Added

- **Deckmate Desktop.** An Electron shell for Windows in `desktop/`: launches from an icon, opens a start screen with Open folder, Create project and recent projects, and reopens the last project on launch. It runs the same local server on a free port inside the app, remembers zoom (Ctrl+wheel, Ctrl+=/−/0) and window size, and has an EN/RU menu. It builds as a portable folder and an unsigned NSIS installer.
- **Clean shutdown.** The server stops cleanly on a `shutdown` message from the desktop shell.

### Changed

- **README.** Leads with the desktop flow (Quick start: Desktop, then CLI) and has a Start screen section with a screenshot.
- **Social preview.** Mentions the desktop app.

## [0.1.0] - 2026-11-07

First public release.

### Added

- **Board over Markdown.** Project files are the source of truth; a rebuildable SQLite index, file watching and block edits that preserve untouched bytes, BOM and line endings. Stale writes are rejected by hash instead of overwriting.
- **Decks and cards.** Spaces, typed decks with covers, Task/Hero/Doc cards, Sub Card families, owners, effort, priority, dependencies, tags, deck summaries, ordering and zones, bulk actions, CSV import and export.
- **Project pulse.** The Decks home screen shows work in progress, the review queue, accepted tasks over 14 days, current Run progress and cards without a deck, with direct links to the relevant views.
- **Manual deck piles.** Keep active decks on the shelf and move others into a pile within their space. Search by deck name also finds piled decks.
- **Planning.** Per-member Hands with seven focus slots, an ordered reserve and a weekly done pile; Runs and Milestones on a Timeline with carry-over, burndown and velocity; Quick Settings for owner, Run, Milestone, effort and priority.
- **Journeys.** Reusable step templates with instructions for people or agents, dependencies, lessons and metrics; 42 built-in templates, from bug fixes and playtests to genre-specific production.
- **Starter templates.** Starters for games (Action, Adventure, Platformer, Puzzle, Roguelike, RPG, Simulation, Sports, Strategy and Survival) and software (pet projects, web apps and libraries) on the Games and Software shelves of **Start from template**, with decks, Journeys and optional example Heroes.
- **Vision.** Excalidraw boards with live card and progress nodes, images, attachments and Markdown document previews.
- **Search and flow.** Global search with filters, keyboard shortcuts for every common action, activity history, watching and due-date notifications.
- **Agents.** `deckmate project` gives compact JSON for the next card, a card brief, questions and reports without a running server; the `/deckmate` skill in the open Agent Skills format installs with `deckmate skills install`; `deckmate agents run` prepares assignments for configured launchers.
- **Two languages.** The interface is English with Russian in the app menu; the file format reads English and Russian words and writes the project's own.
- **Install and run.** `npx deckmate` with `init` for a demo studio, `--data`, `--port`, `--read-only` and `--no-open`; a Docker image; CI on Ubuntu and Windows; release automation for GitHub Releases, GHCR and npm.
- **Docker runtime.** The image uses Node 26 on Debian Bookworm Slim and includes a `HEALTHCHECK`.
- **Genre guides.** The `/deckmate` skill adds guides for action, adventure, puzzle, roguelike, simulation, sports, strategy and survival.
- **Support guide.** [SUPPORT.md](SUPPORT.md) routes questions, bug reports and vulnerability disclosures.

### Changed

- **Deck covers.** Compact 132×180 covers with saved image cropping, task progress, soft hover lighting and a distinct current-deck contour; mouse and keyboard reordering share the shelf.
- **Documentation.** English and Russian READMEs describe the current Decks screen and use refreshed screenshots captured from a real demo project. Security and API documentation describe the default loopback binding and Docker's host-loopback port mapping accurately. Local project data and release-working notes are excluded from Git staging and Docker build context; asset origins and CLA storage setup are documented.
- **Security hardening.** The server accepts IPv6 loopback `[::1]` in the `Host` header, and unexpected 500 responses use generic error text instead of raw internal messages.
- **CodeQL.** Static analysis now covers Python alongside JavaScript and TypeScript.
- **Social preview.** Text stays readable at chat-thumbnail size and shows one complete row of real demo cards; screenshot capture records the client build hash and checks the preview upload-size limit.
- **Demo studio.** The sample Run belongs to a recurring schedule, and initial task transitions are recorded in the activity journal so the project pulse shows its current Run, acceptances and review age.

### Fixed

- Opening a Run from Hand or the project pulse selects that Run on the Timeline.
- Saving a Journey template uses the shared guarded writer and rejects symlink/junction ancestors, including a directory replaced before publication.
- Empty-deck guidance aligns with the first action-rail button, including narrow layouts.
- Source Sans 3's license notice includes the Adobe copyright embedded in the shipped fonts.
- The initial HTML language matches the default English interface.
- Browser capture sends the native Enter activation event, so keyboard navigation can be verified reliably.
- CI normalizes Windows temporary-directory aliases, waits for the WebSocket client's close event during shutdown tests, and grants CodeQL access to workflow-run metadata.
- The app refuses to be framed by other sites (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), so a hostile page cannot steer clicks in the local interface.
- The catalog scan no longer follows a linked `docs`, `features` or `tasks` folder out of the project, warns about the skipped folder and reads every Markdown file through the guarded reader.
- Agent launchers are argument lists (`run: [executable, ...args]`) started without a shell, so a folder name cannot run shell commands. On Windows, npm `.cmd` shims start through `cmd.exe` with quoted arguments, and values containing `%`, `!`, `"` or line breaks are refused for them; a bare executable is looked up in `PATH` only; a shell string needs an explicit `shell: true` and receives the paths in `DECKMATE_PROMPT` and `DECKMATE_CWD`.
- Manifest writes patch only the changed values and keep comments and hand-written YAML; a stale Journey step removal or card import fails before writing anything.
- A WebSocket upgrade with an unparsable URL no longer crashes the server, and filesystem errors no longer put absolute paths into API replies.
- `deckmate agents run` refuses to overwrite an edited assignment in the same `--out` folder, and `rebuild-board.py` keeps the BOM and CRLF line endings of the files it rewrites.
- Card history keeps loaded pages and the scroll position across refreshes, and pasting several images keeps every link.
- The Russian interface no longer shows leftover English labels in card screens, the Sub Card composer or screen-reader labels.
- Status colors and Journey buttons reach 4.5:1 contrast in both themes, and the deck table fits phone widths without horizontal scrolling.
- Third-party notices: `dist/client/third-party-licenses.md` now carries full license texts for bundled packages that ship no license file and for code embedded in prebuilt packages (Chevrotain, Langium, the vscode-languageserver libraries and lodash-es inside `@mermaid-js/parser`, js-yaml inside `mermaid`); the build fails on an empty section or on undeclared embedded code.
- Source-checkout instructions also open the demo, and the `/deckmate` analyze and audit workflows move new cards to `discussing` after creating them.

[Unreleased]: https://github.com/pierkulakov/deckmate/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/pierkulakov/deckmate/compare/v0.8.2...v1.0.0
[0.8.2]: https://github.com/pierkulakov/deckmate/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/pierkulakov/deckmate/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/pierkulakov/deckmate/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/pierkulakov/deckmate/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/pierkulakov/deckmate/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/pierkulakov/deckmate/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/pierkulakov/deckmate/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/pierkulakov/deckmate/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/pierkulakov/deckmate/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/pierkulakov/deckmate/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/pierkulakov/deckmate/releases/tag/v0.1.0
