#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod agent;
mod core;
mod doing;
mod db;
mod day;
mod voice;
mod win;

use agent::Agent;
use chrono::{Days, Local, NaiveTime, TimeZone};
use core::{is_coding, level, Config, Sample, Tracker, CHARACTERS, OUTFITS};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use tauri::menu::{CheckMenuItem, ContextMenu, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;

const TICK: i64 = 2;
/// Drawing one small character on the CPU takes half the power of waking the GPU, and 70 MB less memory.
/// All windows must pass the same switches. The first one is Tauri's default, which this replaces.
// The autoplay policy lets Deskling talk before he was ever clicked.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-gpu --autoplay-policy=no-user-gesture-required";
const PET_W: f64 = 240.0;
const PET_H: f64 = 290.0;
/// Where the feet are, as a fraction of the window height. Mirrors pet.js.
const GROUND: f64 = 280.0 / 290.0;
/// Width and height of the character as fractions of the window; pet.js reports each change of pose.
static BODY: Mutex<(f64, f64)> = Mutex::new((0.4, 0.6));
/// The speech bubble while it has buttons: left, top, right, bottom, as fractions of the window.
static BUTTONS: Mutex<[f64; 4]> = Mutex::new([0.0; 4]);

/// The daily update, from being prepared to being told.
#[derive(Default)]
struct Daily {
    /// The day it was prepared for.
    day: String,
    lines: Vec<String>,
    /// One recording per line, or nothing when the voice is off or missing.
    sounds: Vec<Option<Vec<u8>>>,
    ready: bool,
    /// When it was ready.
    made: i64,
    /// Asked for from the menu: tell it as soon as it is ready.
    asked: bool,
    offered: bool,
    /// Not before this time.
    wait: i64,
}

struct Inner {
    cfg: Config,
    tracker: Tracker,
    db: Connection,
    /// Deskling is hidden until this time.
    hidden_until: i64,
    /// Hidden by a full-screen app or the lock screen.
    covered: bool,
    daily: Daily,
}

/// Never hold this lock while calling a window method: those wait for the main thread,
/// which may itself be waiting for the lock in an event handler.
struct Shared(Mutex<Inner>);

impl Shared {
    fn get(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn now() -> i64 {
    Local::now().timestamp()
}

/// Local midnights from six days ago to tomorrow.
fn days() -> [i64; 8] {
    let today = Local::now().date_naive();
    std::array::from_fn(|i| {
        let d = if i < 6 { today - Days::new(6 - i as u64) } else { today + Days::new(i as u64 - 6) };
        // Where midnight does not exist (DST), 1 am is the start of the day.
        let at = |h| Local.from_local_datetime(&d.and_time(NaiveTime::from_hms_opt(h, 0, 0).unwrap())).earliest();
        at(0).or_else(|| at(1)).map_or(0, |t| t.timestamp())
    })
}

fn flush(inner: &mut Inner) {
    let Inner { db, tracker, cfg, .. } = inner;
    // On failure the spans stay dirty and the next flush retries them.
    if let Err(e) = db::save(db, &mut tracker.spans).and_then(|_| db::save_config(db, cfg)) {
        eprintln!("could not save: {e}");
    }
    let oldest = now() - 8 * 86400;
    tracker.spans.retain(|s| s.dirty || s.end > oldest);
}

fn pet(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("pet")
}

fn track(app: AppHandle) {
    let shared = app.state::<Shared>();
    let claude = agent::folder(&app.path().home_dir().unwrap_or_default());
    let transcripts = claude.join("projects");
    let (mut code_at, mut before) = (0, 0);
    for n in 0u64.. {
        std::thread::sleep(Duration::from_secs(TICK as u64));
        let Some(hwnd) = pet(&app).and_then(|w| w.hwnd().ok()) else { continue };
        let fg = win::foreground(hwnd);
        if n % 5 == 0 && fg.app.as_deref().is_some_and(is_coding) {
            code_at = win::newest_transcript(&transcripts);
        }
        let t = now();
        let listen = { let i = shared.get(); (!i.cfg.paused).then(|| i.cfg.excluded.clone()) };
        let playing = listen.as_ref().is_some_and(|excluded| win::playing(excluded));
        let headphones = listen.is_some() && win::headphones();
        let state = {
            let mut guard = shared.get();
            let inner = &mut *guard;
            inner.covered = fg.locked || (fg.fullscreen && inner.cfg.hide_fullscreen);
            let sample = Sample { idle: win::idle_secs(), locked: fg.locked, app: fg.app, code_at };
            inner.tracker.tick(t, sample, &inner.cfg);
            if n % 15 == 0 {
                flush(inner);
            }
            let (tr, cfg) = (&inner.tracker, &inner.cfg);
            let strain = tr.strain(t, cfg);
            json!({
                "active": tr.active,
                "paused": cfg.paused,
                "last_input": tr.last_input(),
                "away": t - tr.last_input(),
                "strain": strain,
                "level": level(strain, cfg),
                "stages": cfg.stages,
                "session": tr.session_start(t, cfg).map_or(0, |s| t - s),
                "coding": tr.app.as_deref().is_some_and(is_coding),
                "today": tr.active_since(days()[6]),
                "break_secs": cfg.break_min * 60,
                "playing": playing,
                "headphones": headphones,
                "bubbles": cfg.bubbles,
                "voice": cfg.voice,
                "character": cfg.character,
                "outfit": cfg.outfit,
            })
        };
        let _ = app.emit_to("pet", "state", state);
        if !win::on_a_monitor(hwnd) {
            place_pet(&app, None);
        }
        apply_visibility(&app);
        daily(&app, false);
        let (looking, thoughts) = {
            let i = shared.get();
            (i.cfg.clones && !i.cfg.paused && !i.covered && i.hidden_until <= t, i.cfg.thoughts)
        };
        let own = app.state::<Agent>().session();
        let crew = if looking { agent::workers(&claude, own.as_deref(), thoughts, win::is_claude) } else { vec![] };
        let left = show_clones(&app, &crew, before == 0 || !looking);
        let _ = app.emit_to("pet", "team", json!({ "n": crew.len(), "left": left }));
        before = crew.len();
    }
}

/// One small copy of Deskling per working Claude Code session or helper agent, in a click-through window beside the original.
/// `gone` says that the copies have had time to wave goodbye. Returns whether they are on the left of Deskling.
fn show_clones(app: &AppHandle, crew: &[agent::Worker], gone: bool) -> bool {
    let window = app.get_webview_window("clones");
    if crew.is_empty() && (gone || window.is_none()) {
        let _ = window.map(|w| w.destroy());
        return true;
    }
    if window.is_none() {
        let built = WebviewWindowBuilder::new(app, "clones", WebviewUrl::App("clones.html".into()))
            .additional_browser_args(BROWSER_ARGS)
            .title("Deskling")
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focusable(false)
            .visible(false)
            .build();
        match built.and_then(|w| w.set_ignore_cursor_events(true).map(|_| w)) {
            Ok(w) => {
                place_clones(app);
                let _ = w.show();
            }
            Err(e) => {
                eprintln!("could not show the clones: {e}");
                return true;
            }
        }
    }
    let left = place_clones(app);
    let (character, outfit) = {
        let shared = app.state::<Shared>();
        let i = shared.get();
        (i.cfg.character.clone(), i.cfg.outfit.clone())
    };
    let _ = app.emit_to("clones", "clones", json!({ "crew": crew, "left": left, "chat": chat_over(app), "character": character, "outfit": outfit }));
    left
}

/// The part of the clones' window that the open chat reaches. They are always in front, so they make room for it.
fn chat_over(app: &AppHandle) -> Option<[f64; 2]> {
    let rect = |label| {
        let w = app.get_webview_window(label).filter(|w| !w.is_minimized().unwrap_or(false))?;
        let (p, s) = (w.outer_position().ok()?, w.outer_size().ok()?);
        Some([p.x, p.y, p.x + s.width as i32, p.y + s.height as i32])
    };
    overlap(rect("clones")?, rect("chat")?)
}

/// From where to where `b` covers `a`, as parts of its width. Both are left, top, right, bottom.
fn overlap(a: [i32; 4], b: [i32; 4]) -> Option<[f64; 2]> {
    let edge = (a[3] - a[1]) / 12; // a window's invisible border is not in the way
    let part = |x: i32| (x.clamp(a[0], a[2]) - a[0]) as f64 / (a[2] - a[0]) as f64;
    (b[0] < a[2] && b[2] > a[0] && b[1] < a[3] - edge && b[3] > a[1] + edge).then(|| [part(b[0]), part(b[2])])
}

/// Keeps the clones on the roomier side of Deskling, on the same ground. Returns whether that is the left.
fn place_clones(app: &AppHandle) -> bool {
    let place = || {
        let (w, p) = (app.get_webview_window("clones")?, pet(app)?);
        let (pos, size, m) = (p.outer_position().ok()?, p.outer_size().ok()?, p.current_monitor().ok()??);
        let (pw, ph) = (size.width as i32, size.height as i32);
        // 2.1 by 0.58 times Deskling's own window. Mirrors clones.js.
        let (cw, ch) = (pw * 21 / 10, ph * 84 / 145);
        let left = pos.x + pw / 2 > m.position().x + m.size().width as i32 / 2;
        let x = if left { pos.x + pw / 8 - cw } else { pos.x + pw * 7 / 8 };
        w.set_position(PhysicalPosition::new(x, pos.y + ph - ch)).ok()?;
        w.set_size(PhysicalSize::new(cw as u32, ch as u32)).ok()?;
        Some(left)
    };
    place().unwrap_or(true)
}

/// Lets clicks through everywhere except on Deskling, and tells it where the cursor is.
fn follow_cursor(app: AppHandle) {
    let mut last = (0, 0);
    let mut solid: Option<bool> = None;
    loop {
        std::thread::sleep(Duration::from_millis(50));
        let Some(w) = pet(&app) else { continue };
        let Ok(hwnd) = w.hwnd() else { continue };
        let shared = app.state::<Shared>();
        let hidden = {
            let i = shared.get();
            i.covered || i.hidden_until > now()
        };
        if hidden {
            std::thread::sleep(Duration::from_millis(500));
            continue;
        }
        let (c, r) = (win::cursor(), win::window_rect(hwnd));
        let (w_px, h_px) = ((r.right - r.left) as f64, (r.bottom - r.top) as f64);
        if (c.x - r.left, c.y - r.top) == last || w_px <= 0.0 {
            continue;
        }
        last = (c.x - r.left, c.y - r.top);
        let (x, y) = (last.0 as f64 / w_px, last.1 as f64 / h_px);
        let (bw, bh) = *BODY.lock().unwrap_or_else(|e| e.into_inner());
        // A box with round corners, standing on the ground.
        let over = ((x - 0.5) / (bw / 2.0)).powi(4) + ((y - GROUND + bh / 2.0) / (bh / 2.0)).powi(4) <= 1.0;
        let b = *BUTTONS.lock().unwrap_or_else(|e| e.into_inner());
        let over = over || (b[0]..b[2]).contains(&x) && (b[1]..b[3]).contains(&y);
        if solid != Some(over) && !(solid == Some(true) && win::mouse_down()) {
            if w.set_ignore_cursor_events(!over).is_ok() {
                solid = Some(over);
            }
        }
        let _ = app.emit_to("pet", "cursor", json!({ "x": x, "y": y, "over": over }));
    }
}

fn voice_dir(app: &AppHandle) -> std::path::PathBuf {
    app.path().app_local_data_dir().unwrap_or_default().join("voice")
}

/// Prepares the daily update once the user is back at work, and offers it after five minutes.
fn daily(app: &AppHandle, asked: bool) {
    let (day, t) = (day::today(Local::now()), now());
    let shared = app.state::<Shared>();
    let mut guard = shared.get();
    let i = &mut *guard;
    if asked {
        // An update from this morning is old news: collect it again.
        if i.daily.ready && t - i.daily.made > 3600 { i.daily = Daily::default(); }
        (i.daily.asked, i.daily.offered, i.daily.wait) = (true, false, 0);
        if !i.daily.ready {
            let _ = app.emit_to("pet", "daily", json!({ "soon": true, "voice": i.cfg.voice && voice::installed(&voice_dir(app)) }));
        }
    } else if !i.cfg.daily || i.cfg.told == day {
        if !i.daily.asked { return; }
    }
    let busy = if i.tracker.active { i.tracker.session_start(t, &i.cfg).map_or(0, |s| t - s) } else { 0 };
    if i.daily.day != day && (i.daily.asked || busy >= 60) {
        i.daily = Daily { day: day.clone(), asked: i.daily.asked, ..Daily::default() };
        let app = app.clone();
        std::thread::spawn(move || prepare(&app, day));
    } else if i.daily.ready && !i.daily.offered && !i.covered && i.hidden_until <= t && t >= i.daily.wait && (i.daily.asked || busy >= 300) {
        i.daily.offered = true;
        let e = json!({ "ask": !i.daily.asked, "lines": i.daily.lines });
        drop(guard);
        let _ = app.emit_to("pet", "daily", e);
    }
}

fn prepare(app: &AppHandle, today: String) {
    let (cfg, yesterday) = {
        let shared = app.state::<Shared>();
        let i = shared.get();
        (i.cfg.clone(), i.tracker.stats(now(), &days(), &i.cfg)["week"][5]["active"].as_f64().unwrap_or(0.0))
    };
    let at = Local::now();
    let asked = (cfg.daily_claude && agent::ON).then(|| {
        let (home, day) = (app.path().home_dir().unwrap_or_default(), at.format("%A %F").to_string());
        std::thread::spawn(move || agent::daily(&home, &day))
    });
    let mut lines = vec![day::greeting(at)];
    lines.extend(day::weather());
    let mut news = asked.and_then(|a| a.join().ok()?).map(|v| day::from_claude(&v)).unwrap_or_default();
    let last = if news.last().is_some_and(|l| l.starts_with("Something new")) { news.pop() } else { None };
    lines.extend(news);
    if !cfg.videos.is_empty() {
        lines.extend(day::videos(std::path::Path::new(&cfg.videos), at));
    }
    lines.extend(day::work(yesterday));
    lines.extend(last);
    let dir = voice_dir(app);
    let speak = cfg.voice && voice::installed(&dir);
    let sounds = lines.iter().map(|l| speak.then(|| voice::make(&dir, l)).flatten()).collect();
    let shared = app.state::<Shared>();
    let mut i = shared.get();
    if i.daily.day == today {
        i.daily = Daily { lines, sounds, ready: true, made: now(), day: today, asked: i.daily.asked, offered: false, wait: i.daily.wait };
    }
}

/// The user's answer to the offer: hear it now, later, or not today.
#[tauri::command]
fn daily_answer(shared: State<Shared>, answer: String) {
    let mut i = shared.get();
    if answer == "later" {
        i.daily.offered = false;
        i.daily.wait = now() + 1800;
        return;
    }
    i.daily.asked = false;
    i.cfg.told = day::today(Local::now());
    flush(&mut i);
}

#[tauri::command]
fn daily_sound(shared: State<Shared>, line: usize) -> Result<tauri::ipc::Response, String> {
    let i = shared.get();
    i.daily.sounds.get(line).cloned().flatten().map(tauri::ipc::Response::new).ok_or("no sound".into())
}

/// Downloads the voice for new sentences, after the user pressed the button that says so.
#[tauri::command]
async fn voice_install(app: AppHandle, window: tauri::Window) -> Result<(), String> {
    if window.label() != "dash" { return Err("Not available".into()); }
    let dir = voice_dir(&app);
    tauri::async_runtime::spawn_blocking(move || voice::install(&dir)).await.map_err(|e| e.to_string())?
}

fn apply_visibility(app: &AppHandle) {
    let show = {
        let shared = app.state::<Shared>();
        let i = shared.get();
        !i.covered && i.hidden_until <= now()
    };
    let Some(w) = pet(app) else { return };
    if w.is_visible().unwrap_or(show) != show {
        let _ = if show { w.show() } else { w.hide() };
        let _ = app.emit_to("pet", "visible", show);
        refresh_tray(app);
    }
}

fn hide_for(app: &AppHandle, secs: i64) {
    app.state::<Shared>().get().hidden_until = now().saturating_add(secs);
    apply_visibility(app);
}

/// Put Deskling at `pos`, or in the bottom right corner when that is off every screen.
fn place_pet(app: &AppHandle, pos: Option<(i32, i32)>) {
    let Some(w) = pet(app) else { return };
    let Ok(size) = w.outer_size() else { return };
    let (sw, sh) = (size.width as i32, size.height as i32);
    let visible = pos.filter(|p| {
        let (cx, cy) = (p.0 + sw / 2, p.1 + sh * 7 / 10);
        w.available_monitors().unwrap_or_default().iter().any(|m| {
            let a = m.work_area();
            (a.position.x..a.position.x + a.size.width as i32).contains(&cx)
                && (a.position.y..a.position.y + a.size.height as i32).contains(&cy)
        })
    });
    let corner = || {
        let m = w.primary_monitor().ok()??;
        let a = m.work_area();
        Some((a.position.x + a.size.width as i32 - sw - 16, a.position.y + a.size.height as i32 - sh))
    };
    if let Some((x, y)) = visible.or_else(corner) {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

fn resize_pet(app: &AppHandle, size: f64) {
    let Some(w) = pet(app) else { return };
    let (Ok(pos), Ok(old)) = (w.outer_position(), w.outer_size()) else { return };
    let scale = w.scale_factor().unwrap_or(1.0);
    let (nw, nh) = ((PET_W * size * scale) as i32, (PET_H * size * scale) as i32);
    let _ = w.set_size(LogicalSize::new(PET_W * size, PET_H * size));
    // Grow from the feet, so Deskling stays where it sits.
    let _ = w.set_position(PhysicalPosition::new(
        pos.x + (old.width as i32 - nw) / 2,
        pos.y + old.height as i32 - nh,
    ));
}

/// Creating a window from the main thread's own event handler deadlocks on Windows, hence the thread.
fn open_window(app: &AppHandle, label: &'static str, hash: &'static str) {
    let app = app.clone();
    std::thread::spawn(move || {
        if let Some(w) = app.get_webview_window(label) {
            if label == "panel" {
                let _ = w.destroy();
            } else {
                let _ = w.unminimize();
                let _ = w.set_focus();
                let _ = app.emit_to(label, "tab", hash);
            }
            return;
        }
        let b = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(format!("{label}.html{hash}").into()))
            .additional_browser_args(BROWSER_ARGS);
        let built = if label == "panel" {
            const W: f64 = 330.0;
            const H: f64 = 720.0;
            let (x, y) = beside_pet(&app, W, H);
            b.title("Deskling")
                .inner_size(W, H)
                .position(x, y)
                .decorations(false)
                .resizable(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .build()
        } else if label == "chat" {
            // Above the clones, so they never sit on the buttons.
            let above = PET_H * app.state::<Shared>().get().cfg.size * 84.0 / 145.0;
            let (x, y) = beside_pet(&app, 440.0, 660.0 + above);
            b.title("Chat with Deskling").inner_size(440.0, 660.0).min_inner_size(340.0, 420.0).position(x, y).build()
        } else {
            b.title("Deskling").inner_size(980.0, 760.0).min_inner_size(560.0, 480.0).center().build()
        };
        match built {
            Ok(w) => drop(w.set_focus()),
            Err(e) => eprintln!("could not open {label}: {e}"),
        }
    });
}

/// Logical position for a panel next to Deskling, kept on the same screen.
fn beside_pet(app: &AppHandle, w: f64, h: f64) -> (f64, f64) {
    let place = || {
        let p = pet(app)?;
        let m = p.current_monitor().ok()??;
        let s = m.scale_factor();
        let (pos, size) = (p.outer_position().ok()?, p.outer_size().ok()?);
        let (px, py) = (pos.x as f64 / s, pos.y as f64 / s);
        let (pw, ph) = (size.width as f64 / s, size.height as f64 / s);
        let a = m.work_area();
        let (ax, ay) = (a.position.x as f64 / s, a.position.y as f64 / s);
        let (aw, ah) = (a.size.width as f64 / s, a.size.height as f64 / s);
        let left = px + pw * 0.12 - w;
        let x = if left >= ax + 8.0 { left } else { px + pw * 0.88 };
        let y = (py + ph - h).clamp(ay + 8.0, (ay + ah - h - 8.0).max(ay + 8.0));
        Some((x.min(ax + aw - w - 8.0), y))
    };
    place().unwrap_or((80.0, 80.0))
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let (paused, voice, hidden, size, character, outfit) = {
        let shared = app.state::<Shared>();
        let i = shared.get();
        (i.cfg.paused, i.cfg.voice, i.hidden_until > now(), i.cfg.size, i.cfg.character.clone(), i.cfg.outfit.clone())
    };
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let check = |id: &str, text: &str, on| CheckMenuItem::with_id(app, id, text, true, on, None::<&str>);
    let menu = Menu::new(app)?;
    if agent::ON {
        menu.append(&item("chat", "Chat with Deskling")?)?;
    }
    menu.append(&item("dash", "Open dashboard")?)?;
    menu.append(&item("settings", "Settings")?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&check("mute", "Mute his voice", !voice)?)?;
    menu.append(&check("pause", "Pause monitoring", paused)?)?;
    if hidden {
        menu.append(&item("show", "Show Deskling")?)?;
    } else {
        menu.append(&item("daily", "My daily update")?)?;
        menu.append(&item("joke", "Tell me a joke")?)?;
        menu.append(&item("boss", "Crack the whip")?)?;
        menu.append(&item("nap", "Hide for 30 minutes")?)?;
        menu.append(&item("hide", "Hide until I bring it back")?)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    for (id, text) in CHARACTERS {
        menu.append(&check(&format!("cast:{id}"), text, character == id)?)?;
    }
    if character == CHARACTERS[0].0 {
        let clothes = Submenu::new(app, "Outfit", true)?;
        for (id, text) in OUTFITS {
            clothes.append(&check(&format!("wear:{id}"), text, outfit == id)?)?;
        }
        menu.append(&clothes)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    for (id, text, s) in [("size0.75", "Small", 0.75), ("size1", "Medium", 1.0), ("size1.4", "Large", 1.4)] {
        menu.append(&check(id, text, (size - s).abs() < 0.01)?)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&item("quit", "Quit Deskling")?)?;
    Ok(menu)
}

fn refresh_tray(app: &AppHandle) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("deskling"), build_menu(app)) {
        let _ = tray.set_menu(Some(menu));
    }
}

/// Lets him talk out loud, or only show his bubbles. Takes effect in the middle of a word.
fn talk(app: &AppHandle, on: bool) {
    let shared = app.state::<Shared>();
    let mut i = shared.get();
    i.cfg.voice = on;
    flush(&mut i);
    drop(i);
    let _ = app.emit_to("pet", "voice", on);
}

#[tauri::command]
fn set_voice(app: AppHandle, on: bool) {
    talk(&app, on);
    refresh_tray(&app);
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "chat" => open_window(app, "chat", ""),
        "dash" => open_window(app, "dash", ""),
        "settings" => open_window(app, "dash", "#settings"),
        "pause" => {
            let shared = app.state::<Shared>();
            let mut i = shared.get();
            i.cfg.paused = !i.cfg.paused;
            flush(&mut i);
        }
        "mute" => {
            let on = app.state::<Shared>().get().cfg.voice;
            talk(app, !on);
        }
        "boss" => {
            let _ = app.emit_to("pet", "boss", ());
        }
        "daily" => daily(app, true),
        "joke" => {
            let _ = app.emit_to("pet", "joke", ());
        }
        "show" => hide_for(app, 0),
        "nap" => hide_for(app, 1800),
        "hide" => hide_for(app, i64::MAX),
        "quit" => app.exit(0),
        _ => {
            if let Some(id) = id.strip_prefix("cast:") {
                app.state::<Shared>().get().cfg.character = id.into();
            }
            if let Some(id) = id.strip_prefix("wear:") {
                app.state::<Shared>().get().cfg.outfit = id.into();
            }
            if let Some(size) = id.strip_prefix("size").and_then(|s| s.parse().ok()) {
                app.state::<Shared>().get().cfg.size = size;
                resize_pet(app, size);
            }
        }
    }
    refresh_tray(app);
}

#[tauri::command]
fn get_stats(shared: State<Shared>) -> Value {
    let i = shared.get();
    i.tracker.stats(now(), &days(), &i.cfg)
}

#[tauri::command]
fn get_config(app: AppHandle, shared: State<Shared>) -> Value {
    json!({ "cfg": shared.get().cfg, "characters": CHARACTERS, "outfits": OUTFITS, "chat": agent::ON, "live": voice::installed(&voice_dir(&app)), "autostart": app.autolaunch().is_enabled().unwrap_or(false) })
}

#[tauri::command]
async fn set_config(app: AppHandle, cfg: Config, autostart: bool) -> Result<Config, String> {
    let (cfg, resized) = {
        let shared = app.state::<Shared>();
        let mut i = shared.get();
        let new = Config { pos: i.cfg.pos, told: i.cfg.told.clone(), ..cfg.sane() };
        let resized = new.size != i.cfg.size;
        i.cfg = new.clone();
        db::save_config(&i.db, &new).map_err(|e| format!("Could not save settings: {e}"))?;
        (new, resized)
    };
    if resized {
        resize_pet(&app, cfg.size);
    }
    refresh_tray(&app);
    let launch = app.autolaunch();
    if launch.is_enabled().unwrap_or(false) != autostart {
        if autostart { launch.enable() } else { launch.disable() }
            .map_err(|e| format!("Could not change start with Windows: {e}"))?;
    }
    Ok(cfg)
}

#[tauri::command]
async fn show(app: AppHandle, label: String) {
    match label.as_str() {
        "panel" => open_window(&app, "panel", ""),
        "settings" => open_window(&app, "dash", "#settings"),
        "chat" if agent::ON => open_window(&app, "chat", ""),
        _ => {
            if let Some(p) = app.get_webview_window("panel") {
                let _ = p.destroy();
            }
            open_window(&app, "dash", "");
        }
    }
}

/// Only the chat window may talk to Claude or answer for the user.
fn chat_only(w: &tauri::Window) -> Result<(), String> {
    if agent::ON && w.label() == "chat" { Ok(()) } else { Err("Not available".into()) }
}

#[tauri::command]
async fn chat_send(app: AppHandle, window: tauri::Window, agent: State<'_, Agent>, folder: String, text: String, carry: Option<bool>) -> Result<bool, String> {
    chat_only(&window)?;
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    agent.send(&home, &folder, &text, carry, move |event| {
        let _ = app.emit_to("chat", "agent", &event);
        let looking = app.get_webview_window("chat").and_then(|w| w.hwnd().ok()).is_some_and(win::is_front);
        if !looking && event["k"] != "text" && event["more"] != true {
            let _ = app.emit_to("pet", "agent", &event["k"]);
        }
    })
}

#[tauri::command]
async fn chat_answer(window: tauri::Window, agent: State<'_, Agent>, id: String, allow: bool) -> Result<(), String> {
    chat_only(&window)?;
    agent.answer(&id, allow)
}

#[tauri::command]
async fn chat_status(app: AppHandle, window: tauri::Window) -> Result<serde_json::Value, String> {
    chat_only(&window)?;
    let home = home(app)?;
    tauri::async_runtime::spawn_blocking(move || agent::status(&home)).await.map_err(|e| e.to_string())
}

/// Returns when the sign-in window has closed.
#[tauri::command]
async fn chat_login(app: AppHandle, window: tauri::Window, api: bool) -> Result<(), String> {
    chat_only(&window)?;
    let home = home(app)?;
    tauri::async_runtime::spawn_blocking(move || agent::login(&home, api)).await.map_err(|e| e.to_string())?
}

/// Stops the work; `forget` also starts a new conversation.
#[tauri::command]
async fn chat_stop(window: tauri::Window, agent: State<'_, Agent>, forget: bool) -> Result<(), String> {
    chat_only(&window)?;
    if forget { agent.reset() } else { agent.stop() }
    Ok(())
}

#[tauri::command]
fn home(app: AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().home_dir().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_body(w: f64, h: f64) {
    *BODY.lock().unwrap_or_else(|e| e.into_inner()) = (w.clamp(0.1, 1.0), h.clamp(0.1, 1.0));
}

#[tauri::command]
fn set_buttons(area: [f64; 4]) {
    *BUTTONS.lock().unwrap_or_else(|e| e.into_inner()) = area;
}

#[tauri::command]
fn pet_menu(app: AppHandle, window: tauri::Window) -> Result<(), String> {
    build_menu(&app).and_then(|m| m.popup(window)).map_err(|e| e.to_string())
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_local_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    // Until 0.1.5 the app was called Muse. The file and the identifier keep that name, so nobody loses their data.
    let conn = db::open(&dir.join("muse.db"))?;
    let cfg = db::load_config(&conn);
    let (spans, next_id) = db::load(&conn, now() - 8 * 86400)?;
    let (size, pos) = (cfg.size, cfg.pos);
    let tracker = Tracker { spans, next_id, ..Default::default() };
    app.manage(Shared(Mutex::new(Inner { cfg, tracker, db: conn, hidden_until: 0, covered: false, daily: Daily::default() })));

    let handle = app.handle().clone();
    WebviewWindowBuilder::new(app, "pet", WebviewUrl::App("pet.html".into()))
        .additional_browser_args(BROWSER_ARGS)
        .title("Deskling")
        .inner_size(PET_W * size, PET_H * size)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .visible(false)
        .build()?;
    place_pet(&handle, pos);

    TrayIconBuilder::with_id("deskling")
        .icon(app.default_window_icon().ok_or("missing icon")?.clone())
        .tooltip("Deskling")
        .menu(&build_menu(&handle)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| on_menu(app, e.id().as_ref()))
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                let app = tray.app_handle();
                let hidden = app.state::<Shared>().get().hidden_until > now();
                hide_for(app, if hidden { 0 } else { i64::MAX });
            }
        })
        .build(app)?;

    let (a, b) = (handle.clone(), handle);
    std::thread::spawn(move || track(a));
    std::thread::spawn(move || follow_cursor(b));
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| hide_for(app, 0)))
        .plugin(tauri_plugin_autostart::init(Default::default(), None))
        .invoke_handler(tauri::generate_handler![get_stats, get_config, set_config, show, set_body, set_buttons, daily_answer, daily_sound, voice_install, set_voice, pet_menu, home, chat_send, chat_answer, chat_stop, chat_status, chat_login])
        .manage(Agent::default())
        .setup(setup)
        .on_window_event(|w, e| match (w.label(), e) {
            ("pet", WindowEvent::Moved(p)) => {
                if let Some(s) = w.try_state::<Shared>() {
                    s.get().cfg.pos = Some((p.x, p.y));
                }
                place_clones(w.app_handle());
            }
            ("pet", WindowEvent::CloseRequested { api, .. }) => api.prevent_close(),
            // Nobody is left to say yes or no.
            ("chat", WindowEvent::Destroyed) => w.state::<Agent>().reset(),
            ("panel", WindowEvent::Focused(false)) => drop(w.destroy()),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("Deskling could not start")
        .run(|app, e| match e {
            // Closing the dashboard must not quit Deskling; only an explicit quit carries a code.
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            RunEvent::Exit => flush(&mut app.state::<Shared>().get()),
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::overlap;

    #[test]
    fn finds_what_the_chat_covers() {
        let clones = [1000, 500, 1400, 620];
        assert_eq!(overlap(clones, [1200, 300, 1700, 900]), Some([0.5, 1.0]));
        assert_eq!(overlap(clones, [900, 300, 1100, 900]), Some([0.0, 0.25]));
        assert_eq!(overlap(clones, [1400, 300, 1700, 900]), None); // beside them
        assert_eq!(overlap(clones, [1000, 100, 1400, 508]), None); // above them, touching with its border
    }
}
