import { loadEnvFile } from 'node:process';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { adoptLegacyEnvironment, environmentValue } from './environment.ts';
import { defineText, serverText } from './i18n.ts';
import { packagePath } from './package-path.ts';

// 2026-11-09: subcommands answer --help/-h themselves, so every entry prints the help of the command it names.
const messages = defineText({
  help: `A local Markdown project board for teams of people and AI agents.

Usage: deckmate [--data <folder>] [--port <1024-65535>] [--read-only] [--no-open]
       deckmate init <folder>
       deckmate project <command> [arguments] [--data <folder>] [--read-only] [--source <live|sandbox>]
       deckmate skills <install|status> [--project <folder>] [--from <Deckmate folder>] [--force]
       deckmate agents run <workflow> <area> [--project <folder>] [--dry] [--roles research,code]
                       [--lens <file>] [--out <folder>]
       deckmate mcp [--data <folder>] [--member <id>] [--check]

Commands:
  (none)   Start the board on port 4317 and open it in your browser.
  init     Create a demo in a new or empty folder; existing files are never replaced.
  project  Agent commands on the project files, no server needed: summary, show, find, next, ask,
           report, state, init <starter template> and more; deckmate project --help lists them all.
  skills   Install the /deckmate agent skill into the project's .claude/skills and .agents/skills
           folders, or compare the installed copies with this version (status).
  agents   Write agent assignments for a skill workflow and start the launchers configured in
           tasks/deckmate-agents.md; --dry writes the assignments and prints the commands only.
  mcp      Model Context Protocol server over standard input/output for AI clients.

Run deckmate <command> --help (or deckmate project <command> --help) for a command's options and an example.

Projects are editable in their own folder by default; use git to keep history.
DECKMATE_WRITE selects a separate sandbox worktree; --read-only disables writes.
Without --data, DECKMATE_DATA wins, then the current folder.
skills and agents use --project, then the current folder.
An empty folder offers a demo interactively; scripts should use init explicitly.
skills install replaces copies with local changes only with --force.

Options: --help, --version, --data, --port, --read-only, --no-open, --member, --check (mcp)
Environment: DECKMATE_DATA, DECKMATE_WRITE, DECKMATE_PORT, DECKMATE_PROJECT_NAME,
             DECKMATE_READ_ONLY=1, DECKMATE_INDEX (cache directory), DECKMATE_HOST (Docker binding).
Loads .env.local from the current folder; existing environment and flags win.
`,
  unknownCommand: (command: string) => `Unknown command "${command}". Commands: init, project, skills, agents, mcp; see deckmate --help.`,
  initUsage: 'Usage: deckmate init <folder>, or deckmate --data <folder>. See deckmate --help.',
  noProject: 'No project found. Run "deckmate init demo", then "deckmate --data demo".',
  demoPrompt: 'Create a demo project in ./deckmate-demo? [y/N] ',
  demoDeclined: 'No files created. Use --data <folder> to open a project.',
  browserFailed: (url: string) => `Could not open a browser automatically. Open ${url} manually.`,
  demoCreated: (directory: string) => `Demo created: ${directory}\nOpen it: deckmate --data "${directory}"`,
  notDirectory: '--data must name a directory.',
  folderNotFound: (folder: string) => `Folder not found: ${folder}. Check --data, or create a project with deckmate init <folder>.`,
  unknownOption: (option: string) => `Unknown option ${option}. Run deckmate --help to list the options.`,
}, {
  help: `Локальная доска проекта поверх Markdown для команд из людей и ИИ-агентов.

Использование: deckmate [--data <папка>] [--port <1024-65535>] [--read-only] [--no-open]
               deckmate init <папка>
               deckmate project <команда> [аргументы] [--data <папка>] [--read-only] [--source <live|sandbox>]
               deckmate skills <install|status> [--project <папка>] [--from <папка Deckmate>] [--force]
               deckmate agents run <workflow> <area> [--project <папка>] [--dry] [--roles research,code]
                               [--lens <файл>] [--out <папка>]
               deckmate mcp [--data <папка>] [--member <id>] [--check]

Команды:
  (нет)    Запустить доску на порту 4317 и открыть её в браузере.
  init     Создать демо-проект в новой или пустой папке; существующие файлы не заменяются.
  project  Команды агента поверх файлов проекта, без сервера: summary, show, find, next, ask,
           report, state, init <шаблон> и другие; полный список — deckmate project --help.
  skills   Установить скилл /deckmate в папки .claude/skills и .agents/skills проекта
           или сравнить установленные копии с этой версией (status).
  agents   Записать задания агента для сценария скилла и запустить лаунчеры из
           tasks/deckmate-agents.md; --dry записывает задания и печатает команды без запуска.
  mcp      Сервер Model Context Protocol через стандартный ввод-вывод для ИИ-клиентов.

Запустите deckmate <команда> --help (или deckmate project <команда> --help) для опций и примера команды.

Проекты по умолчанию редактируются в собственной папке; историю храните в git.
DECKMATE_WRITE выбирает отдельный песочный ворктри; --read-only отключает запись.
Без --data сначала действует DECKMATE_DATA, затем текущая папка.
skills и agents используют --project, затем текущую папку.
Для пустой папки демо предлагается интерактивно; скрипты должны вызывать init явно.
skills install заменяет копии с локальными правками только с --force.

Опции: --help, --version, --data, --port, --read-only, --no-open, --member, --check (mcp)
Переменные: DECKMATE_DATA, DECKMATE_WRITE, DECKMATE_PORT, DECKMATE_PROJECT_NAME,
            DECKMATE_READ_ONLY=1, DECKMATE_INDEX (папка кэша), DECKMATE_HOST (привязка в Docker).
Загружает .env.local из текущей папки; существующее окружение и флаги важнее.
`,
  unknownCommand: (command: string) => `Неизвестная команда "${command}". Команды: init, project, skills, agents, mcp; смотрите deckmate --help.`,
  initUsage: 'Использование: deckmate init <папка> или deckmate --data <папка>. Смотрите deckmate --help.',
  noProject: 'Проект не найден. Выполните "deckmate init demo", затем "deckmate --data demo".',
  demoPrompt: 'Создать демо-проект в ./deckmate-demo? [y/N] ',
  demoDeclined: 'Файлы не созданы. Укажите папку проекта через --data <папка>.',
  browserFailed: (url: string) => `Не удалось открыть браузер автоматически. Откройте ${url} вручную.`,
  demoCreated: (directory: string) => `Демо-проект создан: ${directory}\nОткройте его: deckmate --data "${directory}"`,
  notDirectory: '--data должен указывать на папку.',
  folderNotFound: (folder: string) => `Папка не найдена: ${folder}. Проверьте --data или создайте проект: deckmate init <папка>.`,
  unknownOption: (option: string) => `Неизвестная опция ${option}. Запустите deckmate --help, чтобы увидеть опции.`,
});

type Subcommand = (args: string[]) => Promise<number | void>;

// 2026-11-05: each subcommand mirrors an npm script of the source tree and calls the same exported function.
const subcommands = new Map<string, Subcommand>([
  ['project', async args => (await import('../tools/project.ts')).projectCli(args)],
  ['skills', async args => (await import('../tools/deckmate-skills.ts')).skillsCli(args)],
  ['agents', async args => (await import('../tools/deckmate-run.ts')).agentsCli(args)],
  ['mcp', async args => (await import('./mcp.ts')).runMcpServer(args)],
]);

async function loadLocalEnvironment(mcp = false, explicitData?: string): Promise<void> {
  try {
    const filename = path.resolve('.env.local');
    // 2026-11-12: a project's dotenv may select MCP defaults, not executables or write/coordination locations.
    if (mcp) {
      adoptLegacyEnvironment(explicitData);
      const values = parseEnv(await readFile(filename, 'utf8'));
      for (const key of ['DECKMATE_DATA', 'DECKMATE_MEMBER']) {
        if (process.env[key] === undefined && values[key] !== undefined) process.env[key] = values[key];
      }
    } else loadEnvFile(filename);
  }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
}

async function chooseDataRoot(explicitData: string | undefined): Promise<string> {
  const configured = explicitData ?? environmentValue('DATA');
  if (configured) return path.resolve(configured);
  const current = process.cwd();
  const entries = await readdir(current);
  if (entries.some(entry => !entry.endsWith('.tgz') && entry !== '.env.local')) return current;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error(serverText(messages).noProject);
  }
  const { createInterface } = await import('node:readline/promises');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let answer: string;
  try { answer = await prompt.question(serverText(messages).demoPrompt); }
  finally { prompt.close(); }
  if (!/^(y|yes)$/iu.test(answer.trim())) throw new Error(serverText(messages).demoDeclined);
  const directory = path.join(current, 'deckmate-demo');
  const { initializeDemo } = await import('./demo.ts');
  await initializeDemo(directory);
  return directory;
}

async function openBrowser(url: string): Promise<void> {
  try {
    const [{ execFile }, { promisify }] = await Promise.all([import('node:child_process'), import('node:util')]);
    const executeFile = promisify(execFile);
    if (process.platform === 'win32') {
      await executeFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process '${url}'`], { windowsHide: true });
    } else {
      const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
      await executeFile(command, [url], { timeout: 10000 });
    }
  } catch {
    console.warn(serverText(messages).browserFailed(url));
  }
}

function parseLauncherArguments(args: string[]) {
  try {
    return parseArgs({
      args, allowPositionals: true,
      options: { data: { type: 'string' }, port: { type: 'string' }, 'read-only': { type: 'boolean' }, 'no-open': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } },
    });
  } catch (error) {
    // 2026-12-07: the Node parser explains its own positional syntax; the launcher names the option and its help instead.
    const option = (error as NodeJS.ErrnoException).code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? /'([^']+)'/u.exec((error as Error).message)?.[1] : undefined;
    if (option) throw new Error(serverText(messages).unknownOption(option));
    throw error;
  }
}

/** 2026-12-07: a missing --data folder is named with a way forward instead of the raw stat error; shared with deckmate project. */
export async function checkDataFolder(folder: string): Promise<void> {
  let isDirectory: boolean;
  try { isDirectory = (await stat(folder)).isDirectory(); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(String((error as NodeJS.ErrnoException).code))) throw new Error(serverText(messages).folderNotFound(folder));
    throw error;
  }
  if (!isDirectory) throw new Error(serverText(messages).notDirectory);
}

/** Returns a nonzero exit code when a subcommand reports a failure without throwing (`agents run`). */
export async function runCli(args = process.argv.slice(2)): Promise<number | void> {
  const text = serverText(messages);
  const subcommand = subcommands.get(args[0]);
  if (subcommand) {
    const mcp = args[0] === 'mcp';
    let explicitData: string | undefined;
    if (mcp) {
      const { values } = parseArgs({ args: args.slice(1), strict: false, allowPositionals: true, options: { data: { type: 'string' } } });
      if (typeof values.data === 'string') explicitData = values.data;
    }
    await loadLocalEnvironment(mcp, explicitData);
    return subcommand(args.slice(1));
  }
  const { values, positionals } = parseLauncherArguments(args);
  if (values.help) { console.log(text.help); return; }
  if (values.version) {
    const metadata = JSON.parse(await readFile(packagePath('package.json'), 'utf8')) as { version: string };
    console.log(metadata.version);
    return;
  }
  if (positionals.length) {
    if (positionals[0] !== 'init') {
      throw new Error(text.unknownCommand(positionals[0]));
    }
    if (positionals.length !== 2 || values.data || values.port || values['read-only'] || values['no-open']) {
      throw new Error(text.initUsage);
    }
    const directory = path.resolve(positionals[1]);
    const { initializeDemo } = await import('./demo.ts');
    await initializeDemo(directory);
    console.log(text.demoCreated(directory));
    return;
  }
  await loadLocalEnvironment();
  adoptLegacyEnvironment(values.data);
  if (values.port !== undefined) process.env.DECKMATE_PORT = values.port;
  if (values['read-only']) process.env.DECKMATE_READ_ONLY = '1';
  const dataRoot = await chooseDataRoot(values.data);
  await checkDataFolder(dataRoot);
  process.env.DECKMATE_DATA = dataRoot;
  const { address } = await import('./main.ts');
  if (!values['no-open']) await openBrowser(address);
}
