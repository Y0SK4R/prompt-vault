<p align="center">
  <img src="assets/icon.png" width="128" height="128" alt="Prompt Vault icon">
</p>

<h1 align="center">Prompt Vault</h1>

<p align="center">
  A clean, Apple-style desktop app for Windows that keeps all your AI chatbot prompts in one place.<br>
  Save them, sort them into categories and tags, and copy any prompt in one click.
</p>

<p align="center">
  <a href="https://github.com/Y0SK4R/prompt-vault/releases/latest"><b>Download for Windows</b></a>
</p>

![Prompt Vault in light mode](docs/screenshot-light.png)

## Features

- **One home for every prompt.** Skill prompts, custom instructions, system prompts, templates: anything you paste into ChatGPT, Claude, Gemini or any other chatbot.
- **Categories and tags.** Color-coded categories in the sidebar, plus as many `#tags` as you like. Drag a prompt onto a category to file it.
- **Fill-in-the-blank prompts.** Write `{{topic}}` or `{{tone}}` anywhere in a prompt. When you copy it, Prompt Vault asks you to fill in each blank and shows a live preview.
- **Copy in one click.** Click **Copy** or press `Ctrl+Enter`. Prompts you use show up in **Recently Used**, with a use counter.
- **Export as Markdown.** Click the document button next to the star (or press `Ctrl+E`) to save a prompt as a `.md` file, ready to attach to a chat or add to a project or skill. The title becomes a `# heading`, blanks are filled in first, and files that start with front matter (like a `SKILL.md`) are saved exactly as written.
- **Opens from anywhere.** Press `Ctrl+Shift+Space` in any app to bring Prompt Vault up with the search box ready. Type, press `Enter`, and the prompt is on your clipboard.
- **Fast search.** Every word has to match. Title matches rank first. Type `#tag` to search tags only.
- **Favorites, Recently Used and Recently Deleted.** Deleted prompts stay in Recently Deleted for 30 days, so nothing is lost by accident.
- **Looks at home on a Mac or a PC.** Frosted-glass sidebar on Windows 11, traffic-light window buttons, smooth sheets and menus, and automatic light and dark mode.
- **Your data stays on your computer.** No account, no internet connection and no tracking. Everything saves automatically, with a backup copy. Export and import your library as a `.json` file at any time.

![Prompt Vault in dark mode](docs/screenshot-dark.png)

## Download and install

1. Go to the [latest release](https://github.com/Y0SK4R/prompt-vault/releases/latest).
2. Download **`Prompt-Vault-Setup-x.y.z.exe`** (the installer) or **`Prompt-Vault-x.y.z-Portable.exe`** (runs without installing).
3. Run it.

> **"Windows protected your PC"?** The app isn't code-signed yet (signing certificates are expensive), so Windows SmartScreen shows a warning the first time. Click **More info** and then **Run anyway**. The source code is all here if you'd like to check it first.

Requires Windows 10 or 11 (64-bit). The frosted-glass sidebar needs Windows 11 22H2 or newer; older versions get a solid sidebar.

## Keyboard shortcuts

| Shortcut | What it does |
| --- | --- |
| `Ctrl+Shift+Space` | Open Prompt Vault from anywhere (you can change it in Settings) |
| `Ctrl+N` | New prompt |
| `Ctrl+F` or `Ctrl+K` | Search |
| `↑` `↓` | Move through the list (works while searching too) |
| `Enter` | Copy the selected prompt (from the search box or the list) |
| `Ctrl+Enter` or `Ctrl+Shift+C` | Copy the selected prompt from anywhere |
| `Ctrl+E` | Export the selected prompt as a Markdown (`.md`) file |
| `Ctrl+D` | Duplicate |
| `Delete` | Move to Recently Deleted |
| `Ctrl+,` | Settings |
| `Esc` | Clear search, close a sheet or menu |

Right-click prompts, categories and tags for more options.

## Fill-in-the-blank prompts

Wrap any word or phrase in double curly braces:

```text
You are a senior {{language}} engineer. Review the code below for bugs and security problems.

{{code}}
```

When you copy this prompt, Prompt Vault asks for `language` and `code`, then copies the finished text. Blanks you leave empty stay as they are. To copy the raw text with the braces, right-click the prompt and choose **Copy Without Filling Blanks**.

## Where your prompts are saved

Your library is a single file at `%APPDATA%\Prompt Vault\library.json`, with a backup of the previous version next to it. **Settings → Data folder → Show** opens that folder. Use **Settings → Export** to back up your prompts or move them to another computer.

## Building from source

You need [Node.js](https://nodejs.org) 20 or newer.

```powershell
git clone https://github.com/Y0SK4R/prompt-vault.git
cd prompt-vault
npm install
npm start          # run the app
npm test           # run the tests
npm run dist       # build the installer and portable .exe into dist/
```

Other scripts: `npm run icon` re-renders `assets/icon.png` from `assets/icon.svg`, and `npm run screenshot` re-captures the README screenshots.

### How it's built

- [Electron](https://www.electronjs.org/) with a sandboxed, context-isolated renderer and no remote content
- Plain HTML, CSS and JavaScript, no UI framework
- [Inter](https://rsms.me/inter/) typeface (SIL Open Font License), bundled so it works offline
- [electron-builder](https://www.electron.build/) for the NSIS installer and portable build

## License

[MIT](LICENSE)

Prompt Vault is an independent project and is not affiliated with Apple Inc. "Apple-style" describes its design inspiration only.
