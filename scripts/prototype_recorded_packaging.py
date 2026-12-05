"""Bounded five-second stream-copy experiment; never imported by the integration.

Input is one existing fMP4 init file plus one media fragment. FFmpeg only demuxes
and muxes compressed packets: both codecs are explicitly 'copy'. No encoder,
decoder, resizing, or additional bitrate rendition is requested. This command
requires an existing FFmpeg binary; it adds no Home Assistant dependencies.

Run once per process for an isolated child peak-RSS measurement. This prototype
does not implement HTTP permissions, concurrent sessions, or hour-long manifests.
"""

from __future__ import annotations

import argparse
import json
import math
import resource
import shutil
import subprocess
import sys
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from time import perf_counter

MAX_INPUT_BYTES = 64 * 1024 * 1024
MAX_OUTPUT_BYTES = 70 * 1024 * 1024
TARGET_SECONDS = 5
PROCESS_TIMEOUT_SECONDS = 10


@dataclass(frozen=True)
class PackagingResult:
    """Measured cost and actual durations, not an assumed five-second split."""

    input_bytes: int
    output_bytes: int
    segment_seconds: tuple[float, ...]
    five_second_target_met: bool
    wall_seconds: float
    cpu_seconds: float
    peak_child_rss_kib: int


def repackage_fragment(init: Path, media: Path, output: Path) -> PackagingResult:
    """Copy one bounded input into HLS, honoring its existing keyframes."""
    if output.exists():
        raise FileExistsError("Output must be a new directory")
    input_bytes = init.stat().st_size + media.stat().st_size
    if input_bytes <= 0 or input_bytes > MAX_INPUT_BYTES:
        raise ValueError("Input exceeds the 64 MiB experiment limit or is empty")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="recorded-packaging-") as directory:
        temporary = Path(directory)
        source = temporary / "source.mp4"
        with source.open("wb") as destination:
            for path in (init, media):
                with path.open("rb") as incoming:
                    shutil.copyfileobj(incoming, destination, length=64 * 1024)
        packaged = temporary / "packaged"
        packaged.mkdir()
        command = [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            str(source),
            "-map",
            "0:v:0",
            "-map",
            "0:a:0?",
            "-c:v",
            "copy",
            "-c:a",
            "copy",
            "-sn",
            "-dn",
            "-copyts",
            "-f",
            "hls",
            "-hls_time",
            str(TARGET_SECONDS),
            "-hls_list_size",
            "0",
            "-hls_playlist_type",
            "vod",
            "-hls_segment_type",
            "fmp4",
            # Keep nonzero decode origins in fragments rather than per-file
            # edit-list offsets, which would reset time when inputs are joined.
            # Microsecond movie timing avoids rounding AAC offsets to millis.
            "-hls_segment_options",
            "movie_timescale=1000000:movflags=+frag_discont",
            "-hls_flags",
            "independent_segments",
            "-hls_segment_filename",
            str(packaged / "part-%d.m4s"),
            str(packaged / "index.m3u8"),
        ]
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        started = perf_counter()
        subprocess.run(
            command,
            check=True,
            capture_output=True,
            timeout=PROCESS_TIMEOUT_SECONDS,
        )
        elapsed = perf_counter() - started
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        manifest = (packaged / "index.m3u8").read_text()
        durations = tuple(
            float(line.split(":", 1)[1].split(",", 1)[0])
            for line in manifest.splitlines()
            if line.startswith("#EXTINF:")
        )
        if not durations or any(not math.isfinite(x) or x <= 0 for x in durations):
            raise ValueError("Packager returned invalid segment durations")
        output_bytes = sum(path.stat().st_size for path in packaged.iterdir())
        if output_bytes > MAX_OUTPUT_BYTES:
            raise ValueError("Packaged output exceeds the 70 MiB experiment limit")
        result = PackagingResult(
            input_bytes=input_bytes,
            output_bytes=output_bytes,
            segment_seconds=durations,
            five_second_target_met=max(durations) <= TARGET_SECONDS + 0.1,
            wall_seconds=elapsed,
            cpu_seconds=(
                after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime
            ),
            peak_child_rss_kib=int(
                after.ru_maxrss / (1024 if sys.platform == "darwin" else 1)
            ),
        )
        shutil.copytree(packaged, output)
        (output / "metrics.json").write_text(
            json.dumps(asdict(result), indent=2) + "\n"
        )
        return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--init", required=True, type=Path)
    parser.add_argument("--media", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    arguments = parser.parse_args()
    try:
        result = repackage_fragment(arguments.init, arguments.media, arguments.output)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Packaging experiment failed: {error}\n")
    print(json.dumps(asdict(result), indent=2))


if __name__ == "__main__":
    main()
