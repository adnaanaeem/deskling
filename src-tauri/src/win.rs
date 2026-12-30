//! What Windows can tell us without hooks: idle time, the foreground program, the cursor.
//! Window titles, keystrokes and screen contents are never read.
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::Path;
use std::time::UNIX_EPOCH;
use windows::core::{w, PCWSTR, PWSTR};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager as Media, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Playback,
};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::JobObjects::*;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub fn idle_secs() -> i64 {
    let mut info = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        if !GetLastInputInfo(&mut info).as_bool() {
            return 0;
        }
        (GetTickCount().wrapping_sub(info.dwTime) / 1000) as i64
    }
}

/// Does the sound go to headphones? Windows knows which kind of device it plays on.
pub fn headphones() -> bool {
    let form = || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let kind = all.GetDefaultAudioEndpoint(eRender, eConsole)?.OpenPropertyStore(STGM_READ)?.GetValue(&PKEY_AudioEndpoint_FormFactor)?;
        u32::try_from(&kind)
    };
    form().is_ok_and(|f| f == Headphones.0 as u32 || f == Headset.0 as u32)
}

/// Is an app playing music or a video? Asks only whether it plays, never what. Our own voice and excluded apps do not count.
pub fn playing(excluded: &[String]) -> bool {
    let any = || -> windows::core::Result<bool> {
        for s in Media::RequestAsync()?.join()?.GetSessions()? {
            let app = s.SourceAppUserModelId()?.to_string().to_lowercase();
            let skip = app.contains("deskling") || app.contains("webview2") || excluded.iter().any(|e| app.contains(&e.to_lowercase()));
            if !skip && s.GetPlaybackInfo()?.PlaybackStatus()? == Playback::Playing {
                return Ok(true);
            }
        }
        Ok(false)
    };
    any().unwrap_or(false)
}

fn exe_path(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        ok.ok()?;
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

/// Is this process Claude Code? Process numbers get reused, so the name counts too.
pub fn is_claude(pid: u32) -> bool {
    exe_path(pid).is_some_and(|p| p.to_lowercase().ends_with("\\claude.exe"))
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

pub struct Foreground {
    pub app: Option<String>,
    pub locked: bool,
    /// Covers the whole monitor that `pet` is on.
    pub fullscreen: bool,
}

pub fn foreground(pet: HWND) -> Foreground {
    let mut out = Foreground { app: None, locked: false, fullscreen: false };
    let hwnd = unsafe { GetForegroundWindow() };
    let pid = window_pid(hwnd);
    if hwnd.is_invalid() || pid == std::process::id() {
        return out;
    }
    let Some(mut path) = exe_path(pid) else { return out };
    if path.to_lowercase().ends_with("applicationframehost.exe") {
        // Store apps are hosted; the real process owns the inner window.
        if let Ok(child) = unsafe { FindWindowExW(Some(hwnd), None, w!("Windows.UI.Core.CoreWindow"), None) } {
            path = exe_path(window_pid(child)).unwrap_or(path);
        }
    }
    let stem = Path::new(&path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let lower = stem.to_lowercase();
    out.locked = lower == "lockapp" || lower == "logonui";
    out.fullscreen = lower != "explorer" && covers_monitor(hwnd, pet);
    out.app = Some(app_name(&stem, &lower));
    if out.app.as_deref() == Some("Terminal") && claude_cli_running() {
        out.app = Some("Claude Code".into());
    }
    out
}

fn app_name(stem: &str, lower: &str) -> String {
    match lower {
        "claude" => "Claude",
        "studio64" => "Android Studio",
        "code" | "code - insiders" => "VS Code",
        "cursor" => "Cursor",
        "windsurf" => "Windsurf",
        "devenv" => "Visual Studio",
        "idea64" => "IntelliJ IDEA",
        "pycharm64" => "PyCharm",
        "webstorm64" => "WebStorm",
        "rider64" => "Rider",
        "zed" => "Zed",
        "sublime_text" => "Sublime Text",
        "notepad++" => "Notepad++",
        "gvim" | "nvim-qt" | "neovide" => "Vim",
        "windowsterminal" | "cmd" | "powershell" | "pwsh" | "wezterm-gui" | "alacritty" | "mintty" | "conhost" => {
            "Terminal"
        }
        "githubdesktop" => "GitHub Desktop",
        "chrome" => "Chrome",
        "msedge" => "Edge",
        "firefox" => "Firefox",
        "explorer" => "File Explorer",
        "winword" => "Word",
        "powerpnt" => "PowerPoint",
        "ms-teams" => "Teams",
        "systemsettings" => "Settings",
        "applicationframehost" => "Windows app",
        _ => {
            let mut c = stem.chars();
            return c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default();
        }
    }
    .into()
}

fn monitor_rect(m: HMONITOR) -> RECT {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let _ = unsafe { GetMonitorInfoW(m, &mut info) };
    info.rcMonitor
}

fn covers_monitor(hwnd: HWND, pet: HWND) -> bool {
    unsafe {
        let m = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        m == MonitorFromWindow(pet, MONITOR_DEFAULTTONEAREST) && window_rect(hwnd) == monitor_rect(m)
    }
}

/// False when the monitor the window was on has been unplugged.
pub fn on_a_monitor(hwnd: HWND) -> bool {
    unsafe { !MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL).is_invalid() }
}

pub fn window_rect(hwnd: HWND) -> RECT {
    let mut r = RECT::default();
    let _ = unsafe { GetWindowRect(hwnd, &mut r) };
    r
}

pub fn is_front(hwnd: HWND) -> bool {
    unsafe { GetForegroundWindow() == hwnd }
}

pub fn cursor() -> POINT {
    let mut p = POINT::default();
    let _ = unsafe { GetCursorPos(&mut p) };
    p
}

pub fn mouse_down() -> bool {
    unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0 }
}

/// Is the `claude` command line tool running outside the Claude desktop app?
fn claude_cli_running() -> bool {
    let mut procs: Vec<(u32, u32, String)> = vec![];
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return false };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(0);
            procs.push((e.th32ProcessID, e.th32ParentProcessID, String::from_utf16_lossy(&e.szExeFile[..len])));
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    let claudes: Vec<_> = procs.iter().filter(|p| p.2.eq_ignore_ascii_case("claude.exe")).collect();
    claudes.iter().any(|p| {
        !claudes.iter().any(|q| q.0 == p.1)
            && exe_path(p.0).is_some_and(|path| {
                let path = path.to_lowercase();
                !path.contains("\\windowsapps\\") && !path.contains("\\anthropicclaude\\")
            })
    })
}

/// When any Claude Code transcript was last written. Looks at file times only, never contents.
pub fn newest_transcript(dir: &Path) -> i64 {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    entries
        .flatten()
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            if meta.is_dir() {
                return Some(newest_transcript(&e.path()));
            }
            if e.path().extension()? != "jsonl" {
                return None;
            }
            Some(meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs() as i64)
        })
        .max()
        .unwrap_or(0)
}

/// Holds a program and everything it starts. All of it ends when this is dropped, or when Deskling itself dies.
pub struct Job(#[allow(dead_code)] OwnedHandle);

impl Job {
    pub fn holding(child: &std::process::Child) -> windows::core::Result<Job> {
        unsafe {
            let h = CreateJobObjectW(None, PCWSTR::null())?;
            let job = Job(OwnedHandle::from_raw_handle(h.0));
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(h, JobObjectExtendedLimitInformation, &info as *const _ as _, size_of_val(&info) as u32)?;
            AssignProcessToJobObject(h, HANDLE(child.as_raw_handle()))?;
            Ok(job)
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_excluded_player_does_not_count() {
        // Both must answer, whatever this computer has or plays.
        println!("headphones: {}, playing: {}", super::headphones(), super::playing(&[]));
        assert!(!super::playing(&[String::new()])); // "" is part of every name, so everything is excluded
    }
}
