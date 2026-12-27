//! The daily update: weather, videos, calendar, work time and something new. Each part that fails is left out.
use chrono::{DateTime, Local, NaiveDateTime, Timelike};
use serde_json::Value;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Windows' own copy of a tool: no other program of that name can be picked up.
pub fn system(tool: &str) -> Command {
    let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
    let mut c = Command::new(Path::new(&root).join("System32").join(tool));
    c.creation_flags(CREATE_NO_WINDOW);
    c
}

/// A night belongs to the day before, until 5 in the morning.
pub fn today(now: DateTime<Local>) -> String {
    (now - chrono::Duration::hours(5)).format("%F").to_string()
}

pub fn greeting(now: DateTime<Local>) -> String {
    let part = match now.hour() { 5..=11 => "Good morning", 12..=17 => "Good afternoon", _ => "Good evening" };
    format!("{part}! Here is your {}.", now.format("%A"))
}

/// Where this computer is, to about ten kilometres, if Windows may tell.
fn place() -> Option<(f64, f64)> {
    let p = windows::Devices::Geolocation::Geolocator::new().ok()?.GetGeopositionAsync().ok()?.join().ok()?;
    let at = p.Coordinate().ok()?.Point().ok()?.Position().ok()?;
    Some((at.Latitude, at.Longitude))
}

pub fn weather() -> Option<String> {
    let (lat, lon) = place()?;
    let url = format!("https://api.open-meteo.com/v1/forecast?latitude={lat:.1}&longitude={lon:.1}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1");
    let out = system("curl.exe").args(["-sf", "-m", "15", &url]).output().ok()?;
    forecast(&serde_json::from_slice(&out.stdout).ok()?)
}

fn forecast(v: &Value) -> Option<String> {
    let sky = match v["current"]["weather_code"].as_i64()? {
        0 | 1 => "clear", 2 => "partly cloudy", 3 => "cloudy", 45 | 48 => "foggy", 51..=57 => "drizzling",
        61..=67 | 80..=82 => "raining", 71..=77 | 85 | 86 => "snowing", 95.. => "stormy", _ => "calm",
    };
    let day = |k: &str| v["daily"][k][0].as_f64().map(|n| n.round() + 0.0); // -0 becomes 0
    let (low, high) = (day("temperature_2m_min")?, day("temperature_2m_max")?);
    let rain = day("precipitation_probability_max").filter(|r| *r >= 20.0).map_or("no rain expected".into(), |r| format!("{r}% chance of rain"));
    Some(format!("It is {}° and {sky}. Today {low}° to {high}°, {rain}.", v["current"]["temperature_2m"].as_f64()?.round() + 0.0))
}

fn short(title: &str) -> String {
    let t = title.replace("#Shorts", "").replace(['“', '”', '"'], "");
    let t = t.split(['?', '#']).next().unwrap_or("").trim().to_string() + if t.contains('?') { "?" } else { "" };
    if t.chars().count() > 60 { t.chars().take(57).collect::<String>().trim_end().to_string() + "…" } else { t }
}

/// "tomorrow at 11 PM", "on Thursday at 11 PM", "on 7 January at 11 PM"
fn when(at: DateTime<Local>, now: DateTime<Local>) -> String {
    let day = match (at.date_naive() - now.date_naive()).num_days() {
        0 => "today".into(), 1 => "tomorrow".into(), 2..=6 => at.format("on %A").to_string(), _ => at.format("on %-d %B").to_string(),
    };
    let min = if at.minute() == 0 { "" } else { ":%M" };
    format!("{day} at {}", at.format(&format!("%-I{min} %p")))
}

/// Reads the publish files of a video project: what goes out next, how long the schedule lasts, and what has no date yet.
pub fn videos(dir: &Path, now: DateTime<Local>) -> Vec<String> {
    let (mut dated, mut waiting) = (vec![], vec![]);
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let Some(stem) = name.strip_suffix(".publish.json") else { continue };
        let Some(v) = std::fs::read(e.path()).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { continue };
        let (title, tube) = (short(v["title"].as_str().unwrap_or("")), &v["youtube"]);
        if let Some(at) = tube["publish_at"].as_str().and_then(|t| DateTime::parse_from_rfc3339(t).ok()) {
            if at > now { dated.push((at.with_timezone(&Local), title)); }
        } else if tube["video_id"].is_null() && !title.is_empty() {
            if let Ok(made) = std::fs::metadata(dir.join("build").join(stem).join("final_video.mp4")).and_then(|m| m.modified()) {
                waiting.push((made, title));
            }
        }
    }
    dated.sort();
    waiting.sort();
    let mut lines = vec![];
    match (dated.first(), dated.last()) {
        (Some((at, title)), Some((end, _))) => {
            lines.push(format!("Next video: “{title}”, {}.", when(*at, now)));
            let left = if dated.len() == 1 { "It is the only one scheduled.".into() } else { format!("{} videos are scheduled, up to {}.", dated.len(), end.format("%-d %B")) };
            lines.push(left);
        }
        _ if !waiting.is_empty() => lines.push("No video is scheduled right now.".into()),
        _ => {}
    }
    if let Some((_, title)) = waiting.last() {
        lines.push(match waiting.len() {
            1 => format!("One finished video has no date yet: “{title}”"),
            n => format!("{n} finished videos have no date yet. The newest is “{title}”"),
        });
    }
    lines
}

/// Today's events, as Claude read them, and its fact of the day.
pub fn from_claude(v: &Value) -> Vec<String> {
    let clean = |s: &str| s.chars().filter(|c| !c.is_control()).take(110).collect::<String>().trim().to_string();
    let mut lines = vec![];
    if let (Some(true), Some(events)) = (v["calendar"].as_bool(), v["events"].as_array()) {
        if events.is_empty() { lines.push("Your calendar is free today.".into()); }
        for e in events.iter().take(4) {
            let title = short(&clean(e["title"].as_str().unwrap_or("Something")));
            lines.push(match e["time"].as_str().and_then(|t| NaiveDateTime::parse_from_str(&format!("2000-01-01 {t}"), "%F %H:%M").ok()) {
                Some(t) => format!("At {}: {title}.", t.format("%-I:%M %p")),
                None => format!("All day: {title}."),
            });
        }
        if events.len() > 4 { lines.push(format!("And {} more in your calendar.", events.len() - 4)); }
    }
    if let Some(new) = v["new"].as_str().map(clean).filter(|n| !n.is_empty()) {
        lines.push(format!("Something new: {new}"));
    }
    lines
}

pub fn work(yesterday: f64) -> Option<String> {
    let min = (yesterday / 60.0).round() as i64;
    (min >= 10).then(|| match (min / 60, min % 60) {
        (0, m) => format!("Yesterday you worked {m} minutes."),
        (1, m) => format!("Yesterday you worked 1 hour and {m} minutes."),
        (h, m) => format!("Yesterday you worked {h} hours and {m} minutes."),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;
    use serde_json::json;

    fn at(d: u32, h: u32) -> DateTime<Local> { Local.with_ymd_and_hms(2026, 12, d, h, 0, 0).unwrap() }

    #[test]
    fn a_late_night_is_still_the_same_day() {
        assert_eq!(today(at(28, 4)), "2026-12-27");
        assert_eq!(today(at(28, 5)), "2026-12-28");
        assert_eq!(greeting(at(28, 9)), "Good morning! Here is your Monday.");
    }

    #[test]
    fn tells_the_weather() {
        let mut v = json!({ "current": { "temperature_2m": 11.6, "weather_code": 2 },
            "daily": { "temperature_2m_max": [18.2], "temperature_2m_min": [-0.2], "precipitation_probability_max": [40] } });
        assert_eq!(forecast(&v).unwrap(), "It is 12° and partly cloudy. Today 0° to 18°, 40% chance of rain.");
        v["daily"]["precipitation_probability_max"] = json!([null]);
        assert!(forecast(&v).unwrap().ends_with("no rain expected."));
        assert!(forecast(&json!({ "error": true })).is_none());
    }

    #[test]
    fn finds_videos_without_a_date() {
        let dir = std::env::temp_dir().join(format!("muse-videos-{}", std::process::id()));
        let put = |stem: &str, v: Value, made: bool| {
            std::fs::create_dir_all(dir.join("build").join(stem)).unwrap();
            std::fs::write(dir.join(format!("{stem}.publish.json")), v.to_string()).unwrap();
            if made { std::fs::write(dir.join("build").join(stem).join("final_video.mp4"), "x").unwrap(); }
        };
        let utc = |d, h| at(d, h).to_rfc3339();
        put("old", json!({ "title": "Old", "youtube": { "publish_at": utc(20, 23), "video_id": "a" } }), true);
        put("next", json!({ "title": "Was It Hard? #Shorts", "youtube": { "publish_at": utc(29, 23), "video_id": "b" } }), true);
        put("last", json!({ "title": "Last", "youtube": { "publish_at": utc(31, 23), "video_id": "c" } }), true);
        put("ready", json!({ "title": "Why Yawn? (No)" }), true);
        put("script", json!({ "title": "Only a script" }), false);
        let lines = videos(&dir, at(28, 9));
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(lines, ["Next video: “Was It Hard?”, tomorrow at 11 PM.", "2 videos are scheduled, up to 31 December.", "One finished video has no date yet: “Why Yawn?”"]);
        assert!(videos(Path::new("Z:/nowhere"), at(28, 9)).is_empty());
    }

    /// Needs the internet and Windows' location: cargo test real_day -- --ignored --nocapture, with MUSE_VIDEOS set.
    #[test]
    #[ignore]
    fn real_day() {
        let line = weather().expect("no weather");
        assert!(line.contains('°'), "{line}");
        println!("{line}");
        let lines = videos(Path::new(&std::env::var("MUSE_VIDEOS").unwrap_or_default()), Local::now());
        println!("{}", lines.join("\n"));
        assert!(lines.iter().all(|l| l.chars().count() <= 120));
    }

    #[test]
    fn reads_the_calendar_answer() {
        let v = json!({ "calendar": true, "events": [{ "time": "09:30", "title": "Stand-up\n" }, { "time": "", "title": "Holiday" }], "new": "Honey never spoils." });
        assert_eq!(from_claude(&v), ["At 9:30 AM: Stand-up.", "All day: Holiday.", "Something new: Honey never spoils."]);
        assert_eq!(from_claude(&json!({ "calendar": true, "events": [] })), ["Your calendar is free today."]);
        assert!(from_claude(&json!({ "calendar": false, "events": [] })).is_empty());
        assert_eq!(work(22_800.0).unwrap(), "Yesterday you worked 6 hours and 20 minutes.");
    }
}
