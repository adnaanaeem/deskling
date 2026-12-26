//! What a Claude Code session or helper is doing, in a few words, from the end of its log on this computer.
//! Only used when the user turned it on. Nothing here is stored or sent anywhere.
use serde_json::Value;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::Duration;

/// shortcut: an action further back than this is not found and the clone shows no thought; read more if that happens often.
const TAIL: u64 = 2 * 1024 * 1024;
const LONGEST: usize = 90;
/// A task that wrote nothing for this long is not moving, so its percentage is not shown.
const MOVING: Duration = Duration::from_secs(20);

fn tail(file: &Path, most: u64) -> Option<String> {
    let mut f = std::fs::File::open(file).ok()?;
    let skip = f.metadata().ok()?.len().saturating_sub(most);
    f.seek(SeekFrom::Start(skip)).ok()?;
    let mut b = vec![];
    f.take(most).read_to_end(&mut b).ok()?;
    Some(String::from_utf8_lossy(&b).into_owned())
}

/// The latest action, and how far along the session's own plan is: steps done and steps in all.
pub fn read(log: &Path) -> (Option<String>, Option<(usize, usize)>) {
    tail(log, TAIL).map(|t| parse(&t)).unwrap_or_default()
}

fn parse(log: &str) -> (Option<String>, Option<(usize, usize)>) {
    let (mut now, mut plan) = (None, vec![]);
    for line in log.lines().filter(|l| l.contains(r#""tool_use""#)) {
        let Ok(m) = serde_json::from_str::<Value>(line) else { continue };
        if m["type"] != "assistant" {
            continue;
        }
        for b in m["message"]["content"].as_array().into_iter().flatten().filter(|b| b["type"] == "tool_use") {
            let (name, input) = (b["name"].as_str().unwrap_or(""), &b["input"]);
            follow(&mut plan, name, input);
            now = action(name, input).or(now);
        }
    }
    let done = plan.iter().filter(|s| *s == "completed").count();
    (now, (done < plan.len()).then_some((done, plan.len())))
}

/// Keeps the status of each step of the session's own plan.
fn follow(plan: &mut Vec<String>, tool: &str, input: &Value) {
    let all = |v: &Value| v.as_array().map(|a| a.iter().map(|s| s["status"].as_str().unwrap_or("").to_string()).collect());
    if tool == "TodoWrite" {
        *plan = all(&input["todos"]).unwrap_or_default();
    } else if tool.ends_with("__wrap_up") {
        plan.clear();
    } else if tool.ends_with("__update_plan") {
        if let Some(p) = all(&input["items"]) {
            *plan = p;
        }
        let set = |plan: &mut Vec<String>, n: &Value, to: &str| {
            if let Some(s) = n.as_u64().and_then(|n| plan.get_mut((n as usize).checked_sub(1)?)) {
                *s = to.into();
            }
        };
        input["done"].as_array().into_iter().flatten().for_each(|n| set(plan, n, "completed"));
        set(plan, &input["start"], "in_progress");
        if input["advance"] == true {
            plan.iter_mut().find(|s| *s == "in_progress").map(|s| *s = "completed".into());
            plan.iter_mut().find(|s| *s == "pending").map(|s| *s = "in_progress".into());
        }
    }
}

/// An action in a few words, or nothing for bookkeeping that would mean nothing to the user.
fn action(tool: &str, input: &Value) -> Option<String> {
    let s = |k: &str| input[k].as_str().map(str::trim).filter(|s| !s.is_empty());
    let file = |verb: &str| {
        let name = s("file_path").and_then(|p| p.rsplit(['/', '\\']).next()).unwrap_or("a file");
        format!("{verb} {name}")
    };
    let text = match tool {
        "Bash" | "PowerShell" | "Monitor" => s("description").unwrap_or("Running a command").into(),
        "Agent" | "Task" => format!("Helper: {}", s("description").unwrap_or("starting")),
        "Read" => file("Reading"),
        "Edit" | "NotebookEdit" => file("Editing"),
        "Write" => file("Writing"),
        "Glob" | "Grep" => "Searching files".into(),
        "WebSearch" => format!("Searching: {}", s("query")?),
        "AskUserQuestion" => "Asking you something".into(),
        "Skill" => format!("Using {}", s("skill")?),
        "TodoWrite" | "ToolSearch" | "TaskStop" => return None,
        _ if tool.contains("__ccd_") || tool.starts_with("Task") => return None,
        _ => match s("url").and_then(site) {
            Some(site) => format!("Reading {site}"),
            None if tool.starts_with("mcp__computer-use") => "Using an app".into(),
            None if tool.to_lowercase().contains("chrome__") || tool.contains("Browser__") => "Using the browser".into(),
            None => {
                let words = tool.rsplit("__").next()?.replace(['_', '-'], " ");
                format!("Using {}", words.trim())
            }
        },
    };
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    Some(line.chars().filter(|c| !c.is_control()).take(LONGEST).collect())
}

/// Only the site: the rest of an address can hold private details.
fn site(url: &str) -> Option<&str> {
    let host = url.split_once("://").map_or(url, |(_, rest)| rest).split(['/', '?', '#']).next()?;
    let host = host.rsplit('@').next()?;
    Some(host.strip_prefix("www.").unwrap_or(host)).filter(|h| !h.is_empty())
}

/// The percentage that a running background task of this session prints, such as a render.
pub fn percent(temp: &Path, session: &str) -> Option<u8> {
    let dirs = std::fs::read_dir(temp).ok()?.flatten().map(|d| d.path().join(session).join("tasks"));
    let files = dirs.filter_map(|d| std::fs::read_dir(d).ok()).flatten().flatten();
    let newest = files.filter_map(|f| Some((f.metadata().ok()?.modified().ok()?, f.path()))).max()?;
    if newest.0.elapsed().unwrap_or_default() > MOVING {
        return None;
    }
    climbing(&tail(&newest.1, 4096)?)
}

/// The last percentage, when the last two lines both have one and it goes up: others are not progress.
fn climbing(out: &str) -> Option<u8> {
    let mut lines = out.split(['\r', '\n']).rev().filter(|l| !l.trim().is_empty());
    let (last, before) = (number(lines.next()?)?, number(lines.next()?)?);
    (before <= last && last <= 100.0).then_some(last as u8)
}

fn number(line: &str) -> Option<f64> {
    let head = &line[..line.rfind('%')?];
    let from = head.trim_end().rfind(|c: char| !c.is_ascii_digit() && c != '.').map_or(0, |i| i + 1);
    // `from` follows a single character that may take several bytes.
    head.get(from..).or_else(|| head.rsplit(|c: char| !c.is_ascii_digit() && c != '.').next())?.trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn log(uses: &[(&str, Value)]) -> String {
        uses.iter().map(|(n, i)| json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "name": n, "input": i }] } }).to_string() + "\n").collect()
    }
    fn says(tool: &str, input: Value) -> Option<String> {
        parse(&log(&[(tool, input)])).0
    }

    #[test]
    fn says_what_is_done_without_private_details() {
        assert_eq!(says("WebFetch", json!({ "url": "https://me:pw@en.wikipedia.org/wiki/Moth?token=1" })).unwrap(), "Reading en.wikipedia.org");
        assert_eq!(says("mcp__claude-in-chrome__navigate", json!({ "url": "www.bbc.com/x" })).unwrap(), "Reading bbc.com");
        assert_eq!(says("Bash", json!({ "command": "curl -H key", "description": "Render the\n video" })).unwrap(), "Render the video");
        assert_eq!(says("Bash", json!({ "command": "curl -H key" })).unwrap(), "Running a command");
        assert_eq!(says("Edit", json!({ "file_path": "C:\\a\\intro.html", "new_string": "secret" })).unwrap(), "Editing intro.html");
        assert_eq!(says("mcp__x__creative_generate_speech", json!({})).unwrap(), "Using creative generate speech");
        assert_eq!(says("WebSearch", json!({ "query": "é".repeat(300) })).unwrap().chars().count(), LONGEST);
    }

    #[test]
    fn follows_the_plan_and_keeps_the_last_real_action() {
        let items = json!({ "items": [{ "status": "in_progress" }, { "status": "pending" }, { "status": "pending" }] });
        let (p, w) = ("mcp__ccd_turn__update_plan", "mcp__ccd_turn__wrap_up");
        let grep = ("Grep", json!({}));
        assert_eq!(parse(&log(&[grep.clone(), (p, items.clone()), (p, json!({ "advance": true }))])), (Some("Searching files".into()), Some((1, 3))));
        assert_eq!(parse(&log(&[(p, items.clone()), (p, json!({ "done": [1, 2, 0, 9], "start": 3 }))])).1, Some((2, 3)));
        assert_eq!(parse(&log(&[(p, items), (w, json!({}))])).1, None);
        assert_eq!(parse(&log(&[("TodoWrite", json!({ "todos": [{ "status": "completed" }] }))])).1, None);
        assert_eq!(parse("cut off \"tool_use\"\n{}\n"), (None, None));
    }

    #[test]
    fn shows_only_progress_that_climbs() {
        assert_eq!(climbing("frame 1 10%\rframe 2 45.6%\r"), Some(45));
        assert_eq!(climbing("▕██▏ 7 %\n▕███▏ 9 %\n"), Some(9));
        assert_eq!(climbing("E: 432G 59% /e\n"), None);
        assert_eq!(climbing("C: 90%\nE: 59%\n"), None);
        assert_eq!(climbing("10%\n20%\nfinished\n"), None);
        assert_eq!(climbing("100%\n250%\n"), None);
        assert_eq!(climbing("é%\n—%\n"), None);
    }
}
