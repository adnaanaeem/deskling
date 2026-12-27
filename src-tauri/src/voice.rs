//! Speaks new sentences in the voice "Fable", on this computer. The voice is a separate download, run as its own program.
use crate::day::system;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const FROM: &str = "https://github.com/k2-fsa/sherpa-onnx/releases/download";
const PARTS: [(&str, &str, &str); 2] = [
    ("engine", "v1.13.8/sherpa-onnx-v1.13.8-win-x64-shared-MT-Release", "6dffdc715a4465b989446a6105265d2cb345e7101591a17d35534b6758f6e8df"),
    ("model", "tts-models/kokoro-int8-multi-lang-v1_0", "986f8279096a8feeba7debbb229c9d878cb52caed46ad53279b2a0557bf121d7"),
];
const FABLE: &str = "25";
const NO_WINDOW_AND_LOW_PRIORITY: u32 = 0x0800_0000 | 0x0000_4000;

fn inside(dir: &Path, part: usize) -> PathBuf {
    let (folder, file, _) = PARTS[part];
    dir.join(folder).join(file.rsplit('/').next().unwrap_or(file))
}

pub fn installed(dir: &Path) -> bool {
    inside(dir, 0).join("bin/sherpa-onnx-offline-tts.exe").is_file() && inside(dir, 1).join("model.int8.onnx").is_file()
}

/// Downloads both parts, about 157 MB, and keeps them only if they are exactly the files this was made for.
pub fn install(dir: &Path) -> Result<(), String> {
    let ok = |c: &mut Command, what: &str| match c.output() {
        Ok(o) if o.status.success() => Ok(o.stdout),
        _ => Err(format!("Could not {what} the voice. Check your internet connection and disk space, then try again.")),
    };
    for (folder, file, sum) in PARTS {
        let (to, pack) = (dir.join(folder), dir.join(format!("{folder}.tar.bz2")));
        std::fs::create_dir_all(&to).map_err(|e| e.to_string())?;
        ok(system("curl.exe").args(["-sfL", "--retry", "2", "-o"]).arg(&pack).arg(format!("{FROM}/{file}.tar.bz2")), "download")?;
        let hash = ok(system("certutil.exe").arg("-hashfile").arg(&pack).arg("SHA256"), "check")?;
        if !String::from_utf8_lossy(&hash).replace(' ', "").to_lowercase().contains(sum) {
            let _ = std::fs::remove_file(&pack);
            return Err("The downloaded voice is not the file I expected, so I deleted it.".into());
        }
        let done = ok(system("tar.exe").arg("-xjf").arg(&pack).arg("-C").arg(&to), "unpack");
        let _ = std::fs::remove_file(&pack);
        done?;
    }
    installed(dir).then_some(()).ok_or("The voice is incomplete.".into())
}

/// What is written, the way it is said.
fn spoken(text: &str) -> String {
    let t = text.replace('°', " degrees").replace('%', " percent").replace(['“', '”'], "").replace('’', "'").replace('…', ".");
    t.trim_start_matches('-').to_string()
}

/// Makes one sentence as a sound file. Slow on a busy computer, so it is done ahead of time and gives way to other programs.
pub fn make(dir: &Path, text: &str) -> Option<Vec<u8>> {
    let (engine, model, out) = (inside(dir, 0), inside(dir, 1), dir.join("line.wav"));
    let arg = |name: &str, file: &str| format!("--kokoro-{name}={}", model.join(file).display());
    let done = Command::new(engine.join("bin/sherpa-onnx-offline-tts.exe"))
        .args([arg("model", "model.int8.onnx"), arg("voices", "voices.bin"), arg("tokens", "tokens.txt"), arg("data-dir", "espeak-ng-data"), arg("lexicon", "lexicon-gb-en.txt")])
        .args(["--num-threads=2", &format!("--sid={FABLE}"), "--kokoro-lang=en-gb-x-rp"])
        .arg(format!("--output-filename={}", out.display()))
        .arg(spoken(text))
        .creation_flags(NO_WINDOW_AND_LOW_PRIORITY)
        .output();
    let sound = done.ok().filter(|o| o.status.success()).and_then(|_| std::fs::read(&out).ok());
    let _ = std::fs::remove_file(&out);
    sound.filter(|s| s.len() > 1000)
}

#[cfg(test)]
mod tests {
    #[test]
    fn says_signs_as_words() {
        assert_eq!(super::spoken("It is 12° today, “40%” chance"), "It is 12 degrees today, 40 percent chance");
        assert_eq!(super::spoken("--sid=1"), "sid=1"); // never an option for the program
    }
}
