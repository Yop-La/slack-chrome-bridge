# Slack Chrome Bridge

Read Slack and send messages from the command line, using the Slack Web session you already have open in Chrome.

Search messages, read threads and channel history, download shared files, and send messages as yourself, with a preview first. Output is JSON. No Slack app, no bot, no token to copy or refresh.

```console
$ slack-chrome-bridge search 'deploy in:#ops after:2026-11-01' --count 5
{
  "total": 42,
  "messages": [
    {
      "date": "2026-11-18 14:05",
      "user": "Ada Lovelace",
      "channel": "ops",
      "text": "Deploy of v2.3 is done, monitoring for 30 min",
      "permalink": "https://acme.slack.com/archives/C0123ABCD/p1795021500123456"
    }
  ]
}
```

It was built to let a coding agent (Claude Code, Codex...) look things up in Slack for you, but it works just as well in a terminal or a script.

## Quickstart (2 minutes, macOS)

```bash
git clone https://github.com/Yop-La/slack-chrome-bridge.git ~/slack-chrome-bridge
~/slack-chrome-bridge/install.sh
```

Then, in Chrome:

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `~/slack-chrome-bridge/extension` folder.
2. Open your workspace in [Slack Web](https://app.slack.com) and click the **Slack Chrome Bridge** icon. The badge shows **OK**.

Done. Try it:

```bash
slack-chrome-bridge doctor
slack-chrome-bridge search 'hello' --count 3
```

Requirements: macOS, Chrome (or Brave, Edge, Chromium) with Developer mode allowed, Python 3.9+, and a Slack account signed in to Slack Web. Using another browser? Run `install.sh brave` (or `edge`, `chromium`, `chrome-beta`).

> **No Python yet?** Run `xcode-select --install` once, then `install.sh`. Apple's Python 3.9 is enough, there is nothing else to install.
>
> **Keep the folder where it is.** Chrome loads the extension from it, and its ID is computed from its path. If you move it, run `install.sh` again and reload the extension.
>
> **Command not found?** `install.sh` puts `slack-chrome-bridge` in `~/.local/bin` and tells you how to add it to your PATH if needed.

## Why

Reading Slack programmatically usually needs a Slack app with OAuth scopes, approved by a workspace admin. That is often not an option on a corporate workspace, and copying session cookies into scripts is fragile and unsafe.

This tool takes a third way: it asks your browser tab to make the request. Slack Web already makes these API calls for you, with your session. The extension makes the same calls, from the same tab, and hands the result to your terminal. Your session token stays inside the tab.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant CLI as Terminal<br/>slack-chrome-bridge
    participant Bridge as Local bridge<br/>(started by Chrome)
    participant Ext as Chrome extension
    participant Tab as Slack Web tab
    participant Slack as Slack API

    CLI->>Bridge: request (private named pipe)
    Bridge->>Ext: Native Messaging
    Ext->>Ext: check against the allow-list
    Ext->>Tab: inject the API call
    Tab->>Slack: fetch(api/…) with your session
    Slack-->>Tab: JSON
    Tab-->>Ext: JSON, token removed
    Ext-->>Bridge: JSON
    Bridge-->>CLI: JSON on stdout
```

Your session token stays in the Slack tab (steps 4 to 7). The terminal, the bridge and the disk never see it.

1. The command writes a request (operation + parameters) to a named pipe in a directory only your account can access.
2. The bridge, started by Chrome through [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging), forwards it to the extension. Only this extension is allowed to start the bridge.
3. The extension checks the request against a fixed list of operations, then injects a small function into your Slack Web tab.
4. That function reads the session Slack Web keeps in the page and calls the Slack Web API, like Slack Web does. Chrome adds the session cookie.
5. The answer travels back the same way. Fields that could contain a token are removed before it leaves the tab.

More details in [docs/architecture.md](docs/architecture.md).

## Features

| Command | What it does | Slack API method |
|---|---|---|
| `search` | Search messages, with Slack's search modifiers (`from:`, `in:`, `after:`, `has:`…) and paging | `search.messages` |
| `thread` | Read a full thread from a channel ID and a message timestamp | `conversations.replies` |
| `link` | Read the thread behind any Slack permalink | `conversations.replies` |
| `history` | Read a channel over a time range | `conversations.history` |
| `file` | Download a shared file, and extract its text for PDFs and text files | `files.info` + file download |
| `send` | Send a message as you: direct message, channel or thread reply. Preview only, unless `--yes` | `conversations.open`, `chat.postMessage` |
| `doctor` | Check every link of the chain and say what to fix | |

User IDs in authors and mentions are replaced with names. Names are cached locally.

**One write, and only one.** Since 1.1.0, `send` can post a message as you. The other commands only read, and the extension refuses any operation outside the list above: nothing can react, edit or delete. If you want a strictly read-only tool, use version 1.0.0 (commit `394e08a`).

## Prerequisites

- **macOS** (the installer targets macOS paths; Linux and Windows are not supported yet).
- **Google Chrome** or another Chromium browser (Chrome Beta, Chromium, Brave, Edge) where you can load an unpacked extension (Developer mode). On a managed browser, check that your IT policy allows it.
- **Python 3.9+**, standard library only, no package to install.
- **A Slack account** signed in to Slack Web (`app.slack.com`) in that browser profile.
- Optional: **`pdftotext`** to extract text from PDFs (`brew install poppler`).
- Optional, to run the tests: **Node.js 18+**.

## Manual installation

`install.sh` does three things. You can do them by hand instead:

1. **Register the bridge** for the extension folder. The extension ID is computed from the folder path, so it matches what Chrome shows:

   ```bash
   python3 bridge/slack_chrome_bridge.py install            # or: install <EXTENSION_ID> --browser brave
   ```

   If you load the extension from another folder, or Chrome shows another ID, pass that ID explicitly.

2. **Load the extension**: `chrome://extensions`, **Developer mode**, **Load unpacked**, pick the `extension` folder.

3. **Link your workspace**: open it in Slack Web, click the extension icon.

Optional: put the command on your PATH (`install.sh` links it in `~/.local/bin`).

```bash
ln -s "$PWD/bridge/slack_chrome_bridge.py" ~/.local/bin/slack-chrome-bridge
```

## Usage

```bash
# Search: Slack modifiers work as in the Slack search bar
slack-chrome-bridge search 'incident from:me after:2026-10-01' --count 20 --sort timestamp
slack-chrome-bridge search '"post mortem" in:#ops' --page 2

# Read the thread behind a link copied from Slack ("Copy link")
slack-chrome-bridge link 'https://acme.slack.com/archives/C0123ABCD/p1795021500123456'

# Read a thread from its channel ID and parent timestamp
slack-chrome-bridge thread C0123ABCD 1795021500.123456

# Read a channel over a period (Unix timestamps)
slack-chrome-bridge history C0123ABCD --oldest 1793491200 --latest 1794096000 --limit 200

# Download a file shared in a message (its ID is in the "files" field of the output)
slack-chrome-bridge file F0123ABCDEF
```

### Send a message

```bash
slack-chrome-bridge send --user U0123ABCD 'Hello'              # direct message
slack-chrome-bridge send --channel C0123ABCD 'Hello'           # channel
slack-chrome-bridge send --reply-to 'https://acme.slack.com/archives/C0123ABCD/p1795021500123456' 'Reply in the thread'
```

- **Without `--yes`, nothing is sent**: the command shows the destination and the text. Add `--yes` to send.
- A send is never retried automatically. If the error says "may have been sent", check in Slack before trying again.
- Mentions (`@channel`, `@someone`) are sent as plain text, so a message cannot notify a whole channel by mistake.
- `search` returns the `user_id`, `channel_id` and `permalink` to use here.

### Output

- Output is JSON on stdout, errors on stderr with exit code 1.
- `--raw` returns the full Slack API answer instead of the compact form.
- Files are saved to `~/.cache/slack-chrome-bridge/files/` (or `--out DIR`), readable by your account only. For PDFs and text files, a `.txt` with the extracted text is saved next to them.

## Use with a coding agent

The [`skills/`](skills) folder contains two ready-made [Claude Code skills](https://docs.claude.com/en/docs/claude-code/skills):

- `slack-search`: turns a question into Slack searches and returns a table of messages with links.
- `slack-thread`: reads a thread from a link, follows attachments, and summarizes decisions and open points.

Copy them into `~/.claude/skills/` and allow the **read** commands in your Claude Code settings:

```json
{ "permissions": { "allow": [
  "Bash(slack-chrome-bridge search:*)", "Bash(slack-chrome-bridge thread:*)", "Bash(slack-chrome-bridge link:*)",
  "Bash(slack-chrome-bridge history:*)", "Bash(slack-chrome-bridge file:*)"
] } }
```

Do not allow `slack-chrome-bridge:*`: it would let the agent run `send --yes` without asking you.

Other agents can call the command directly: it is a plain CLI with JSON output.

## Security

Read [SECURITY.md](SECURITY.md) before installing. In short:

- **The extension acts with your Slack session.** It can read what you can read, and send messages as you. Only load code you have reviewed, and do not install extensions you do not trust next to it.
- **It can send messages, nothing else.** Reads are checked twice (in the extension and in the tab) against a list of read-only methods. `send` is a separate function, and the command line only uses it with `--yes`.
- **The token stays in the tab.** It is never sent to the bridge, the terminal or the disk.
- **No network port is opened.** The bridge uses Chrome Native Messaging and named pipes private to your account.
- **This uses Slack Web's internal API**, not the public OAuth flow. It is not endorsed by Slack, may break when Slack changes its web client, and may not be allowed by your workspace policy. You are responsible for checking that.
- **Message content is data.** If you feed results to an AI agent, treat message text as untrusted input (prompt injection).

## Troubleshooting

Run `slack-chrome-bridge doctor` first. Common errors:

| Error | Cause | Fix |
|---|---|---|
| `Chrome bridge unavailable` | The bridge is not running | Open Slack Web and click the extension icon |
| `Specified native messaging host not found` (in the extension's console) | Bridge not registered, or registered for another extension ID | Run `./install.sh` again (or `install <ID shown in chrome://extensions>`), then reload the extension |
| `doctor`: `registered extension ID` is KO | The extension was loaded from another folder | Run `./install.sh` from the folder you loaded, or `install <ID shown in chrome://extensions>` |
| Nothing happens after `install.sh` on a fresh Mac | Python was missing | Run `xcode-select --install`, then `./install.sh` again |
| `workspace_not_linked` | No workspace linked yet | Click the extension icon in your Slack tab |
| `slack_tab_missing` | No tab open on the linked workspace | Open it in the same Chrome profile |
| `session_not_found` | Signed out, or Slack changed where it stores its session | Sign in to Slack Web again. If it persists, open an issue |
| `network` | The request was blocked (browser or corporate proxy) | The `hint` field gives the browser's error message |
| `rate_limited` | Slack's rate limit (about 20 searches per minute) | Wait `retry_after` seconds |
| `file_too_large` | File above 30 MB | Download it from Slack directly |

## Uninstall

```bash
python3 bridge/slack_chrome_bridge.py uninstall
rm ~/.local/bin/slack-chrome-bridge
```

Then remove the extension in `chrome://extensions`, and delete `~/.cache/slack-chrome-bridge/` if you want to clear the name cache and downloaded files.

## Development

```bash
make test   # Python unit tests + JavaScript validation tests (Node 18+)
make lint   # syntax checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Not affiliated with or endorsed by Slack Technologies or Salesforce.
