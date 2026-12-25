#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
"""Download Instagram reels and prepare each one for reading.

For every link: video, caption and stats, timestamped transcript, full-size
frames and timestamped contact sheets, tied together by <out>/<id>/source.md.
Safe to run again: finished work is kept, failed links are retried.
"""
import argparse
import datetime as dt
import json
import random
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

MODEL = "mlx-community/whisper-large-v3-turbo"
LINK = re.compile(r"(?:https?://)?(?:\w+\.)?instagram\.com/(?:(?!share/)[\w.]+/)?(reels?|p|tv)/(?!audio/)([\w-]+)", re.I)
INSTALL = {
    "yt-dlp": 'uv tool install "yt-dlp[default,curl-cffi]"',
    "mlx_whisper": "uv tool install mlx-whisper",
    "ffmpeg": "brew install ffmpeg",
    "ffprobe": "brew install ffmpeg",
}


def find_tools():
    found, missing = {}, []
    for name, how in INSTALL.items():
        path = shutil.which(name) or shutil.which(name, path=str(Path.home() / ".local/bin"))
        if path:
            found[name] = path
        else:
            missing.append(f"  {name}: {how}")
    if missing:
        sys.exit("Missing tools, install them first:\n" + "\n".join(missing))
    return found


def run(cmd, cwd=None):
    return subprocess.run([str(c) for c in cmd], cwd=cwd, capture_output=True, text=True, errors="replace")


def clock(seconds):
    tenths = round(seconds * 10)
    return f"{tenths // 600}:{tenths % 600 / 10:04.1f}"


def interval(text):
    value = float(text)
    if not 0 < value < float("inf"):
        raise argparse.ArgumentTypeError("must be a number of seconds above 0")
    return value


def parse_links(items):
    ids, skipped = {}, []
    for item in items:
        is_text = LINK.search(item) or not Path(item).is_file()
        text = item if is_text else Path(item).read_text()
        links = list(LINK.finditer(text))
        for m in links:
            kind = "p" if m[1].lower() == "p" else "reel"
            ids.setdefault(m[2], f"https://www.instagram.com/{kind}/{m[2]}/")
        others = re.findall(r"(?:https?://|(?:www\.)?instagram\.com/)\S+", LINK.sub(" ", text), re.I)
        skipped += others or ([] if links else [item])
    return ids, skipped


def download(tools, url, folder, cookies):
    cmd = [tools["yt-dlp"], "--no-progress", "--write-info-json", "-I", "1",
           "-o", "video.%(ext)s", "-o", "infojson:video",
           "--no-write-playlist-metafiles", "--merge-output-format", "mp4"]
    if cookies:
        cmd += ["--cookies-from-browser", cookies]
    r = run(cmd + [url], cwd=folder)
    if (folder / "video.mp4").exists():
        return None
    errors = [l for l in r.stderr.splitlines() if "ERROR" in l] or r.stderr.splitlines()[-1:]
    return errors[0] if errors else "no video in this post"


def extract_frames(tools, folder, every):
    done = folder / "frames.json"
    if done.exists():
        saved = json.loads(done.read_text())
        if saved["every"] == every:
            return saved["frames"]
        done.unlink()
    for sub in ("frames", "sheets"):
        shutil.rmtree(folder / sub, ignore_errors=True)
        (folder / sub).mkdir()
    pick = f"isnan(prev_selected_t)+gte(t-prev_selected_t\\,{every})+gt(scene\\,0.3)"
    r = run([tools["ffmpeg"], "-hide_banner", "-i", "video.mp4", "-an",
             "-vf", f"select='{pick}',showinfo", "-fps_mode", "passthrough", "-q:v", "3",
             "frames/%05d.jpg"], cwd=folder)
    times = [float(t) for t in re.findall(r"showinfo.*?pts_time:([\d.]+)", r.stderr)]
    files = sorted((folder / "frames").glob("*.jpg"))
    if not files or len(files) != len(times):
        raise RuntimeError(f"ffmpeg wrote {len(files)} frames for {len(times)} timestamps: {r.stderr[-300:]}")
    frames = []
    for f, t in zip(files, times):
        name = f"{t:07.2f}.jpg"
        f.rename(f.with_name(name))
        frames.append({"t": t, "file": name})
    make_sheets(folder, frames)
    done.write_text(json.dumps({"every": every, "frames": frames}))
    return frames


def make_sheets(folder, frames):
    with Image.open(folder / "frames" / frames[0]["file"]) as im:
        w, h = im.size
    cols, rows, tw = (5, 2, 300) if h >= w else (2, 3, 720)
    th, bar = round(tw * h / w), 30
    font = ImageFont.load_default(size=19)
    per = cols * rows
    for i in range(0, len(frames), per):
        group = frames[i:i + per]
        used = -(-len(group) // cols)
        sheet = Image.new("RGB", (cols * tw, used * (th + bar)), "black")
        draw = ImageDraw.Draw(sheet)
        for n, fr in enumerate(group):
            x, y = (n % cols) * tw, (n // cols) * (th + bar)
            draw.text((x + 8, y + 2), f"{clock(fr['t'])}   {fr['file']}", fill="yellow", font=font)
            with Image.open(folder / "frames" / fr["file"]) as im:
                sheet.paste(im.convert("RGB").resize((tw, th), Image.LANCZOS), (x, y + bar))
            fr["sheet"] = i // per + 1
        sheet.save(folder / "sheets" / f"sheet-{i // per + 1:02d}.jpg", quality=88)


def transcribe(tools, folder, language):
    """One mlx_whisper call per reel: given several files, it writes them all to the first one's name."""
    done = folder / "transcript.json"
    if done.exists():
        if not language or json.loads(done.read_text()).get("language") == language:
            return
    if not probe(tools, folder, "-select_streams", "a", "-show_entries", "stream=index"):
        return
    wav, fresh = folder / "audio.wav", folder / "transcript-new.json"
    r = run([tools["ffmpeg"], "-v", "error", "-y", "-i", folder / "video.mp4", "-vn", "-ac", "1", "-ar", "16000", wav])
    if r.returncode:
        raise RuntimeError(f"reading the sound failed: {r.stderr[-300:]}")
    cmd = [tools["mlx_whisper"], "--model", MODEL, "--word-timestamps", "True",
           "--hallucination-silence-threshold", "2", "--condition-on-previous-text", "False",
           "--verbose", "False", "-f", "json", "-o", folder, "--output-name", fresh.stem]
    r = run(cmd + (["--language", language] if language else []) + [wav])
    if not fresh.exists():
        raise RuntimeError(f"transcription failed: {r.stderr[-300:]}")
    fresh.replace(done)
    wav.unlink()


def probe(tools, folder, *what):
    r = run([tools["ffprobe"], "-v", "error", *what, "-of", "csv=p=0", folder / "video.mp4"])
    if r.returncode:
        raise RuntimeError(f"unreadable video: {r.stderr[-300:]}")
    return r.stdout.strip()


def write_source(tools, folder, url, frames, every):
    info_file = folder / "video.info.json"
    info = json.loads(info_file.read_text()) if info_file.exists() else {}
    posted = dt.date.fromtimestamp(info["timestamp"]).isoformat() if info.get("timestamp") else "unknown"
    lines = [
        f"# {folder.name}", "",
        f"- Link: {url}",
        f"- Author: {info.get('uploader', 'unknown')} (@{info.get('channel', 'unknown')})",
        f"- Posted: {posted}",
        f"- Likes: {info.get('like_count', 'unknown')}, comments: {info.get('comment_count', 'unknown')} (when downloaded)",
        f"- Length: {clock(float(probe(tools, folder, '-show_entries', 'format=duration')))}",
    ]
    if (info.get("playlist_count") or 1) > 1:
        lines.append(f"- WARNING: the post has {info['playlist_count']} items; only the first is here")
    lines += ["", "## Caption", "", info.get("description") or "(none)", "", "## Transcript", ""]
    if not (folder / "transcript.json").exists():
        lines.append("(the video has no sound)")
    else:
        data = json.loads((folder / "transcript.json").read_text())
        lines += [f"Language: {data.get('language')}. `[?]` marks speech Whisper was unsure of.", ""]
        for s in data["segments"]:
            unsure = s["no_speech_prob"] > 0.6 or s["avg_logprob"] < -0.8 or s["compression_ratio"] > 2.4
            lines.append(f"- {clock(s['start'])}–{clock(s['end'])} {'[?] ' if unsure else ''}{s['text'].strip()}")
        if not data["segments"]:
            lines.append("(no speech found)")
    lines += ["", "## Contact sheets", "",
              f"{len(frames)} frames: one every {every:g} s, plus hard cuts. Shorter moments can be missing.", ""]
    sheets = {}
    for fr in frames:
        sheets.setdefault(fr["sheet"], []).append(fr["t"])
    lines += [f"- sheets/sheet-{n:02d}.jpg: {clock(ts[0])}–{clock(ts[-1])}" for n, ts in sheets.items()]
    comments = [c for c in info.get("comments") or [] if c.get("text")]
    if comments:
        lines += ["", f"## Comments ({len(comments)} of {info.get('comment_count', '?')})", ""]
        lines += [f"- @{c.get('author')}: {' '.join(c['text'].split())}" for c in comments]
    (folder / "source.md").write_text("\n".join(lines) + "\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("links", nargs="+", help="reel links, or text files that contain them")
    ap.add_argument("--out", required=True, type=Path, help="folder for this batch")
    ap.add_argument("--every", type=interval, default=0.5, help="longest gap between frames, in seconds (default 0.5)")
    ap.add_argument("--language", help="force the spoken language, e.g. ro (default: detected per reel)")
    ap.add_argument("--cookies-from-browser", metavar="BROWSER", help="use this browser's Instagram login")
    args = ap.parse_args()

    tools = find_tools()
    out = args.out.expanduser().resolve()
    ids, skipped = parse_links(args.links)
    failed, ready = {}, []

    fetched = False
    for rid, url in ids.items():
        folder = out / rid
        folder.mkdir(parents=True, exist_ok=True)
        if not (folder / "video.mp4").exists():
            if fetched:
                time.sleep(random.uniform(3, 7))
            fetched = True
            error = download(tools, url, folder, args.cookies_from_browser)
            if error:
                failed[rid] = error
                continue
        ready.append(folder)
        print(f"downloaded {rid}", flush=True)

    with ThreadPoolExecutor(3) as pool, ThreadPoolExecutor(1) as gpu:
        jobs = {f: (pool.submit(extract_frames, tools, f, args.every),
                    gpu.submit(transcribe, tools, f, args.language)) for f in ready}
    done = 0
    for folder, (frames, speech) in jobs.items():
        try:
            speech.result()
            write_source(tools, folder, ids[folder.name], frames.result(), args.every)
            done += 1
            print(f"READY  {folder / 'source.md'}")
        except Exception as e:
            failed[folder.name] = str(e)
    for rid, error in failed.items():
        print(f"FAILED {ids[rid]}: {error}")
    for text in skipped:
        print(f"SKIPPED (no reel link in it): {text}")
    print(f"{done} of {len(ids)} ready, {len(skipped)} skipped")
    sys.exit(1 if failed or not ids or skipped else 0)


if __name__ == "__main__":
    main()
