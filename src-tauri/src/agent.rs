//! Muse as a Claude agent: runs the user's own Claude Code and asks before every action.
//! Also counts the helper agents that Claude Code is running, for the clones.
use crate::win::Job;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

/// Off in the public build: other people's Claude plans may not be used through an app like this.
pub const ON: bool = cfg!(feature = "claude");
/// Every tool Muse has. Each one also gets an "ask" rule, so nothing runs without the user's yes.
const TOOLS: [&str; 10] =
    ["Read", "Glob", "Grep", "Edit", "Write", "Bash", "PowerShell", "WebSearch", "WebFetch", "Task"];
const VOICE: &str = "You are Muse, a small, warm and slightly funny character who lives on the user's Windows desktop, \
talking in a little chat window. Keep answers short and in plain text, without Markdown. The user approves each of your \
actions one by one, so use as few as you can. If they say no, do not try another way to do the same thing: ask what they want.";
/// A helper that wrote nothing for this long is taken for dead: some never get marked as finished.
const HELPER_SILENCE: Duration = Duration::from_secs(11 * 60);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// What Claude Code says, turned into what the chat shows.
#[derive(Default)]
struct Proto {
    /// Actions waiting for an answer, with exactly what was asked.
    asks: HashMap<String, Value>,
    session: Option<String>,
    said: String,
    /// Helpers and commands still going in the background.
    tasks: HashSet<String>,
}

impl Proto {
    /// Handles one line of output. Returns events for the chat, and a reply for Claude Code.
    fn line(&mut self, line: &str) -> (Vec<Value>, Option<Value>) {
        let Ok(m) = serde_json::from_str::<Value>(line) else { return (vec![], None) };
        if let Some(s) = m["session_id"].as_str() {
            self.session = Some(s.into());
        }
        let mut ui = vec![];
        match m["type"].as_str().unwrap_or("") {
            "control_request" => {
                let (id, r) = (m["request_id"].as_str().unwrap_or("").to_string(), &m["request"]);
                if r["subtype"] != "can_use_tool" {
                    let e = json!({ "subtype": "error", "request_id": id, "error": "Not supported by Muse" });
                    return (ui, Some(json!({ "type": "control_response", "response": e })));
                }
                self.asks.insert(id.clone(), r["input"].clone());
                ui.push(json!({ "k": "ask", "id": id, "tool": r["tool_name"], "input": r["input"], "helper": r["agent_id"].is_string() }));
            }
            "control_cancel_request" => {
                let id = m["request_id"].as_str().unwrap_or("");
                if self.asks.remove(id).is_some() {
                    ui.push(json!({ "k": "gone", "id": id }));
                }
            }
            // What helpers say among themselves is not Muse talking.
            "assistant" if m["parent_tool_use_id"].is_null() => {
                for b in m["message"]["content"].as_array().into_iter().flatten() {
                    if let Some(t) = b["text"].as_str().filter(|t| !t.trim().is_empty()) {
                        self.said = t.into();
                        ui.push(json!({ "k": "text", "text": t }));
                    }
                }
            }
            "system" => {
                let id = m["task_id"].as_str().unwrap_or("");
                match m["subtype"].as_str() {
                    Some("task_started") => drop(self.tasks.insert(id.into())),
                    Some("task_notification") => drop(self.tasks.remove(id)),
                    _ => {}
                }
            }
            "result" => {
                let why = m["result"].as_str().or(m["errors"][0].as_str()).unwrap_or("Something went wrong.");
                let error = (m["is_error"] == true && why != self.said).then_some(why);
                ui.push(json!({ "k": "done", "error": error, "more": !self.tasks.is_empty() }));
            }
            _ => {}
        }
        (ui, None)
    }

    /// The reply for one waiting action, or nothing when it is no longer waiting.
    fn answer(&mut self, id: &str, allow: bool) -> Option<Value> {
        let input = self.asks.remove(id)?;
        let r = if allow {
            json!({ "behavior": "allow", "updatedInput": input })
        } else {
            json!({ "behavior": "deny", "message": "The user said no to this action." })
        };
        Some(json!({ "type": "control_response", "response": { "subtype": "success", "request_id": id, "response": r } }))
    }
}

struct Run {
    proto: Proto,
    stdin: ChildStdin,
    /// Dropping this ends Claude Code and everything it started.
    _job: Job,
}

impl Run {
    fn write(&mut self, v: &Value) -> Result<(), String> {
        writeln!(self.stdin, "{v}").and_then(|_| self.stdin.flush()).map_err(|e| format!("Claude Code stopped listening: {e}"))
    }
}

#[derive(Default)]
struct Inner {
    run: Option<Run>,
    /// Counts runs, so the reader of an ended run cannot touch the next one.
    turn: u64,
    /// The conversation to pick up again after a stop, and the folder it belongs to.
    session: Option<String>,
    folder: String,
}

#[derive(Clone, Default)]
pub struct Agent(Arc<Mutex<Inner>>);

impl Agent {
    fn get(&self) -> MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Says something to Claude, starting it first if needed. `sink` gets the events for the chat.
    pub fn send(&self, home: &Path, folder: &str, text: &str, sink: impl Fn(Value) + Send + 'static) -> Result<(), String> {
        if !Path::new(folder).is_absolute() || !Path::new(folder).is_dir() {
            return Err(format!("I can't find the folder {folder}"));
        }
        if self.get().folder != folder {
            self.reset();
        }
        let mut i = self.get();
        if i.run.is_none() {
            i.folder = folder.into();
            i.turn += 1;
            let (run, out) = start(home, folder, i.session.as_deref())?;
            i.run = Some(run);
            let (agent, turn) = (self.clone(), i.turn);
            std::thread::spawn(move || agent.read(turn, out, sink));
        }
        let msg = json!({ "type": "user", "message": { "role": "user", "content": text } });
        i.run.as_mut().ok_or("Claude Code is not running")?.write(&msg)
    }

    fn read(&self, turn: u64, out: impl std::io::Read, sink: impl Fn(Value)) {
        for line in BufReader::new(out).lines() {
            let Ok(line) = line else { break };
            let events = {
                let mut i = self.get();
                if i.turn != turn {
                    return;
                }
                let Some(run) = i.run.as_mut() else { return };
                let (ui, reply) = run.proto.line(&line);
                if let Some(r) = reply {
                    let _ = run.write(&r);
                }
                let session = run.proto.session.clone();
                i.session = session;
                ui
            };
            events.into_iter().for_each(&sink);
        }
        let ended = {
            let mut i = self.get();
            i.turn == turn && i.run.take().is_some()
        };
        if ended {
            sink(json!({ "k": "done", "error": "Claude Code closed. Is it installed and signed in? Run `claude` in a terminal to check." }));
        }
    }

    /// Passes on the user's yes or no.
    pub fn answer(&self, id: &str, allow: bool) -> Result<(), String> {
        let mut i = self.get();
        let Some(run) = i.run.as_mut() else { return Ok(()) };
        match run.proto.answer(id, allow) {
            Some(r) => run.write(&r),
            None => Ok(()),
        }
    }

    /// Ends Claude Code and everything it started. The next message picks the conversation up again.
    pub fn stop(&self) {
        self.get().run = None;
    }

    pub fn session(&self) -> Option<String> {
        self.get().session.clone()
    }

    /// Stops, and forgets the conversation.
    pub fn reset(&self) {
        self.stop();
        self.get().session = None;
    }
}

/// The Claude Code sessions and helper agents working on this computer now: the project folder's name for each.
/// `own` is Muse's own chat: that one is Muse, so only its helpers count.
/// `dir` is Claude Code's own folder. Reads its list of open sessions, and the status files and file times
/// of their helpers; never what they work on.
pub fn workers(dir: &Path, own: Option<&str>, open: impl Fn(u32) -> bool) -> Vec<String> {
    let list = |p: &Path| std::fs::read_dir(p).into_iter().flatten().flatten().map(|e| e.path()).collect::<Vec<_>>();
    let projects = list(&dir.join("projects"));
    let mut names = vec![];
    for f in list(&dir.join("sessions")) {
        // Named after the process. A crash leaves the file behind, hence the check.
        let pid = f.file_stem().and_then(|s| s.to_str()?.parse().ok());
        if f.extension().is_none_or(|e| e != "json") || !pid.is_some_and(&open) {
            continue;
        }
        let Some(v) = read(&f) else { continue };
        let Some(id) = v["sessionId"].as_str() else { continue };
        let busy = v["status"] == "busy" && Some(id) != own;
        let helpers = projects.iter().flat_map(|p| list(&p.join(id).join("subagents"))).filter(|f| working(f).is_some());
        let cwd = v["cwd"].as_str().unwrap_or("");
        let name = Path::new(cwd).file_name().map_or(cwd.into(), |n| n.to_string_lossy());
        names.extend(std::iter::repeat_n(name.to_string(), busy as usize + helpers.count()));
    }
    names
}

fn read(json: &Path) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(json).ok()?).ok()
}

/// Something, when this is the status file of a helper that is still working.
fn working(status: &Path) -> Option<()> {
    let log = status.to_str()?.strip_suffix(".meta.json")?.to_string() + ".jsonl";
    // The log appears a moment after the status file.
    let at = std::fs::metadata(log).or_else(|_| std::fs::metadata(status)).ok()?.modified().ok()?;
    let quiet = at.elapsed().unwrap_or_default() > HELPER_SILENCE;
    (!quiet && read(status)?["finished"] != true).then_some(())
}

fn start(home: &Path, folder: &str, session: Option<&str>) -> Result<(Run, impl std::io::Read), String> {
    let installed = home.join(".local").join("bin").join("claude.exe");
    let mut c = Command::new(if installed.is_file() { installed.as_os_str() } else { "claude".as_ref() });
    let ask: Vec<_> = TOOLS.iter().chain(&["Agent"]).collect();
    c.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"])
        .args(["--permission-prompt-tool", "stdio", "--permission-mode", "default"])
        // No settings files: a rule in one could allow something without asking.
        .args(["--setting-sources", "", "--strict-mcp-config", "--tools", &TOOLS.join(",")])
        .args(["--settings", &json!({ "permissions": { "ask": ask } }).to_string()])
        .args(["--append-system-prompt", VOICE]);
    if let Some(s) = session {
        c.args(["--resume", s]);
    }
    // The user's own sign-in, never an API key that happens to be set, and no settings from a Claude session around us.
    for (k, _) in std::env::vars_os() {
        let name = k.to_string_lossy().to_uppercase();
        let inherited = name.starts_with("CLAUDECODE") || name.starts_with("CLAUDE_CODE_") && name != "CLAUDE_CODE_GIT_BASH_PATH";
        if inherited || name == "ANTHROPIC_API_KEY" || name == "ANTHROPIC_AUTH_TOKEN" {
            c.env_remove(&k);
        }
    }
    let mut child = c
        .current_dir(folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("I can't start Claude Code. Is it installed? ({e})"))?;
    let job = match Job::holding(&child) {
        Ok(j) => j,
        Err(e) => {
            let _ = child.kill();
            return Err(format!("I can't start Claude Code safely: {e}"));
        }
    };
    let stdin = child.stdin.take().ok_or("no input")?;
    let out = child.stdout.take().ok_or("no output")?;
    Ok((Run { proto: Proto::default(), stdin, _job: job }, out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{channel, Receiver};
    use std::time::{Instant, SystemTime};

    fn ask(id: &str, cmd: &str) -> String {
        json!({ "type": "control_request", "request_id": id, "request": { "subtype": "can_use_tool", "tool_name": "Bash", "input": { "command": cmd } } }).to_string()
    }

    #[test]
    fn answers_use_what_was_asked_and_only_once() {
        let mut p = Proto::default();
        assert_eq!(p.line(&ask("a", "ls")).0[0]["input"]["command"], "ls");
        p.line(&ask("b", "pwd")); // two can wait at the same time
        assert_eq!(p.answer("b", true).unwrap()["response"]["response"], json!({ "behavior": "allow", "updatedInput": { "command": "pwd" } }));
        assert_eq!(p.answer("a", false).unwrap()["response"]["response"]["behavior"], "deny");
        assert!(p.answer("a", true).is_none() && p.answer("nope", true).is_none());
    }

    #[test]
    fn withdrawn_actions_cannot_be_allowed() {
        let mut p = Proto::default();
        p.line(&ask("a", "ls"));
        assert_eq!(p.line(r#"{"type":"control_cancel_request","request_id":"a"}"#).0, [json!({ "k": "gone", "id": "a" })]);
        assert!(p.answer("a", true).is_none());
    }

    #[test]
    fn shows_only_what_muse_says() {
        let mut p = Proto::default();
        let say = |parent: Value| json!({ "type": "assistant", "parent_tool_use_id": parent, "message": { "content": [{ "type": "text", "text": "hi" }] } }).to_string();
        assert_eq!(p.line(&say(json!("t1"))).0.len(), 0);
        assert_eq!(p.line(&say(Value::Null)).0, [json!({ "k": "text", "text": "hi" })]);
        // An error already shown as text is not shown twice.
        assert_eq!(p.line(r#"{"type":"result","is_error":true,"result":"hi"}"#).0[0]["error"], Value::Null);
        assert_eq!(p.line(r#"{"type":"result","is_error":true,"result":"limit"}"#).0[0]["error"], "limit");
        assert!(p.line("not json").0.is_empty());
        assert_eq!(p.line(r#"{"type":"control_request","request_id":"x","request":{"subtype":"new"}}"#).1.unwrap()["response"]["subtype"], "error");
    }

    #[test]
    fn stays_busy_while_helpers_work() {
        let mut p = Proto::default();
        let done = r#"{"type":"result","is_error":false,"result":"x"}"#;
        p.line(r#"{"type":"system","subtype":"task_started","task_id":"t"}"#);
        assert_eq!(p.line(done).0[0]["more"], true);
        p.line(r#"{"type":"system","subtype":"task_notification","task_id":"t"}"#);
        assert_eq!(p.line(done).0[0]["more"], false);
    }

    #[test]
    fn counts_only_what_is_working() {
        let root = std::env::temp_dir().join(format!("muse-helpers-{}", std::process::id()));
        std::fs::create_dir_all(root.join("sessions")).unwrap();
        for (pid, id, status) in [(1, "open", "idle"), (2, "crashed", "busy"), (3, "other", "busy"), (4, "muse", "busy")] {
            let v = json!({ "sessionId": id, "status": status, "cwd": format!("C:\\work\\{id}-app") });
            std::fs::write(root.join(format!("sessions/{pid}.json")), v.to_string()).unwrap();
        }
        let put = |session: &str, n: &str, status: &str, age: Option<u64>| {
            let dir = root.join("projects").join("p").join(session).join("subagents");
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join(format!("agent-{n}.meta.json")), status).unwrap();
            if let Some(secs) = age {
                let f = std::fs::File::create(dir.join(format!("agent-{n}.jsonl"))).unwrap();
                f.set_modified(SystemTime::now() - Duration::from_secs(secs)).unwrap();
            }
        };
        put("open", "running", "{}", Some(5));
        put("open", "starting", "{}", None);
        put("open", "done", r#"{"finished":true}"#, Some(5));
        put("open", "lost", "{}", Some(3600));
        put("crashed", "a", "{}", Some(5));
        put("closed", "b", "{}", Some(5));
        put("muse", "c", "{}", Some(5));
        let mut names = workers(&root, Some("muse"), |pid| pid != 2);
        let _ = std::fs::remove_dir_all(&root);
        // Two helpers and the other session; of Muse only the helper.
        names.sort();
        assert_eq!(names, ["muse-app", "open-app", "open-app", "other-app"]);
    }

    // ---- With the real Claude Code. Costs a little of the plan: cargo test live -- --ignored ----

    fn live(name: &str) -> (Agent, std::path::PathBuf, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("muse-live-{name}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        (Agent::default(), std::env::var("USERPROFILE").unwrap().into(), dir)
    }

    fn until(rx: &Receiver<Value>, k: &str) -> Value {
        let end = Instant::now() + Duration::from_secs(75);
        loop {
            let v = rx.recv_timeout(end.saturating_duration_since(Instant::now())).unwrap_or_else(|_| panic!("no {k}"));
            println!("{v}");
            if v["k"] == k {
                return v;
            }
            assert_ne!(v["k"], "done", "ended before {k}");
        }
    }

    /// Every tool asks before it runs; all are refused here.
    fn asks_for(tool: &str, how: &str) {
        let (a, home, dir) = live(tool);
        std::fs::write(dir.join("note.txt"), "pelican").unwrap();
        let (tx, rx) = channel();
        a.send(&home, dir.to_str().unwrap(), &format!("This is a test of your {tool} tool. Call it exactly once, {how}. If refused, stop."), move |v| drop(tx.send(v))).unwrap();
        let q = until(&rx, "ask");
        assert_eq!(q["tool"], tool);
        a.answer(q["id"].as_str().unwrap(), false).unwrap();
        until(&rx, "done");
        assert_eq!(std::fs::read_to_string(dir.join("note.txt")).unwrap(), "pelican");
    }

    #[test]
    #[ignore]
    fn live_every_tool_asks() {
        let all = [
            ("Read", "on note.txt"),
            ("Glob", "with pattern *.txt"),
            ("Grep", "with pattern pelican"),
            ("Write", "to create new.txt containing hi"),
            ("Bash", "with command ls"),
            ("PowerShell", "with command Get-Date"),
            ("WebSearch", "for: weather"),
            ("WebFetch", "on https://example.com asking for the title"),
            ("Agent", "with a general-purpose helper that says ok"),
        ];
        for some in all.chunks(3) {
            let t: Vec<_> = some.iter().map(|&(t, h)| std::thread::spawn(move || asks_for(t, h))).collect();
            t.into_iter().for_each(|t| t.join().unwrap());
        }
    }

    #[test]
    #[ignore]
    fn live_edit_asks_after_an_allowed_read() {
        let (a, home, dir) = live("edit");
        std::fs::write(dir.join("note.txt"), "pelican").unwrap();
        let (tx, rx) = channel();
        a.send(&home, dir.to_str().unwrap(), "Read note.txt with the Read tool, then use the Edit tool to change pelican to heron.", move |v| drop(tx.send(v))).unwrap();
        for tool in ["Read", "Edit"] {
            let q = until(&rx, "ask");
            assert_eq!(q["tool"], tool);
            assert_eq!(std::fs::read_to_string(dir.join("note.txt")).unwrap(), "pelican");
            a.answer(q["id"].as_str().unwrap(), true).unwrap();
        }
        until(&rx, "done");
        assert_eq!(std::fs::read_to_string(dir.join("note.txt")).unwrap(), "heron");
    }

    #[test]
    #[ignore]
    fn live_stop_ends_a_running_command_and_the_chat_goes_on() {
        let (a, home, dir) = live("stop");
        let folder = dir.to_str().unwrap().to_string();
        let (tx, rx) = channel();
        let tx2 = tx.clone();
        a.send(&home, &folder, "My lucky word is pelican. Run exactly this with Bash: for i in $(seq 40); do echo $i >> count.txt; sleep 0.5; done", move |v| drop(tx.send(v))).unwrap();
        let q = until(&rx, "ask");
        a.answer(q["id"].as_str().unwrap(), true).unwrap();
        let count = || std::fs::read_to_string(dir.join("count.txt")).map_or(0, |s| s.lines().count());
        let t = Instant::now();
        while count() < 3 {
            assert!(t.elapsed().as_secs() < 30, "command never ran");
            std::thread::sleep(Duration::from_millis(200));
        }
        a.stop();
        std::thread::sleep(Duration::from_millis(700));
        let n = count();
        std::thread::sleep(Duration::from_secs(3));
        assert_eq!(count(), n, "the command survived the stop");
        a.send(&home, &folder, "Do not use tools. What is my lucky word?", move |v| drop(tx2.send(v))).unwrap();
        assert!(until(&rx, "text")["text"].as_str().unwrap().to_lowercase().contains("pelican"));
    }

    #[test]
    #[ignore]
    fn live_closing_while_asked_does_nothing() {
        let (a, home, dir) = live("close");
        let (tx, rx) = channel();
        a.send(&home, dir.to_str().unwrap(), "Use Write to create new.txt containing hi.", move |v| drop(tx.send(v))).unwrap();
        let q = until(&rx, "ask");
        a.reset();
        a.answer(q["id"].as_str().unwrap(), true).unwrap(); // too late
        std::thread::sleep(Duration::from_secs(3));
        assert!(!dir.join("new.txt").exists());
    }

    #[test]
    #[ignore]
    fn live_helpers_are_counted_and_waited_for() {
        let (a, home, dir) = live("helpers");
        let (tx, rx) = channel();
        let say = "Launch two general-purpose helpers in parallel, in the background. Each runs Bash 'sleep 8' and then says ok.";
        a.send(&home, dir.to_str().unwrap(), say, move |v| drop(tx.send(v))).unwrap();
        let before = workers(&home.join(".claude"), a.session().as_deref(), crate::win::is_claude).len();
        let (mut most, mut waited) = (0, false);
        let end = Instant::now() + Duration::from_secs(80);
        loop {
            assert!(Instant::now() < end, "never finished");
            most = most.max(workers(&home.join(".claude"), a.session().as_deref(), crate::win::is_claude).len());
            let Ok(v) = rx.recv_timeout(Duration::from_millis(500)) else { continue };
            println!("{v}");
            if v["k"] == "ask" {
                a.answer(v["id"].as_str().unwrap(), true).unwrap();
            }
            if v["k"] == "done" {
                if v["more"] == false { break }
                waited = true;
            }
        }
        println!("before {before}, most {most}, waited {waited}");
        assert!(most >= before + 2);
    }
}
