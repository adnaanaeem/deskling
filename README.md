# Muse

A small companion that lives on your desktop, gets sleepy when you work too long, and perks up when you rest.
It can be Adnan or a rosy maple moth: right-click it, or use Settings.

![Muse in every mood](docs/poses.png)

- Always on top, transparent, and clicks pass through everywhere except on the character.
- Click for a small panel, double-click for the dashboard, right-click for the menu. Drag to move.
- Tells jokes and makes small talk now and then, or on request from the menu. The lines are in `ui/lines.js`.
- Shows a small working clone of itself for each Claude Code session and helper agent that is working, with the name of its project folder. Muse plays the boss: now and then he shouts encouragement and cracks a whip in the air, and they type faster. You can turn the clones off in Settings. It looks at Claude Code’s list of open sessions and its helpers’ status files, not at what they work on.
- If you turn it on in Settings, each clone shows what it is doing in a thought bubble, with progress when there is a real number for it. This reads the end of Claude Code’s logs on your computer; nothing is stored or sent.
- Tracks active time, breaks and sessions, plus time in Claude and coding apps. Time with Claude Code is an estimate.
- Chats with you as a Claude agent, if you have Claude Code. See [Chat with Claude](#chat-with-claude).
- Private: what it tracks stays in one file on your computer. No window titles, keystrokes or screenshots. Exclude apps or pause at any time.
- Light: about 1.5% of an 8-thread laptop and 70 MB of memory.

![Outfits](docs/outfits.png)

## Install

Windows only; tested on Windows 11. Download `Muse_0.1.4_x64-setup.exe` from [Releases](../../releases/latest) and run it.
It installs for your user only, adds Muse to the Start menu, and can be removed in Windows Settings > Apps.
It is not signed, so Windows SmartScreen may warn about an unknown publisher.

## Chat with Claude

Muse can be a Claude agent: click him, then **Chat**. It runs Claude Code, so install [Claude Code](https://code.claude.com/docs/en/setup) first; the rest of Muse works without it.

- **Your own account.** You sign in through Claude Code's own window, with a Claude plan or an Anthropic API account, and use counts towards that. API keys and cloud providers already set up for Claude Code work too. Muse never sees or stores a password or key.
- **It can act on your computer:** read and change files, run commands and look things up online. It asks before every action, so read what it asks before you allow it.
- What you type there, and what it reads for you, goes to Claude. Nothing is sent if you don't use the chat.

Muse is an independent project, not made or endorsed by Anthropic. To build it without the chat: `npm run build -- -- --no-default-features`.

## Build

Needs Node, Rust and the Visual Studio C++ build tools.

    npm install
    npm run build      # installer: target/release/bundle/nsis
    npm test           # tracking and tiredness logic, on simulated time

Keep the project in a short path, or set `CARGO_TARGET_DIR` to one: the linker fails beyond 260 characters.

## Layout

| File | Job |
|---|---|
| `src-tauri/src/core.rs` | Samples to time spans, spans to tiredness and statistics. No OS calls. |
| `src-tauri/src/win.rs` | Idle time, foreground program, cursor. The only file that asks Windows anything. |
| `src-tauri/src/db.rs` | SQLite storage |
| `src-tauri/src/main.rs` | Windows, tray, menus, click-through |
| `ui/moth.js` | Moods, springs and actions shared by all characters, and the moth's drawing |
| `ui/adnan.js` | Adnan: which picture shows which mood or action, blinking, movement, and the list of characters |
| `art/cut.py` | Cuts his pictures out of the character sheets into `ui/adnan/`; run it after changing the art |
| `src-tauri/src/agent.rs` | Finds working Claude Code sessions and helpers for the clones; runs the chat |
| `src-tauri/src/doing.rs` | What a session is doing, from the end of its log, for the thought bubbles |
| `src-tauri/installer.nsh` | Keeps “Start with Windows” on when an update uninstalls the old version first |
| `ui/pet.js`, `ui/lines.js` | Desktop window: speech and touch; the jokes and small talk |
| `ui/clones.*`, `ui/whip.js`, `ui/chat.*` | The clones; the boss's whip; the chat |
| `ui/panel.*`, `ui/dash.*` | Compact panel, dashboard, settings |
| `test/states.html` | Every pose side by side; open it in a browser when changing a character. `#moth` shows the moth, `#adnan/hoodie` an outfit |

## Data

One file, `%LOCALAPPDATA%\local.muse.companion\muse.db`. It holds app names and start/end times. Muse itself makes no network requests; the chat goes through Claude Code.
