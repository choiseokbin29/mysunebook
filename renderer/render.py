"""Render a Charl request using files downloaded into a local folder."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import textwrap

FPS = 24
MAX_SECONDS = 1800
NAME = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,510}")
IMAGES = {"jpg": "mjpeg", "jpeg": "mjpeg", "png": "png", "webp": "webp"}
AUDIO = {"mp3": "mp3", "wav": "wav"}


def run(program, args, folder, *, capture=False):
    return subprocess.run(
        [program, *args], cwd=folder, check=True, timeout=600,
        text=True, capture_output=capture, stdin=subprocess.DEVNULL,
    )


def get_asset(root, name, allowed):
    if not isinstance(name, str) or not NAME.fullmatch(name):
        raise ValueError("자료 파일 이름이 올바르지 않습니다.")
    source = root / name
    suffix = source.suffix.lower().lstrip(".")
    if suffix not in allowed or source.is_symlink() or not source.is_file():
        raise ValueError(f"자료 폴더에서 지원되는 파일을 찾을 수 없습니다: {name}")
    if not 0 < source.stat().st_size <= 50 * 1024 * 1024:
        raise ValueError(f"자료 크기가 허용 범위를 벗어났습니다: {name}")
    return source, allowed[suffix]


def audio_duration(probe, folder, file_name, demuxer):
    result = run(probe, [
        "-v", "error", "-protocol_whitelist", "file", "-f", demuxer,
        "-show_entries", "format=duration:stream=codec_type",
        "-of", "json", "-i", file_name,
    ], folder, capture=True)
    data = json.loads(result.stdout)
    duration = float(data.get("format", {}).get("duration", 0))
    if not any(stream["codec_type"] == "audio" for stream in data.get("streams", [])):
        raise ValueError("선택한 파일에 음성이 없습니다.")
    if not math.isfinite(duration) or not 0 < duration <= MAX_SECONDS:
        raise ValueError("음성 길이를 확인할 수 없거나 제한 시간을 초과합니다.")
    return duration


def load_request(path):
    if path.stat().st_size > 250_000:
        raise ValueError("조립 요청 파일이 너무 큽니다.")
    request = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(request, dict) or request.get("format") != "charl-render-request" or request.get("version") != 1:
        raise ValueError("지원하는 찰 출판사 조립 요청 파일을 선택해 주세요.")
    scenes = request.get("segments")
    if not isinstance(scenes, list) or not 1 <= len(scenes) <= 100:
        raise ValueError("장면은 1~100개여야 합니다.")
    for scene in scenes:
        if not isinstance(scene, dict):
            raise ValueError("장면 형식이 올바르지 않습니다.")
        text = scene.get("text")
        if not isinstance(text, str) or len(text) > 500 or "\x00" in text:
            raise ValueError("장면의 자막은 500자 이하여야 합니다.")
    return scenes


def render(args):
    scenes = load_request(args.request)
    root = args.assets.resolve(strict=True)
    target = args.output.absolute()
    if target.suffix.lower() != ".mp4" or target.exists():
        raise ValueError("기존 파일과 이름이 겹치지 않는 MP4 출력 경로를 지정해 주세요.")
    fonts_needed = any(scene["text"] for scene in scenes)
    if fonts_needed and (not args.font or not args.font.is_file()):
        raise ValueError("자막이 있는 조립에는 --font로 한글 글꼴을 지정해 주세요.")

    with tempfile.TemporaryDirectory(prefix=".charl-render-", dir=target.parent) as directory:
        folder = Path(directory)
        if fonts_needed:
            shutil.copyfile(args.font, folder / "caption-font.ttf")

        prepared = []
        total = 0
        for idx, scene in enumerate(scenes):
            image, decoder = get_asset(root, scene.get("image"), IMAGES)
            audio, demuxer = get_asset(root, scene.get("audio"), AUDIO)
            # Fixed input names prevent request data from entering FFmpeg expressions.
            image_name = f"image-{idx}{image.suffix.lower()}"
            audio_name = f"audio-{idx}{audio.suffix.lower()}"
            shutil.copyfile(image, folder / image_name)
            shutil.copyfile(audio, folder / audio_name)
            duration = audio_duration(args.ffprobe, folder, audio_name, demuxer)
            frames = math.ceil(duration * FPS)
            total += frames
            if total > MAX_SECONDS * FPS:
                raise ValueError("영상의 전체 길이가 30분을 초과합니다.")
            prepared.append((image_name, decoder, audio_name, demuxer, frames, scene["text"]))

        parts = []
        for idx, (image, decoder, audio, demuxer, frames, caption) in enumerate(prepared):
            filters = ("scale=1280:720:force_original_aspect_ratio=decrease,"
                       "pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1")
            if caption:
                filename = f"caption-{idx}.txt"
                lines = [line for paragraph in caption.splitlines()
                         for line in (textwrap.wrap(paragraph, width=32) or [""])]
                if len(lines) > 8:
                    raise ValueError("자막을 8줄 이내로 줄이거나 장면을 나누어 주세요.")
                (folder / filename).write_text("\n".join(lines), encoding="utf-8")
                filters += (f",drawtext=fontfile=caption-font.ttf:textfile={filename}:expansion=none:"
                            "fontsize=30:fontcolor=white:box=1:boxcolor=black@0.72:"
                            "boxborderw=10:x=max(40\\,(w-tw)/2):y=h-th-55")
            name = f"part-{idx}.mp4"
            run(args.ffmpeg, [
                "-hide_banner", "-loglevel", "error", "-nostdin", "-filter_threads", "1",
                "-protocol_whitelist", "file", "-f", "image2", "-c:v", decoder,
                "-pattern_type", "none", "-loop", "1", "-framerate", str(FPS), "-i", image,
                "-protocol_whitelist", "file", "-f", demuxer, "-i", audio,
                "-map", "0:v:0", "-map", "1:a:0", "-vf", filters, "-af", "apad",
                "-t", f"{frames / FPS:.9f}", "-c:v", "libx264", "-threads", "2",
                "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "aac",
                "-ar", "48000", "-ac", "2", name,
            ], folder)
            parts.append(name)
            print(f"장면 {idx + 1}/{len(prepared)} 조립 완료", flush=True)

        (folder / "concat.txt").write_text("".join(f"file '{name}'\n" for name in parts), encoding="ascii")
        run(args.ffmpeg, [
            "-hide_banner", "-loglevel", "error", "-nostdin", "-f", "concat",
            "-safe", "1", "-i", "concat.txt", "-c", "copy", "-movflags", "+faststart", "result.mp4",
        ], folder)
        result = json.loads(run(args.ffprobe, [
            "-v", "error", "-show_entries", "stream=codec_name,codec_type:format=duration",
            "-of", "json", "result.mp4",
        ], folder, capture=True).stdout)
        codecs = {stream["codec_type"]: stream["codec_name"] for stream in result["streams"]}
        actual = float(result["format"]["duration"])
        if codecs != {"video": "h264", "audio": "aac"} or not (0 < actual and abs(actual - total / FPS) < len(parts) * 0.05 + 0.15):
            raise ValueError("완성 파일의 트랙 또는 길이가 예상과 다릅니다.")
        # A concurrent render must never overwrite the other completed file.
        os.link(folder / "result.mp4", target)
        print(f"{target.name} · {actual:.2f}초")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("request", type=Path)
    parser.add_argument("assets", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--font", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--ffprobe", default="ffprobe")
    args = parser.parse_args()
    try:
        render(args)
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"조립 실패: {error}\n")


if __name__ == "__main__":
    main()
