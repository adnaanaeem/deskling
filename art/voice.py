"""Records what Deskling says into ui/voice/, in the Kokoro voice "Fable". Only new lines are recorded; old files go.
Needs Python 3.12 with `kokoro==0.9.4 torch==2.7.1 soundfile`, and ffmpeg. `--check` only lists what is missing."""
import re, subprocess, sys
from pathlib import Path

ui = Path(__file__).parent.parent / "ui"
out = ui / "voice"
# Every whole sentence in quotes in the two files. Lines with numbers in them have an `aloud` version in pet.js.
quoted = re.findall(r"'([“A-Z][^'\n]* [^'\n]*[.!?”])'", "\n".join((ui / f).read_text("utf8") for f in ("lines.js", "pet.js")))
lines = {re.sub(r"[^a-z0-9]+", "-", t.lower())[:60] + ".ogg": t for t in quoted}  # the same name as in pet.js
assert len(lines) == len(set(quoted)), "two lines share a file name"
out.mkdir(exist_ok=True)
have = {p.name for p in out.glob("*.ogg")}
todo = {f: t for f, t in lines.items() if f not in have}
print(f"{len(lines)} lines, {len(todo)} to record, {len(have - set(lines))} to delete")
if "--check" in sys.argv:
    print(*todo.values(), sep="\n")
    sys.exit(bool(todo or have - set(lines)))
for f in have - set(lines):
    (out / f).unlink()


def spoken(t):
    for a, b in {"’": "'", "console.log": "console dot log", "C#": "C sharp", "SQL": "sequel", "UDP": "U D P"}.items():
        t = t.replace(a, b)
    return re.sub(r"\b[A-Z]{3,}\b", lambda m: m[0].lower(), t)  # shouting is not spelling


if todo:
    import numpy as np
    from kokoro import KPipeline

    say = KPipeline(lang_code="b", repo_id="hexgrad/Kokoro-82M")
    for f, t in todo.items():
        parts = list(say(spoken(t), voice="bm_fable"))
        a = np.concatenate([p.audio.numpy() for p in parts])
        loud = np.flatnonzero(abs(a) > 0.01)
        a = a[max(0, loud[0] - 480) : loud[-1] + 2400]
        a *= min(0.1 / np.sqrt(np.mean(a**2)), 0.95 / abs(a).max())  # all equally loud
        cmd = "ffmpeg -y -loglevel error -f f32le -ar 24000 -ac 1 -i - -c:a libopus -b:a 32k".split()
        subprocess.run([*cmd, str(out / f)], input=a.astype("<f4").tobytes(), check=True)
        print(f"{len(a) / 24000:.1f}s  {t}  /{' '.join(p.phonemes for p in parts)}/", flush=True)
