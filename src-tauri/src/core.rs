//! Turns raw samples into time spans, and spans into tiredness and statistics.
//! No OS calls here: every function takes `now`, so tests run on simulated time.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// A longer poll gap than this means the laptop slept or Deskling was not running.
const MAX_TICK_GAP: i64 = 30;
/// Longer absences are "gone", not a break, so a night does not ruin the averages.
const MAX_BREAK: i64 = 3 * 3600;
/// Claude Code can be quiet this long (thinking, running a tool) and still be in use.
const CODE_QUIET: i64 = 300;

/// Id and menu name. The drawings are in ui/adnan.js, ui/adnan3d.js and ui/moth.js.
pub const CHARACTERS: [(&str, &str); 3] = [("adnan", "Adnan"), ("adnan3d", "Adnan 3D"), ("moth", "Moth")];
/// Adnan's clothes; each is a picture in ui/adnan/, listed in FITS in ui/adnan.js.
pub const OUTFITS: [(&str, &str); 14] = [
    ("hoodie", "Hoodie"), ("headphones", "Hoodie and headphones"), ("watch", "Hoodie and watch"),
    ("shirt", "Navy shirt"), ("casual", "Casual"), ("office", "Office"), ("formal", "Formal"),
    ("tech", "Tech jacket"), ("winter", "Winter"), ("traditional", "Shalwar kameez"), ("workout", "Workout"),
    ("travel", "Travel"), ("home", "Home"), ("gaming", "Gaming"),
];

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// Minutes of strain at which Deskling gets slightly tired, sleepy, exhausted.
    pub stages: [i64; 3],
    /// Minutes of rest that recover fully from "sleepy".
    pub rest_min: i64,
    pub idle_secs: i64,
    pub break_min: i64,
    pub excluded: Vec<String>,
    pub paused: bool,
    pub bubbles: bool,
    /// Show a clone for each working Claude Code session and helper.
    pub clones: bool,
    /// Show what each of them is doing. Reads the logs of Claude Code, so off until the user wants it.
    pub thoughts: bool,
    pub voice: bool,
    /// The daily update: weather, videos, work time.
    pub daily: bool,
    /// Also ask Claude, once a day, for today's calendar and something new.
    pub daily_claude: bool,
    /// Folder of the video project to look at, or empty.
    pub videos: String,
    /// The day of the last update that was told or skipped.
    pub told: String,
    pub hide_fullscreen: bool,
    pub character: String,
    pub outfit: String,
    pub size: f64,
    pub pos: Option<(i32, i32)>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            stages: [60, 120, 180],
            rest_min: 15,
            idle_secs: 120,
            break_min: 5,
            excluded: vec![],
            paused: false,
            bubbles: true,
            clones: true,
            thoughts: false,
            voice: false,
            daily: false,
            daily_claude: false,
            videos: String::new(),
            told: String::new(),
            hide_fullscreen: true,
            character: CHARACTERS[0].0.into(),
            outfit: OUTFITS[0].0.into(),
            size: 1.0,
            pos: None,
        }
    }
}

impl Config {
    /// Settings come from a form or an old database; keep them usable.
    pub fn sane(mut self) -> Self {
        self.stages[0] = self.stages[0].clamp(5, 600);
        self.stages[1] = self.stages[1].clamp(self.stages[0] + 1, 720);
        self.stages[2] = self.stages[2].clamp(self.stages[1] + 1, 840);
        self.rest_min = self.rest_min.clamp(1, 120);
        self.idle_secs = self.idle_secs.clamp(30, 1800);
        self.break_min = self.break_min.clamp((self.idle_secs + 59) / 60, 60);
        if !CHARACTERS.iter().any(|c| c.0 == self.character) {
            self.character = CHARACTERS[0].0.into();
        }
        if !OUTFITS.iter().any(|o| o.0 == self.outfit) {
            self.outfit = OUTFITS[0].0.into();
        }
        self.size = if self.size.is_finite() { self.size.clamp(0.5, 2.0) } else { 1.0 };
        self
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    /// Laptop awake and unlocked.
    On,
    /// The user is at the laptop (last input is recent).
    Active,
    /// Keyboard or mouse actually moving.
    Hands,
    /// Foreground app while active.
    App,
    /// Working with Claude Code (estimated).
    Code,
}

#[derive(Clone, Debug)]
pub struct Span {
    pub id: i64,
    pub kind: Kind,
    pub app: String,
    pub start: i64,
    pub end: i64,
    pub dirty: bool,
}

pub struct Sample {
    pub idle: i64,
    pub locked: bool,
    pub app: Option<String>,
    /// When a Claude Code transcript was last written to.
    pub code_at: i64,
}

#[derive(Default)]
pub struct Tracker {
    pub spans: Vec<Span>,
    pub next_id: i64,
    pub active: bool,
    pub app: Option<String>,
    pub last: i64,
}

pub fn is_claude(app: &str) -> bool {
    app == "Claude" || app == "Claude Code"
}

pub fn is_coding(app: &str) -> bool {
    is_claude(app)
        || matches!(
            app,
            "Android Studio" | "VS Code" | "Cursor" | "Windsurf" | "Visual Studio" | "IntelliJ IDEA" | "PyCharm"
                | "WebStorm" | "Rider" | "Zed" | "Sublime Text" | "Notepad++" | "Vim" | "Terminal" | "GitHub Desktop"
                | "Docker Desktop" | "Postman" | "Blender" | "Unity" | "Figma"
        )
}

impl Tracker {
    fn extend(&mut self, kind: Kind, app: &str, start: i64, end: i64, max_gap: i64) {
        let start = start.min(end);
        if let Some(s) = self.spans.iter_mut().rev().find(|s| s.kind == kind && s.app == app) {
            if start - s.end <= max_gap {
                s.dirty |= end > s.end;
                s.end = s.end.max(end);
                return;
            }
        }
        self.next_id += 1;
        self.spans.push(Span { id: self.next_id, kind, app: app.into(), start, end, dirty: true });
    }

    pub fn tick(&mut self, now: i64, s: Sample, cfg: &Config) {
        let dt = now - self.last;
        let prev = if (0..=MAX_TICK_GAP).contains(&dt) { self.last } else { now };
        self.last = now;
        let was_active = self.active && prev < now;
        self.active = !s.locked && !cfg.paused && s.idle < cfg.idle_secs;
        if s.locked || cfg.paused {
            self.app = None;
            return;
        }
        self.extend(Kind::On, "", prev, now, 0);
        if !self.active {
            return;
        }
        // Spans end at the last input, so trailing idle time is never counted.
        let end = now - s.idle;
        self.extend(Kind::Active, "", prev, end, cfg.idle_secs);
        if s.idle <= now - prev {
            self.extend(Kind::Hands, "", prev, now, 0);
        }
        let app = s.app.filter(|a| !cfg.excluded.contains(a));
        if let Some(a) = &app {
            // -1 forces a new span: coming back to an app is a new visit.
            let same = was_active && self.app.as_ref() == Some(a);
            let (from, gap) = if same { (prev, cfg.idle_secs) } else { (prev, i64::MIN) };
            self.extend(Kind::App, a, from, end, gap);
            if is_coding(a) && now - s.code_at < CODE_QUIET && !cfg.excluded.iter().any(|e| e == "Claude Code") {
                self.extend(Kind::Code, "", from, end, gap); // same gap as the app, so a trip elsewhere is not counted
            }
        }
        self.app = app;
    }

    fn of(&self, kind: Kind) -> impl Iterator<Item = (i64, i64)> + '_ {
        self.spans.iter().filter(move |s| s.kind == kind).map(|s| (s.start, s.end))
    }

    /// Minutes of accumulated strain: rises 1:1 with activity, drains faster during rest.
    pub fn strain(&self, now: i64, cfg: &Config) -> f64 {
        let rate = cfg.stages[1] as f64 / cfg.rest_min as f64;
        let cap = (cfg.stages[2] + 60) as f64 * 60.0;
        let mut strain = 0.0;
        let mut at = 0;
        for (s, e) in self.of(Kind::Active).filter(|x| x.1 > now - 86400).chain([(now, now)]) {
            if s - at >= cfg.idle_secs {
                strain = f64::max(0.0, strain - (s - at) as f64 * rate);
            }
            strain = f64::min(cap, strain + (e - s) as f64);
            at = e;
        }
        strain / 60.0
    }

    pub fn last_input(&self) -> i64 {
        self.of(Kind::Active).last().map_or(0, |s| s.1)
    }

    pub fn active_since(&self, t: i64) -> i64 {
        total(&clip(self.of(Kind::Active), t, i64::MAX))
    }

    /// Start of the current continuous session, if the user is not on a break.
    pub fn session_start(&self, now: i64, cfg: &Config) -> Option<i64> {
        let gap = cfg.break_min * 60;
        merge(self.of(Kind::Active), gap).last().filter(|s| now - s.1 < gap).map(|s| s.0)
    }

    /// `days`: eight local midnights, oldest first; `days[6]` is today, `days[7]` tomorrow.
    pub fn stats(&self, now: i64, days: &[i64; 8], cfg: &Config) -> Value {
        let gap = cfg.break_min * 60;
        let (t0, t1) = (days[6], days[7]);
        let today = |k| clip(self.of(k), t0, t1);
        let active = today(Kind::Active);
        let sessions = merge(active.iter().copied(), gap);
        let breaks: Vec<i64> =
            sessions.windows(2).map(|w| w[1].0 - w[0].1).filter(|b| *b <= MAX_BREAK).collect();
        let last_break_end = sessions.windows(2).rev().find(|w| w[1].0 - w[0].1 <= MAX_BREAK).map(|w| w[1].0);
        let start = self.session_start(now, cfg);
        let strain = self.strain(now, cfg);

        let mut apps: Vec<(String, i64, i64)> = vec![];
        for s in self.spans.iter().filter(|s| s.kind == Kind::App) {
            let len = s.end.min(t1) - s.start.max(t0);
            if s.end < t0 || s.start >= t1 {
                continue;
            }
            match apps.iter_mut().find(|a| a.0 == s.app) {
                Some(a) => {
                    a.1 += len;
                    a.2 += 1;
                }
                None => apps.push((s.app.clone(), len, 1)),
            }
        }
        apps.sort_by_key(|a| -a.1);

        let app_spans = |f: fn(&str) -> bool, a, b| {
            clip(self.spans.iter().filter(|s| s.kind == Kind::App && f(&s.app)).map(|s| (s.start, s.end)), a, b)
        };
        let claude = app_spans(is_claude, t0, t1);
        let claude_sessions = merge(claude.iter().copied(), gap);
        let current_claude = claude_sessions
            .last()
            .filter(|s| now - s.1 < gap && self.app.as_deref().is_some_and(is_claude))
            .map(|s| now - s.0);
        let code = today(Kind::Code);

        let hours_of = |spans: &[(i64, i64)], day: i64| -> Vec<i64> {
            (0..24).map(|h| total(&clip(spans.iter().copied(), day + h * 3600, day + (h + 1) * 3600))).collect()
        };
        let week: Vec<Value> = (0..7)
            .map(|i| {
                let a = clip(self.of(Kind::Active), days[i], days[i + 1]);
                json!({
                    "day": days[i],
                    "active": total(&a),
                    "coding": total(&app_spans(is_coding, days[i], days[i + 1])),
                    "claude": total(&app_spans(is_claude, days[i], days[i + 1])),
                    "hours": hours_of(&a, days[i]),
                })
            })
            .collect();

        json!({
            "now": now,
            "tracking": !cfg.paused,
            "on": total(&today(Kind::On)),
            "active": total(&active),
            "hands": total(&today(Kind::Hands)),
            "idle": (total(&today(Kind::On)) - total(&active)).max(0),
            "returns": active.len().saturating_sub(1),
            "last_input": self.last_input(),
            "session": { "start": start, "secs": start.map(|s| now - s), "count": sessions.len(),
                         "avg": avg(&lens(&sessions)), "longest": lens(&sessions).into_iter().max().unwrap_or(0) },
            "breaks": { "count": breaks.len(), "avg": avg(&breaks), "total": breaks.iter().sum::<i64>(),
                        "since": last_break_end.map(|b| now - b) },
            "strain": strain,
            "level": level(strain, cfg),
            // Take the next break at the first stage; its length drains the strain, within reason.
            "next_break": (cfg.stages[0] as f64 - strain).max(0.0) * 60.0,
            "break_len": (strain * cfg.rest_min as f64 / cfg.stages[1] as f64).ceil().clamp(cfg.break_min as f64, 30.0),
            "too_long": strain >= cfg.stages[1] as f64,
            "claude": { "total": total(&claude), "sessions": claude_sessions.len(), "avg": avg(&lens(&claude_sessions)),
                        "longest": lens(&claude_sessions).into_iter().max().unwrap_or(0),
                        "opens": claude.len(), "current": current_claude,
                        "code": total(&code), "code_sessions": merge(code.iter().copied(), gap).len() },
            "coding_other": total(&app_spans(|a| is_coding(a) && !is_claude(a), t0, t1)),
            "apps": apps.iter().map(|a| json!({"name": a.0, "secs": a.1, "visits": a.2, "coding": is_coding(&a.0)})).collect::<Vec<_>>(),
            "week": week,
        })
    }
}

/// 0 = fresh, 1 = can't keep eyes open. Continuous, so the face never jumps.
pub fn level(strain: f64, cfg: &Config) -> f64 {
    let [a, b, c] = cfg.stages.map(|m| m as f64);
    let points = [(a / 2.0, 0.0), (a, 0.25), (b, 0.6), (c, 0.9), (c + 60.0, 1.0)];
    if strain <= points[0].0 {
        return 0.0;
    }
    for w in points.windows(2) {
        let ((x0, y0), (x1, y1)) = (w[0], w[1]);
        if strain <= x1 {
            return y0 + (y1 - y0) * (strain - x0) / (x1 - x0);
        }
    }
    1.0
}

fn merge(spans: impl Iterator<Item = (i64, i64)>, gap: i64) -> Vec<(i64, i64)> {
    let mut out: Vec<(i64, i64)> = vec![];
    for (s, e) in spans {
        match out.last_mut() {
            Some(l) if s - l.1 < gap => l.1 = l.1.max(e),
            _ => out.push((s, e)),
        }
    }
    out
}

fn clip(spans: impl Iterator<Item = (i64, i64)>, from: i64, to: i64) -> Vec<(i64, i64)> {
    spans.filter(|s| s.1 >= from && s.0 < to).map(|s| (s.0.max(from), s.1.min(to))).collect()
}

fn lens(s: &[(i64, i64)]) -> Vec<i64> {
    s.iter().map(|s| s.1 - s.0).collect()
}

fn total(s: &[(i64, i64)]) -> i64 {
    lens(s).iter().sum()
}

fn avg(v: &[i64]) -> i64 {
    v.iter().sum::<i64>() / v.len().max(1) as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_000_000;

    struct Sim {
        t: Tracker,
        now: i64,
        cfg: Config,
        code_at: i64,
    }

    impl Sim {
        fn new() -> Self {
            Sim { t: Tracker::default(), now: T0, cfg: Config::default(), code_at: 0 }
        }
        fn work(&mut self, mins: i64, app: &str) {
            for _ in 0..mins * 30 {
                self.now += 2;
                self.step(0, app);
            }
        }
        fn rest(&mut self, mins: i64) {
            for i in 1..=mins * 30 {
                self.now += 2;
                self.step(i * 2, "Chrome");
            }
        }
        fn step(&mut self, idle: i64, app: &str) {
            let s = Sample { idle, locked: false, app: Some(app.into()), code_at: self.code_at };
            self.t.tick(self.now, s, &self.cfg);
        }
        fn strain(&self) -> f64 {
            self.t.strain(self.now, &self.cfg)
        }
        fn level(&self) -> f64 {
            level(self.strain(), &self.cfg)
        }
        /// `today` starts at `day`.
        fn stats(&self, day: i64) -> Value {
            self.t.stats(self.now, &std::array::from_fn(|i| day + (i as i64 - 6) * 86400), &self.cfg)
        }
    }

    fn near(a: f64, b: f64, tol: f64) {
        assert!((a - b).abs() <= tol, "{a} is not within {tol} of {b}");
    }

    #[test]
    fn tiredness_follows_the_stages() {
        let mut s = Sim::new();
        s.work(30, "VS Code");
        near(s.level(), 0.0, 0.01);
        s.work(30, "VS Code");
        near(s.level(), 0.25, 0.01);
        s.work(60, "VS Code");
        near(s.level(), 0.6, 0.01);
        s.work(60, "VS Code");
        near(s.level(), 0.9, 0.01);
        s.work(300, "VS Code");
        near(s.level(), 1.0, 0.0);
    }

    #[test]
    fn rest_recovers_but_a_short_pause_does_not() {
        let mut s = Sim::new();
        s.work(120, "VS Code");
        s.rest(1);
        s.work(1, "VS Code");
        near(s.strain(), 122.0, 0.2); // reading for a minute is still work
        s.rest(5);
        near(s.strain(), 82.0, 0.5); // 5 min at 8x
        s.rest(20);
        near(s.strain(), 0.0, 0.0);
    }

    #[test]
    fn idle_tail_is_not_active_time() {
        let mut s = Sim::new();
        s.work(10, "Chrome");
        s.rest(20);
        let st = s.stats(T0);
        near(st["active"].as_f64().unwrap(), 600.0, 4.0);
        near(st["on"].as_f64().unwrap(), 1800.0, 4.0);
        near(st["idle"].as_f64().unwrap(), 1200.0, 4.0);
        assert!(st["session"]["secs"].is_null());
    }

    #[test]
    fn sessions_breaks_and_returns() {
        let mut s = Sim::new();
        s.work(50, "Chrome");
        s.rest(3); // a pause: a return, but not a break
        s.work(10, "Chrome");
        s.rest(10);
        s.work(20, "Chrome");
        let st = s.stats(T0);
        assert_eq!(st["session"]["count"], 2);
        assert_eq!(st["returns"], 2);
        assert_eq!(st["breaks"]["count"], 1);
        near(st["breaks"]["avg"].as_f64().unwrap(), 600.0, 4.0);
        near(st["session"]["longest"].as_f64().unwrap(), 63.0 * 60.0, 6.0);
        near(st["breaks"]["since"].as_f64().unwrap(), 1200.0, 4.0);
    }

    #[test]
    fn sleep_is_rest_not_work() {
        let mut s = Sim::new();
        s.work(180, "Chrome");
        s.now += 8 * 3600;
        s.work(10, "Chrome");
        near(s.strain(), 10.0, 0.2);
        let st = s.stats(T0);
        near(st["on"].as_f64().unwrap(), 190.0 * 60.0, 6.0);
        assert_eq!(st["breaks"]["count"], 0);
        assert_eq!(st["session"]["count"], 2);
    }

    #[test]
    fn clock_moving_back_adds_no_time() {
        let mut s = Sim::new();
        s.work(5, "Chrome");
        s.now -= 3600;
        s.step(0, "Chrome");
        near(s.stats(T0 - 86400 / 2)["active"].as_f64().unwrap(), 300.0, 4.0);
    }

    #[test]
    fn midnight_splits_the_day_but_not_the_session() {
        let mut s = Sim::new();
        s.work(60, "Chrome");
        let st = s.stats(T0 + 40 * 60);
        near(st["active"].as_f64().unwrap(), 20.0 * 60.0, 4.0);
        near(st["week"][5]["active"].as_f64().unwrap(), 40.0 * 60.0, 4.0);
        near(st["session"]["secs"].as_f64().unwrap(), 3600.0, 4.0);
        near(st["week"][6]["hours"][0].as_f64().unwrap(), 1200.0, 4.0);
    }

    #[test]
    fn claude_sessions_opens_and_code() {
        let mut s = Sim::new();
        s.work(10, "Claude");
        s.work(2, "Chrome");
        s.code_at = s.now;
        s.work(3, "Claude"); // same session, second visit
        s.work(30, "Chrome"); // background agent must not count
        s.code_at = 0;
        s.work(5, "Claude");
        let st = s.stats(T0);
        assert_eq!(st["claude"]["opens"], 3);
        assert_eq!(st["claude"]["sessions"], 2);
        near(st["claude"]["total"].as_f64().unwrap(), 18.0 * 60.0, 8.0);
        near(st["claude"]["code"].as_f64().unwrap(), 180.0, 4.0);
        near(st["claude"]["current"].as_f64().unwrap(), 300.0, 4.0);

        s.code_at = s.now;
        s.work(1, "Chrome"); // a short trip is not time with Claude Code
        s.work(1, "Claude");
        near(s.stats(T0)["claude"]["code"].as_f64().unwrap(), 240.0, 6.0);
    }

    #[test]
    fn exclusion_hides_the_app_not_the_work() {
        let mut s = Sim::new();
        s.cfg.excluded.push("Chrome".into());
        s.work(5, "Chrome");
        let st = s.stats(T0);
        assert_eq!(st["apps"].as_array().unwrap().len(), 0);
        near(st["active"].as_f64().unwrap(), 300.0, 4.0);
    }

    #[test]
    fn pause_and_lock_record_nothing() {
        let mut s = Sim::new();
        s.cfg.paused = true;
        s.work(5, "Chrome");
        assert!(s.t.spans.is_empty());
        s.cfg.paused = false;
        for _ in 0..100 {
            s.now += 2;
            s.t.tick(s.now, Sample { idle: 0, locked: true, app: None, code_at: 0 }, &s.cfg);
        }
        assert!(s.t.spans.is_empty());
    }

    #[test]
    fn bad_settings_are_repaired() {
        let c = Config { stages: [0, -5, 1], rest_min: 0, size: f64::NAN, ..Default::default() }.sane();
        assert!(c.stages[0] < c.stages[1] && c.stages[1] < c.stages[2] && c.rest_min > 0 && c.size == 1.0);
        let cast = |id: &str| Config { character: id.into(), ..Default::default() }.sane().character;
        assert_eq!((cast("moth"), cast("adnan3d"), cast("gone")), ("moth".into(), "adnan3d".into(), "adnan".into()));
        assert_eq!(Config { outfit: "toga".into(), ..Default::default() }.sane().outfit, "hoodie");
        // Settings saved before characters existed still load.
        assert_eq!(serde_json::from_str::<Config>(r#"{"rest_min":9}"#).unwrap().character, "adnan");
    }
}
