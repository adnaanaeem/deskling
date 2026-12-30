# Deskling

A small companion that lives on your desktop, gets sleepy when you work too long, and perks up when you rest.
It can be Adnan, Adnan in 3D or a rosy maple moth: right-click it, or use Settings.

![Deskling in every mood](docs/poses.png)

- Always on top, transparent, and clicks pass through everywhere except on the character.
- Adnan in 3D sits, types, reads, drinks coffee, snacks, plays, dances and naps, with habits that change with his mood and how tired he is.
- Puts on headphones when yours are connected, or while an app plays music or a video. Windows only tells it that something plays, not what, and nothing is stored. Excluded apps do not count.
- Click for a small panel, double-click for the dashboard, right-click for the menu. Drag to move.
- Tells jokes and makes small talk now and then, or on request from the menu. The lines are in `ui/lines.js`. Turn on “Talk out loud” in Settings to hear them, offline, in an AI-made voice; mute him from his menu or panel, and he goes on in bubbles only ([Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), “Fable”).
- Shows a small working clone of itself for each Claude Code session and helper agent that is working, with the name of its project folder. Deskling plays the boss: now and then he shouts encouragement and cracks a whip in the air, and they type faster. You can turn the clones off in Settings. It looks at Claude Code’s list of open sessions and its helpers’ status files, not at what they work on.
- If you turn it on in Settings, each clone shows what it is doing in a thought bubble, with progress when there is a real number for it. This reads the end of Claude Code’s logs on your computer; nothing is stored or sent.
- Tracks active time, breaks and sessions, plus time in Claude and coding apps. Time with Claude Code is an estimate.
- Chats with you as a Claude agent, if you have Claude Code. See [Chat with Claude](#chat-with-claude).
- Gives you a daily update, if you turn it on: weather, today's calendar, your scheduled videos, yesterday's work time, something new and a joke. See [Daily update](#daily-update).
- Private: what it tracks stays in one file on your computer. No window titles, keystrokes or screenshots. Exclude apps or pause at any time.
- Light: about 1.5% of an 8-thread laptop and 70 MB of memory.

![Outfits](docs/outfits.png)

## Install

Windows only; tested on Windows 11. Download `Deskling_0.1.9_x64-setup.exe` from [Releases](../../releases/latest) and run it.
It installs for your user only, adds Deskling to the Start menu, and can be removed in Windows Settings > Apps.
If you still have it under its old name, Muse, setup replaces that and keeps your settings and history.
It is not signed, so Windows SmartScreen may warn about an unknown publisher.

## Chat with Claude

Deskling can be a Claude agent: click him, then **Chat**. It runs Claude Code, so install [Claude Code](https://code.claude.com/docs/en/setup) first; the rest of Deskling works without it.

- **Your own account.** You sign in through Claude Code's own window, with a Claude plan or an Anthropic API account, and use counts towards that. API keys and cloud providers already set up for Claude Code work too. Deskling never sees or stores a password or key.
- **It can act on your computer:** read and change files, run commands and look things up online. It asks before every action, so read what it asks before you allow it.
- What you type there, and what it reads for you, goes to Claude. Nothing is sent to Claude if you don't use the chat or the calendar part of the daily update.
- **Switching accounts.** Deskling follows the account Claude Code is signed in with. After a switch he asks whether to start a new chat or carry on; if you carry on, the new account sees that conversation.

Deskling is an independent project, not made or endorsed by Anthropic. To build it without the chat: `npm run build -- -- --no-default-features`.

## Daily update

Off until you turn it on in Settings. After five minutes at the computer Deskling asks, silently, if you are ready: **Yes**, **Later** (again in 30 minutes) or **Not today**. Or pick **My daily update** from his menu.

- **Weather** comes from [Open-Meteo](https://open-meteo.com). Windows tells Deskling where you are, and he sends the position rounded to about 10 km. It is left out if location is off in Windows.
- **Calendar and something new** is a second switch. It asks your own Claude Code once a day to read today's Google Calendar events, so connect Google Calendar in Claude first. It can use that one reading tool and nothing else.
- **Videos** is for a folder of `*.publish.json` files with a `title` and `youtube.publish_at`; finished ones have `build/<name>/final_video.mp4`.
- **Voice.** New sentences need a voice you can download in Settings (157 MB from GitHub). It then works offline: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0, includes espeak-ng, GPL 3) runs as a separate program with the [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) voice (Apache 2.0). It is too slow for chat replies, so those stay as text.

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
| `src-tauri/src/win.rs` | Idle time, foreground program, cursor, headphones, whether media plays. The only file that asks Windows anything. |
| `src-tauri/src/db.rs` | SQLite storage |
| `src-tauri/src/main.rs` | Windows, tray, menus, click-through |
| `ui/moth.js` | Moods, springs and actions shared by all characters, and the moth's drawing |
| `ui/adnan.js` | Adnan: which picture shows which mood or action, blinking, movement, and the list of characters |
| `ui/adnan3d.js` | Adnan in 3D: puts body, head, eyes and mouth together from the parts in `ui/adnan/3d/` |
| `art/parts3d.py` | Packs those parts after Blender has rendered them |
| `art/cut.py` | Cuts his pictures out of the character sheets into `ui/adnan/`; run it after changing the art |
| `art/voice.py` | Records his lines into `ui/voice/`; run it after changing what he says |
| `src-tauri/src/agent.rs` | Finds working Claude Code sessions and helpers for the clones; runs the chat |
| `src-tauri/src/doing.rs` | What a session is doing, from the end of its log, for the thought bubbles |
| `src-tauri/src/day.rs` | What the daily update says |
| `src-tauri/src/voice.rs` | Downloads the voice and speaks new sentences |
| `src-tauri/installer.nsh` | Keeps “Start with Windows” on when an update uninstalls the old version first |
| `ui/pet.js`, `ui/lines.js` | Desktop window: speech and touch; the jokes and small talk |
| `ui/clones.*`, `ui/whip.js`, `ui/chat.*` | The clones; the boss's whip; the chat |
| `ui/panel.*`, `ui/dash.*` | Compact panel, dashboard, settings |
| `test/adnan3d.js`, `test/jokes.js` | Run with `node`: every movement of the 3D Adnan; the timing of a joke |
| `test/states.html` | Every pose side by side; open it in a browser when changing a character. `#moth` shows the moth, `#adnan3d/hoodie` the 3D one, `#adnan/hoodie` an outfit |

## Data

One file, `%LOCALAPPDATA%\local.muse.companion\muse.db`. It holds app names and start/end times. The downloaded voice is in the `voice` folder next to it. Deskling itself goes online only for the daily update's weather and to download the voice, both only if you turn them on; the chat and calendar go through Claude Code.
