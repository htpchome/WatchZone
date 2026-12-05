"""Real media checks for the isolated stream-copy prototype, not an HA feature."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from scripts.prototype_recorded_packaging import (
    MAX_INPUT_BYTES,
    repackage_fragment,
)

pytestmark = pytest.mark.skipif(
    not shutil.which("ffmpeg") or not shutil.which("ffprobe"),
    reason="The optional packaging experiment requires local FFmpeg and ffprobe",
)


@pytest.fixture(scope="module")
def media_fixtures(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Encode test material offline; the prototype itself always copies packets."""
    root = tmp_path_factory.mktemp("packaging-input")
    for name, gop in (("audio-bframes", 20), ("sparse-keyframes", 200)):
        output = root / name
        output.mkdir()
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=320x180:rate=20",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:sample_rate=48000",
                "-t",
                "20",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-g",
                str(gop),
                "-keyint_min",
                str(gop),
                "-sc_threshold",
                "0",
                "-bf",
                "2",
                "-c:a",
                "aac",
                "-f",
                "hls",
                "-hls_time",
                "10",
                "-hls_list_size",
                "0",
                "-hls_segment_type",
                "fmp4",
                "-hls_playlist_type",
                "vod",
                "-hls_segment_filename",
                str(output / "source-%d.m4s"),
                str(output / "index.m3u8"),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
    return root


def _packets(path: Path) -> list[dict[str, Any]]:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_packets",
            "-show_data_hash",
            "sha256",
            "-show_entries",
            "packet=stream_index,pts_time,dts_time,duration_time,data_hash,flags",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        timeout=10,
    )
    packets: list[dict[str, Any]] = json.loads(result.stdout)["packets"]
    return packets


@pytest.mark.parametrize("source_index", [0, 1])
def test_copy_preserves_video_audio_and_timestamps(
    media_fixtures: Path,
    tmp_path: Path,
    source_index: int,
) -> None:
    """No packet data changes, including audio, B frames, and nonzero origins."""
    fixture = media_fixtures / "audio-bframes"
    init = fixture / "init.mp4"
    media = fixture / f"source-{source_index}.m4s"
    source = tmp_path / "original.mp4"
    source.write_bytes(init.read_bytes() + media.read_bytes())
    output = tmp_path / "packaged"

    result = repackage_fragment(init, media, output)

    assert result.five_second_target_met
    assert len(result.segment_seconds) == 2
    assert sum(result.segment_seconds) == pytest.approx(10, abs=0.1)
    expected = _packets(source)
    # Probe raw fMP4 on both sides: the HLS demuxer rounds its timeline to ms.
    combined = tmp_path / "copied.mp4"
    combined.write_bytes(
        (output / "init.mp4").read_bytes()
        + b"".join(part.read_bytes() for part in sorted(output.glob("part-*.m4s")))
    )
    actual = _packets(combined)
    for stream in (0, 1):
        before = [packet for packet in expected if packet["stream_index"] == stream]
        after = [packet for packet in actual if packet["stream_index"] == stream]
        assert before
        assert [packet["data_hash"] for packet in before] == [
            packet["data_hash"] for packet in after
        ]
        for original, copied in zip(before, after, strict=True):
            for timestamp in ("pts_time", "dts_time"):
                assert float(copied[timestamp]) == pytest.approx(
                    float(original[timestamp]),
                    abs=0.0001,
                )
    for segment in sorted(output.glob("part-*.m4s")):
        standalone = tmp_path / f"{segment.stem}.mp4"
        standalone.write_bytes(
            (output / "init.mp4").read_bytes() + segment.read_bytes()
        )
        first_video = next(
            packet for packet in _packets(standalone) if packet["stream_index"] == 0
        )
        assert "K" in first_video["flags"]


def test_sparse_keyframes_do_not_get_reported_as_five_second_pieces(
    media_fixtures: Path,
    tmp_path: Path,
) -> None:
    """Honor actual random-access points rather than force an undecodable cut."""
    fixture = media_fixtures / "sparse-keyframes"
    result = repackage_fragment(
        fixture / "init.mp4",
        fixture / "source-0.m4s",
        tmp_path / "packaged",
    )
    assert not result.five_second_target_met
    assert result.segment_seconds == pytest.approx((10,), abs=0.1)


def test_adjacent_recordings_preserve_continuous_audio_and_video(
    media_fixtures: Path,
    tmp_path: Path,
) -> None:
    """A map per input preserves every packet across an original file boundary."""
    fixture = media_fixtures / "audio-bframes"
    lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-TARGETDURATION:5"]
    for index in range(2):
        output = tmp_path / str(index)
        result = repackage_fragment(
            fixture / "init.mp4", fixture / f"source-{index}.m4s", output
        )
        lines.append(f'#EXT-X-MAP:URI="{index}/init.mp4"')
        for part, duration in enumerate(result.segment_seconds):
            lines.extend([f"#EXTINF:{duration},", f"{index}/part-{part}.m4s"])
    lines.append("#EXT-X-ENDLIST")
    manifest = tmp_path / "index.m3u8"
    manifest.write_text("\n".join(lines) + "\n")
    expected = _packets(fixture / "index.m3u8")
    actual = _packets(manifest)
    for stream in (0, 1):
        before = [p for p in expected if p["stream_index"] == stream]
        after = [p for p in actual if p["stream_index"] == stream]
        assert [p["data_hash"] for p in before] == [p["data_hash"] for p in after]
        for original, copied in zip(before, after, strict=True):
            for timestamp in ("pts_time", "dts_time"):
                assert float(copied[timestamp]) == pytest.approx(
                    float(original[timestamp]), abs=0.001
                )


def test_input_ceiling_and_existing_output_are_preserved(tmp_path: Path) -> None:
    """Reject excessive input and never replace the caller's existing files."""
    init = tmp_path / "init.mp4"
    init.write_bytes(b"init")
    media = tmp_path / "oversized.m4s"
    with media.open("wb") as stream:
        stream.truncate(MAX_INPUT_BYTES)
    output = tmp_path / "output"
    with pytest.raises(ValueError, match="64 MiB"):
        repackage_fragment(init, media, output)
    assert not output.exists()
    output.mkdir()
    existing = output / "existing"
    existing.write_bytes(b"preserve")
    with pytest.raises(FileExistsError):
        repackage_fragment(init, media, output)
    assert existing.read_bytes() == b"preserve"


def test_corrupt_media_does_not_publish_partial_results(tmp_path: Path) -> None:
    """Failed preparation leaves no apparently playable output directory."""
    init = tmp_path / "init.mp4"
    init.write_bytes(b"invalid init")
    media = tmp_path / "media.m4s"
    media.write_bytes(b"invalid media")
    output = tmp_path / "output"
    with pytest.raises(subprocess.CalledProcessError):
        repackage_fragment(init, media, output)
    assert not output.exists()
