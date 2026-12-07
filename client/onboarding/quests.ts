import { Bot, Compass, Footprints, SlidersHorizontal, Users } from 'lucide-react';
import type { CardState } from '../../src/format-vocabulary.ts';
import type { CatalogView } from '../../src/catalog-contracts.ts';
import { defineText } from '../i18n.ts';
import { formatShortcut } from '../shortcut-format.ts';
import { changedCards, hasSearchFilter, ownerOf, stateOf, type CardChange } from './catalog-facts.ts';
import type { Chapter } from './model.ts';
import type { OnboardingSignal } from './signals.ts';

// The Level panel registry (2026-11-05): five chapters, and every quest pays out exactly on the real action it
// teaches. A rule reads only the signal and the catalog-facts helpers, so no quest knows which button did the change.

export const questText = defineText({
  firstMovesTitle: 'First moves',
  openDeckTitle: 'Open a deck',
  openDeckBody: 'On the `Decks` tab, open a deck to see its cards.',
  // 2026-11-11: an empty project has no cover to click, so the quest first teaches an action that exists there.
  openDeckNoDecksBody: 'On the `Decks` tab, press `Create space` and add a deck to it — or start from a ready template.',
  handAddTitle: 'Put a card in your Hand',
  handAddBody: 'A Hand is a personal queue, apart from Owner. Tick a card on `Decks`, press `Hand` in the bar that appears and pick whose Hand — or drag the card onto the `Add to hand` tab.',
  // 2026-12-07: a Hand belongs to a member, so a project without members first needs someone to own one.
  handAddNoMembersBody: 'A Hand belongs to a team member, and this project has none yet. Open the main menu (the Deckmate mark), press `Members…` and add yourself — then tick a card on `Decks` and press `Hand`.',
  visitHandTitle: 'Visit your Hand',
  visitHandBody: 'The `Hand` tab is your personal queue: the cards you mean to do next, in your order.',
  startCardTitle: 'Start a card',
  startCardBody: 'Open a card from your `Hand` and press `Start work`. The card moves to Started — work has begun.',
  finishCardTitle: 'Finish a card',
  finishCardBody: 'Close what is done: press `Accept card` on a card in `Hand`, and it leaves the queue for the done pile.',
  workingTogetherTitle: 'Working together',
  assignOwnerTitle: 'Assign an owner',
  assignOwnerBody: 'Someone must answer for every card. Open one, press `Pick` by `Owner` and choose a member.',
  setPriorityTitle: 'Set a priority',
  setPriorityBody: 'Priority shows what comes first. Open a card and pick `High`, `Medium` or `Low` under `Priority`.',
  setEffortTitle: 'Estimate the effort',
  setEffortBody: 'Effort makes the load visible. Open a card and press a number under `Effort` — a rough guess is fine.',
  blockCardTitle: 'Make a card wait',
  blockCardBody: 'Open a card, then `Hero and Sub Cards` → `Dependencies` → `Add card` and pick what it waits on. It stays blocked until that card is done.',
  unblockCardTitle: 'Unblock a card',
  unblockCardBody: 'Two ways out: accept the card others wait on, or open `Dependencies` and remove the waiting. Then the card can move.',
  requestReviewTitle: 'Send work to review',
  requestReviewBody: 'Finished work goes to review. In `Hand`, press `Submit for review` on a card you have started.',
  resolveReviewTitle: 'Resolve a review',
  resolveReviewBody: 'A card in review needs a verdict: `Accept card`, or return it — Deckmate will ask for a reason, and the reason teaches.',
  makeItYoursTitle: 'Make it yours',
  pickPreferenceTitle: 'Set theme or language',
  pickPreferenceBody: 'Change the theme with the sun or moon button in the top bar; on a phone it sits in the main menu (the Deckmate mark), which also chooses the language.',
  activityFeedTitle: 'Open the activity feed',
  activityFeedBody: 'Every change in a deck lands in one log. Open a deck and press `Activity` on its left rail.',
  meetTeamTitle: 'Meet the team',
  meetTeamBody: 'People and agents sit in one registry. Open the main menu (the Deckmate mark) and press `Members…`.',
  attachFileTitle: 'Attach a file',
  attachFileBody: 'A picture or a PDF lives on the card itself. Open a card, press the `Attachments` paperclip, then drop the file or browse.',
  shapeProjectTitle: 'Shape the project',
  startTemplateTitle: 'Start from a template',
  startTemplateBody: 'Ready templates for games and software: in the main menu (the Deckmate mark) press `Start from template…`, pick one and `Apply`.',
  runJourneyTitle: 'Run a Journey',
  runJourneyBody: 'A Journey builds the plan for you. Open a `Hero` card, open its actions menu and choose `Apply Journey to Hero Card`. Create the step cards — the steps become its Sub Cards.',
  visionCardTitle: 'Put a card on Vision',
  visionCardBody: 'Vision is a free board for thinking. On the `Vision` tab, find a card with `Find a card…` and click it: the node stays linked to the real card.',
  filterSearchTitle: 'Search with filters',
  filterSearchBody: 'The `Search cards…` field speaks filters: `#tag`, `@owner`, `state:…`. Type one and watch the list narrow.',
  shortcutsTitle: 'See the shortcuts',
  shortcutsBody: `Press ${formatShortcut({ key: '?' }, 'unknown', 'en').name.toLowerCase()} for every shortcut of the current screen. The keyboard button in the top bar does the same.`,
  agentsTitle: 'Agents on the team',
  addAgentTitle: 'Add an agent',
  addAgentBody: 'Agents are team members too. In `Members…` press `Add member` and set the kind to `Agent`.',
  installSkillTitle: 'Install the agent skill',
  installSkillBody: 'Run `npx deckmate skills install` in the project folder: Claude Code and Codex get the `/deckmate` skill and see the whole board.',
  agentOwnerTitle: 'Hand a card to an agent',
  agentOwnerBody: 'Set the card’s `Owner` to an agent, then add the card to its `Hand` using the selection bar. Owner is responsibility; Hand is the queue. Neither action starts the agent.',
  agentReportTitle: 'Get an agent report',
  agentReportBody: 'Check `npx deckmate project next <agent>` for an answered decision awaiting application or the next available card. This does not start a model. Launch an external agent session separately and ask it to follow `/deckmate`: do the work, record a report and send the card to review.',
  agentReviewTitle: 'Review an agent',
  agentReviewBody: 'An agent never accepts its own work. Read the report on the card, then accept it or return it with what to fix.',
  answerQuestionTitle: 'Answer an open question',
  answerQuestionBody: 'A Doc can ask. Find its open questions and press `Answer` to record the answer in the resolved list.',
}, {
  firstMovesTitle: 'Первые шаги',
  openDeckTitle: 'Откройте колоду',
  openDeckBody: 'На вкладке `Decks` откройте колоду, чтобы увидеть её карточки.',
  openDeckNoDecksBody: 'На вкладке `Decks` нажмите `Создать пространство` и добавьте в него колоду — или начните с готового шаблона.',
  handAddTitle: 'Положите карточку в Hand',
  handAddBody: 'Hand — личная очередь, отдельная от исполнителя. Отметьте карточку на `Decks`, нажмите `Hand` в появившейся полосе и выберите, чей это Hand, — или перетащите карточку на ярлык `Добавить в Hand`.',
  handAddNoMembersBody: 'Hand принадлежит участнику команды, а в этом проекте участников пока нет. Откройте главное меню (значок Deckmate), нажмите `Участники…` и добавьте себя — затем отметьте карточку на `Decks` и нажмите `Hand`.',
  visitHandTitle: 'Загляните в Hand',
  visitHandBody: 'Вкладка `Hand` — ваша личная очередь: карточки, за которые вы возьмётесь, в вашем порядке.',
  startCardTitle: 'Возьмитесь за карточку',
  startCardBody: 'Откройте карточку из `Hand` и нажмите `Начать работу` — карточка перейдёт в состояние «В работе».',
  finishCardTitle: 'Закройте карточку',
  finishCardBody: 'Закройте выполненное: нажмите `Принять карточку` на карточке в `Hand` — она уйдёт из очереди в стопку принятых.',
  workingTogetherTitle: 'Работа вместе',
  assignOwnerTitle: 'Назначьте исполнителя',
  assignOwnerBody: 'За каждую карточку кто-то отвечает. Откройте карточку, нажмите `Выбрать` у поля `Исполнитель` и выберите участника.',
  setPriorityTitle: 'Поставьте приоритет',
  setPriorityBody: 'Приоритет показывает, что делать первым. Откройте карточку и выберите `Высокий`, `Средний` или `Низкий` в поле `Приоритет`.',
  setEffortTitle: 'Оцените трудоёмкость',
  setEffortBody: 'Оценка показывает нагрузку. Откройте карточку и нажмите число в поле `Оценка` — примерная оценка тоже годится.',
  blockCardTitle: 'Поставьте карточку на ожидание',
  blockCardBody: 'Откройте карточку, затем `Hero и Sub Cards` → `Зависимости` → `Добавить карточку` и выберите, чего она ждёт. Карточка заблокирована, пока та не закрыта.',
  unblockCardTitle: 'Снимите ожидание',
  unblockCardBody: 'Два выхода: принять карточку, которой ждут, или открыть `Зависимости` и убрать ожидание. После этого карточка снова движется.',
  requestReviewTitle: 'Отправьте на приёмку',
  requestReviewBody: 'Выполненная работа уходит на приёмку. В `Hand` нажмите `Отправить на приёмку` на карточке, которую делаете.',
  resolveReviewTitle: 'Разберите приёмку',
  resolveReviewBody: 'Карточке в приёмке нужно решение: `Принять карточку` или вернуть — Deckmate спросит причину, и причина многому учит.',
  makeItYoursTitle: 'Под себя',
  pickPreferenceTitle: 'Смените тему или язык',
  pickPreferenceBody: 'Смените тему кнопкой солнца или луны в верхней панели; на телефоне она в главном меню (значок Deckmate) — там же выбирается язык.',
  activityFeedTitle: 'Откройте ленту событий',
  activityFeedBody: 'Каждое изменение в колоде попадает в один журнал. Откройте колоду и нажмите `Активность` на её левой панели.',
  meetTeamTitle: 'Познакомьтесь с командой',
  meetTeamBody: 'Люди и агенты сидят в одном реестре. Откройте главное меню (значок Deckmate) и нажмите `Участники…`.',
  attachFileTitle: 'Приложите файл',
  attachFileBody: 'Картинка или PDF живут на самой карточке. Откройте карточку, нажмите скрепку `Вложения` и перетащите файл или выберите его.',
  shapeProjectTitle: 'Устройство проекта',
  startTemplateTitle: 'Начните с шаблона',
  startTemplateBody: 'Готовые шаблоны для игр и софта: в главном меню (значок Deckmate) нажмите `Начать с шаблона…`, выберите шаблон и `Применить`.',
  runJourneyTitle: 'Запустите Journey',
  runJourneyBody: 'Откройте карточку `Hero`, в меню действий карточки выберите `Применить Journey к Hero Card` и создайте карточки шагов — они станут её Sub Cards.',
  visionCardTitle: 'Положите карточку на Vision',
  visionCardBody: 'Vision — свободная доска для мыслей. На вкладке `Vision` найдите карточку через `Найти карточку…` и щёлкните по ней: узел останется связан с карточкой.',
  filterSearchTitle: 'Поищите с фильтрами',
  filterSearchBody: 'Поле `Поиск карточек…` понимает фильтры: `#тег`, `@исполнитель`, `state:…`. Наберите один — и список сузится.',
  shortcutsTitle: 'Откройте сочетания клавиш',
  shortcutsBody: `Нажмите ${formatShortcut({ key: '?' }, 'unknown', 'ru').name.toLowerCase()} — и увидите все сочетания текущего экрана. Кнопка клавиатуры в верхней панели делает то же самое.`,
  agentsTitle: 'Агенты в команде',
  addAgentTitle: 'Добавьте агента',
  addAgentBody: 'Агенты — тоже участники команды. В `Участники…` нажмите `Добавить участника` и поставьте вид `Агент`.',
  installSkillTitle: 'Поставьте навык агенту',
  installSkillBody: 'Запустите `npx deckmate skills install` в папке проекта: Claude Code и Codex получат навык `/deckmate` и увидят всю доску.',
  agentOwnerTitle: 'Отдайте карточку агенту',
  agentOwnerBody: 'Назначьте в поле `Исполнитель` агента, затем через полосу выделения добавьте карточку в его `Hand`. Исполнитель — ответственность, Hand — очередь. Ни одно из этих действий не запускает агента.',
  agentReportTitle: 'Получите отчёт агента',
  agentReportBody: 'Проверьте командой `npx deckmate project next <агент>` ответ, ожидающий применения, или следующую доступную карточку. Команда не запускает модель. Отдельно запустите внешнюю сессию агента и попросите следовать `/deckmate`: выполнить работу, записать отчёт и передать карточку на приёмку.',
  agentReviewTitle: 'Разберите работу агента',
  agentReviewBody: 'Агент не принимает свою работу сам. Прочитайте отчёт в карточке и примите её — или верните с указанием, что поправить.',
  answerQuestionTitle: 'Ответьте на открытый вопрос',
  answerQuestionBody: 'Doc умеет спрашивать. Найдите его открытые вопросы и нажмите `Ответить`, чтобы записать ответ в решения.',
});

export type QuestTextKey = keyof typeof questText.en;

type ChangeTest = (change: CardChange, after: CatalogView) => boolean;

/** A card changed by a save from this browser passes `test`: the person here did it, not a teammate or an agent. */
function anyEdit(signal: OnboardingSignal, test: ChangeTest): boolean {
  return signal.type === 'catalog-edit' && changedCards(signal.before, signal.after).some(change => test(change, signal.after));
}

/** A card changed in the files by someone else — an agent's own process, a teammate, an editor — passes `test`. */
function anyObserved(signal: OnboardingSignal, test: ChangeTest): boolean {
  return signal.type === 'catalog-observed' && changedCards(signal.before, signal.after).some(change => test(change, signal.after));
}

/** The card entered `state` from a different one; brand-new cards do not count. */
function movedInto(change: CardChange, state: CardState): boolean {
  return change.previous !== undefined && stateOf(change.card) === state && stateOf(change.previous) !== state;
}

/** The card left `state` for a different one. */
function movedFrom(change: CardChange, state: CardState): boolean {
  return change.previous !== undefined && stateOf(change.previous) === state && stateOf(change.card) !== state;
}

/** True when `next` carries an id that `previous` did not. */
function gainedId(previous: readonly string[] | undefined, next: readonly string[] | undefined): boolean {
  const before = new Set(previous ?? []);
  return (next ?? []).some(id => !before.has(id));
}

/** True when an id of `previous` is missing from `next`. */
function lostId(previous: readonly string[] | undefined, next: readonly string[] | undefined): boolean {
  const after = new Set(next ?? []);
  return (previous ?? []).some(id => !after.has(id));
}

// «Show me» targets (2026-11-05). Every list names the action element first; what follows are the first steps when
// the action needs an open card or an open deck, so the ring lands on the nearest place to start. Element names the
// interface translates appear in both languages; data attributes and shared classes do not translate.
const openCardStart = '.deck-card-open, .catalog-table-title, .catalog-deck-cover';
// 2026-11-16: state buttons announce "state — action" in aria-label, so the ring targets their stable classes.
const startWorkButton = '.card-preview-state-actions .card-state-play';
const reviewButton = '.card-preview-state-actions .card-state-review';
const acceptButton = '.card-preview-state-actions .card-state-done';
const handCards = '.hand-slot .deck-card, .hand-queue-open, .hand-section-row, .global-tabs button:nth-child(2)';
// 2026-11-16: rail buttons translate their aria-labels, so both language names must be listed.
const cardProperties = '.card-preview-action-rail [aria-label="Properties"], .card-preview-action-rail [aria-label="Свойства"]';

export const chapters: readonly Chapter<QuestTextKey>[] = [{
  id: 'first-moves',
  title: 'firstMovesTitle',
  icon: Footprints,
  quests: [
    // Without decks «Show me» points at the actions that create the first deck: the gallery «+» and, in a fully empty
    // project, the template action of the gallery's first-run empty state (2026-12-07).
    { id: 'open-deck', xp: 40, title: 'openDeckTitle', body: 'openDeckBody', view: 'deck', target: '.catalog-deck-cover',
      bodyWithoutDecks: 'openDeckNoDecksBody', targetWithoutDecks: '.deck-gallery-add, .gallery-resolution:not(.ui-error) .ui-button',
      done: signal => signal.type === 'deck-opened' },
    { id: 'hand-add', xp: 80, title: 'handAddTitle', body: 'handAddBody', view: 'deck',
      target: `.bulk-action-button[aria-label="Hand"], ${openCardStart}`,
      bodyWithoutMembers: 'handAddNoMembersBody', targetWithoutMembers: '.mission-control-trigger',
      done: signal => anyEdit(signal, ({ card, previous }) =>
        previous !== undefined && gainedId(previous.handMemberIds, card.handMemberIds)) },
    { id: 'visit-hand', xp: 40, title: 'visitHandTitle', body: 'visitHandBody', view: 'hand', target: '.global-tabs button:first-child',
      done: signal => signal.type === 'view' && signal.view === 'hand' },
    { id: 'start-card', xp: 80, title: 'startCardTitle', body: 'startCardBody', view: 'hand',
      target: `${startWorkButton}, ${handCards}`,
      done: signal => anyEdit(signal, change => movedInto(change, 'started')) },
    { id: 'finish-card', xp: 100, title: 'finishCardTitle', body: 'finishCardBody', view: 'hand',
      target: `${acceptButton}, ${handCards}`,
      done: signal => anyEdit(signal, change => movedInto(change, 'done')) },
  ],
}, {
  id: 'working-together',
  title: 'workingTogetherTitle',
  icon: Users,
  quests: [
    { id: 'assign-owner', xp: 60, title: 'assignOwnerTitle', body: 'assignOwnerBody', view: 'deck',
      target: `[data-property="owner"] .card-properties-pick, ${cardProperties}, ${openCardStart}`,
      done: signal => anyEdit(signal, ({ card, previous }) =>
        previous !== undefined && card.owner !== null && card.owner !== previous.owner) },
    { id: 'set-priority', xp: 60, title: 'setPriorityTitle', body: 'setPriorityBody', view: 'deck',
      target: `[data-property="priority"] .card-properties-priorities, ${cardProperties}, ${openCardStart}`,
      done: signal => anyEdit(signal, ({ card, previous }) =>
        previous !== undefined && card.priority != null && card.priority !== previous.priority) },
    { id: 'set-effort', xp: 60, title: 'setEffortTitle', body: 'setEffortBody', view: 'deck',
      // 2026-11-22: the -values wrapper no longer exists in the markup; the effort scale is the section's stable hook.
      target: `[data-property="effort"] .card-properties-effort-scale, ${cardProperties}, ${openCardStart}`,
      done: signal => anyEdit(signal, ({ card, previous }) =>
        previous !== undefined && card.effort != null && card.effort !== previous.effort) },
    { id: 'block-card', xp: 100, title: 'blockCardTitle', body: 'blockCardBody', view: 'deck',
      target: `.card-dependencies-add button, [data-card-family], ${openCardStart}`,
      done: signal => anyEdit(signal, ({ card, previous }) =>
        previous !== undefined && gainedId(previous.dependsOn, card.dependsOn)) },
    { id: 'unblock-card', xp: 80, title: 'unblockCardTitle', body: 'unblockCardBody', view: 'deck',
      target: `.card-dependencies, [data-card-family], ${openCardStart}`,
      done: signal => anyEdit(signal, (change, after) =>
        (change.previous !== undefined && lostId(change.previous.dependsOn, change.card.dependsOn))
        || (movedInto(change, 'done') && after.cards.some(card => (card.dependsOn ?? []).includes(change.card.id)))) },
    { id: 'request-review', xp: 100, title: 'requestReviewTitle', body: 'requestReviewBody', view: 'hand',
      target: `${reviewButton}, ${handCards}`,
      done: signal => anyEdit(signal, change => movedInto(change, 'review')) },
    { id: 'resolve-review', xp: 100, title: 'resolveReviewTitle', body: 'resolveReviewBody', view: 'hand',
      target: `${acceptButton}, ${handCards}`,
      done: signal => anyEdit(signal, change => movedFrom(change, 'review')) },
  ],
}, {
  id: 'make-it-yours',
  title: 'makeItYoursTitle',
  icon: SlidersHorizontal,
  quests: [
    { id: 'pick-preference', xp: 60, title: 'pickPreferenceTitle', body: 'pickPreferenceBody',
      // 2026-11-16: the theme control is a dropdown whose trigger says only "Theme"; the choice items live inside the closed menu.
      // 2026-11-22: above 480 px the theme control exists only in the top bar, so its button comes first; the phone keeps it behind the mark.
      target: '.topbar-actions button[aria-label="Theme"], .topbar-actions button[aria-label="Тема"], .mission-control-trigger',
      done: signal => signal.type === 'preference' },
    { id: 'activity-feed', xp: 60, title: 'activityFeedTitle', body: 'activityFeedBody', view: 'deck',
      target: '.deck-action-rail [data-deck-panel="activity"], .catalog-deck-cover',
      done: signal => signal.type === 'panel-opened' && signal.panel === 'activity' },
    { id: 'meet-team', xp: 60, title: 'meetTeamTitle', body: 'meetTeamBody', target: '.mission-control-trigger',
      done: signal => signal.type === 'panel-opened' && signal.panel === 'members' },
    { id: 'attach-file', xp: 80, title: 'attachFileTitle', body: 'attachFileBody', view: 'deck',
      target: `.card-preview-action-rail [aria-label="Attachments"], .card-preview-action-rail [aria-label="Вложения"], ${openCardStart}`,
      done: signal => signal.type === 'catalog-edit' && signal.action.action === 'upload-attachment' },
  ],
}, {
  id: 'shape-project',
  title: 'shapeProjectTitle',
  icon: Compass,
  quests: [
    // start-template and add-agent point at the menu mark: their dialogs are modal, so «Show me» runs before they open.
    { id: 'start-template', xp: 150, title: 'startTemplateTitle', body: 'startTemplateBody', view: 'deck',
      target: '.mission-control-trigger',
      done: signal => signal.type === 'catalog-edit' && signal.action.action === 'apply-project-template' },
    { id: 'run-journey', xp: 150, title: 'runJourneyTitle', body: 'runJourneyBody', view: 'deck',
      target: `.card-preview-journey, .deck-journey-button, ${openCardStart}`,
      done: signal => signal.type === 'catalog-edit' && signal.action.action === 'apply-journey' },
    { id: 'vision-card', xp: 120, title: 'visionCardTitle', body: 'visionCardBody', view: 'vision', target: '.vision-search input',
      done: signal => signal.type === 'vision-card-added' },
    { id: 'filter-search', xp: 80, title: 'filterSearchTitle', body: 'filterSearchBody',
      target: '.global-search input[role="combobox"]',
      done: signal => signal.type === 'search' && hasSearchFilter(signal.query) },
    { id: 'shortcuts', xp: 40, title: 'shortcutsTitle', body: 'shortcutsBody', target: '.shortcuts-help-trigger',
      done: signal => signal.type === 'panel-opened' && signal.panel === 'shortcuts' },
  ],
}, {
  id: 'agents',
  title: 'agentsTitle',
  icon: Bot,
  quests: [
    { id: 'add-agent', xp: 100, title: 'addAgentTitle', body: 'addAgentBody', target: '.mission-control-trigger',
      done: signal => {
        if (signal.type !== 'catalog-edit' || signal.action.action !== 'configure-members') return false;
        const before = new Set((signal.before.members ?? []).filter(member => member.kind === 'agent').map(member => member.id));
        return (signal.after.members ?? []).some(member => member.kind === 'agent' && !before.has(member.id));
      } },
    // install-skill has no target: the action is a terminal command, not an interface element.
    { id: 'install-skill', xp: 150, title: 'installSkillTitle', body: 'installSkillBody',
      done: signal => signal.type === 'facts' && signal.facts.agentSkill },
    { id: 'agent-owner', xp: 100, title: 'agentOwnerTitle', body: 'agentOwnerBody', view: 'deck',
      target: `[data-property="owner"] .card-properties-pick, ${cardProperties}, ${openCardStart}`,
      done: signal => anyEdit(signal, ({ card, previous }, after) =>
        previous !== undefined && card.owner !== previous.owner && ownerOf(after, card)?.kind === 'agent') },
    { id: 'agent-report', xp: 200, title: 'agentReportTitle', body: 'agentReportBody', view: 'hand', target: handCards,
      // Observed, not edited: the agent writes the files from its own process, this browser only reads them.
      done: signal => anyObserved(signal, (change, after) => ownerOf(after, change.card)?.kind === 'agent' && movedInto(change, 'review')) },
    { id: 'agent-review', xp: 150, title: 'agentReviewTitle', body: 'agentReviewBody', view: 'hand',
      target: `${acceptButton}, ${handCards}`,
      done: signal => anyEdit(signal, (change, after) =>
        ownerOf(after, change.card)?.kind === 'agent' && movedFrom(change, 'review')) },
    { id: 'answer-question', xp: 120, title: 'answerQuestionTitle', body: 'answerQuestionBody', view: 'deck',
      target: `.open-question-actions > button:last-of-type, .catalog-card-open-questions, ${openCardStart}`,
      done: signal => signal.type === 'catalog-edit' && signal.action.action === 'record-decision' },
  ],
}];
