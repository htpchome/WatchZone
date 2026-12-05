"""Bounded recorded-media packaging, real packets, and lifecycle failures."""

from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.camera_optics.features.recorded_media.packaging import (
    MAX_INPUT_BYTES,
    PackagedSegment,
    RecordedMediaPackager,
    parse_manifest,
)
from custom_components.camera_optics.providers.media import RecordedMediaResource

KEY = ("camera.front", 100.0, 120.0)
MANIFEST = (
    "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:10\n"
    '#EXT-X-MAP:URI="init.mp4"\n#EXTINF:10.0,\npart-0.m4s\n'
    "#EXT-X-DISCONTINUITY\n#EXTINF:10.0,\npart-1.m4s\n#EXT-X-ENDLIST\n"
)


def test_manifest_preserves_provider_timing_and_discontinuities() -> None:
    manifest = parse_manifest(KEY, MANIFEST)
    assert manifest.text.count("#EXTINF:10.0,") == 2
    assert "#EXT-X-TARGETDURATION:10" in manifest.text
    assert "#EXT-X-DISCONTINUITY\n" in manifest.text
    assert len(manifest.segments) == 2
    assert manifest.segments[1].asset == "part-1.m4s"
    assert manifest.text.count('#EXT-X-MAP:URI="pack-') == 2
    assert 'URI="init.mp4"' not in manifest.text
    changed = parse_manifest(KEY, MANIFEST.replace("part-1", "part-2"))
    assert changed.digest != manifest.digest


@pytest.mark.parametrize(
    "replacement",
    [
        "https://untrusted.test/media.m4s",
        "../media.m4s",
        "nested/media.m4s",
        "media.m4s?auth=secret",
        "media.m3u8",
    ],
)
def test_manifest_cannot_redirect_packager_to_arbitrary_resources(replacement) -> None:
    with pytest.raises(HomeAssistantError):
        parse_manifest(KEY, MANIFEST.replace("part-0.m4s", replacement))


@pytest.mark.parametrize(
    "text",
    [
        MANIFEST.replace("#EXT-X-ENDLIST", ""),
        MANIFEST.replace("10.0,", "nan,"),
        MANIFEST.replace("10.0,", "31,"),
        MANIFEST.replace(
            "#EXTINF:10.0,", '#EXT-X-KEY:METHOD=AES-128,URI="key"\n#EXTINF:10.0,'
        ),
        MANIFEST.replace("#EXTINF:10.0,", "#EXT-X-BYTERANGE:100@0\n#EXTINF:10.0,"),
        MANIFEST.replace('#EXT-X-MAP:URI="init.mp4"\n', ""),
    ],
)
def test_unsupported_timing_and_encryption_fail_explicitly(text) -> None:
    with pytest.raises(HomeAssistantError):
        parse_manifest(KEY, text)


def test_ts_input_gets_a_generated_init_without_inventing_durations() -> None:
    result = parse_manifest(
        KEY,
        "#EXTM3U\n#EXT-X-TARGETDURATION:9\n"
        "#EXTINF:8.4,\nseg-1-v1-a1.ts\n#EXT-X-ENDLIST\n",
    )
    assert result.segments[0].init is None
    assert "#EXTINF:8.4," in result.text
    assert "init.mp4" in result.text


def _hass():
    return SimpleNamespace(
        async_add_executor_job=asyncio.to_thread,
        async_create_task=lambda coroutine, _name: asyncio.create_task(coroutine),
        config=SimpleNamespace(
            path=lambda *parts: str(
                Path(tempfile.gettempdir())
                / "camera-optics-packaging-tests"
                / Path(*parts)
            )
        ),
    )


def _packager() -> RecordedMediaPackager:
    return RecordedMediaPackager(_hass(), AsyncMock())


@pytest.fixture(scope="module")
def media(tmp_path_factory) -> Path:
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        pytest.skip("Optional real-packet checks require FFmpeg and ffprobe")
    root = tmp_path_factory.mktemp("recorded-packaging")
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
            "20",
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
            str(root / "part-%d.m4s"),
            str(root / "index.m3u8"),
        ],
        check=True,
        capture_output=True,
        timeout=30,
    )
    return root


def _packets(path):
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_packets",
            "-show_data_hash",
            "sha256",
            "-show_entries",
            "packet=stream_index,pts_time,dts_time,data_hash",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        timeout=10,
    )
    return json.loads(result.stdout)["packets"]


async def test_real_copy_is_deduplicated_serialized_and_preserves_packets(
    media, tmp_path, monkeypatch
) -> None:
    packager = _packager()
    manifest = parse_manifest(KEY, MANIFEST)
    packager._manifests[(KEY, manifest.digest)] = manifest
    counts = {"downloads": 0, "running": 0, "peak": 0, "jobs": 0}

    async def resolve(_entity, _start, _end, asset):
        return RecordedMediaResource(asset, {}, "video/mp4", asset, True)

    async def download(resource, stream, used):
        counts["downloads"] += 1
        data = await asyncio.to_thread((media / resource.url).read_bytes)
        await asyncio.to_thread(stream.write, data)
        return used + len(data)

    original_run = packager._run_ffmpeg

    async def run(source, root):
        counts["running"] += 1
        counts["jobs"] += 1
        counts["peak"] = max(counts["running"], counts["peak"])
        try:
            await asyncio.sleep(0.01)
            await original_run(source, root)
        finally:
            counts["running"] -= 1

    monkeypatch.setattr(packager, "_resolve", resolve)
    monkeypatch.setattr(packager, "_download", download)
    monkeypatch.setattr(packager, "_run_ffmpeg", run)
    prefix = f"pack-{manifest.digest}"
    acquired = await asyncio.wait_for(
        asyncio.gather(
            packager.async_acquire(KEY, f"{prefix}-0-init.mp4"),
            packager.async_acquire(KEY, f"{prefix}-0-media.m4s"),
            packager.async_acquire(KEY, f"{prefix}-1-media.m4s"),
        ),
        10,
    )
    try:
        assert counts == {"downloads": 4, "running": 0, "peak": 1, "jobs": 2}
        assert acquired[0][0] is acquired[1][0]
        for index, (result, paths) in enumerate(acquired[1:]):
            assert len(paths) == 2
            original = tmp_path / f"original-{index}.mp4"
            original.write_bytes(
                (media / "init.mp4").read_bytes()
                + (media / f"part-{index}.m4s").read_bytes()
            )
            copied = tmp_path / f"copy-{index}.mp4"
            copied.write_bytes(
                result.init.read_bytes() + b"".join(p.read_bytes() for p in paths)
            )
            before, after = _packets(original), _packets(copied)
            for stream in (0, 1):
                expected = [p for p in before if p["stream_index"] == stream]
                actual = [p for p in after if p["stream_index"] == stream]
                assert [p["data_hash"] for p in expected] == [
                    p["data_hash"] for p in actual
                ]
                for left, right in zip(expected, actual, strict=True):
                    for timestamp in ("pts_time", "dts_time"):
                        assert float(right[timestamp]) == pytest.approx(
                            float(left[timestamp]), abs=0.0001
                        )
    finally:
        directories = [result.directory.name for result, _ in acquired]
        for result, _ in acquired:
            packager.release(result)
        await packager.async_close()
    assert not any(
        await asyncio.gather(*(asyncio.to_thread(Path(d).exists) for d in directories))
    )


async def test_expiry_reclaims_disk_but_protects_active_reader(tmp_path) -> None:
    packager = _packager()
    directory = tempfile.TemporaryDirectory(dir=tmp_path)
    init = Path(directory.name) / "init.mp4"
    init.write_bytes(b"init")
    result = PackagedSegment(directory, init, (), 4, accessed=0, readers=1)
    packager._cache[(KEY, "a" * 16, 0)] = result
    await packager._trim()
    assert init.exists()
    packager.release(result)
    result.accessed = 0
    await packager._trim()
    assert not await asyncio.to_thread(Path(directory.name).exists)
    await packager.async_close()


async def test_cancelling_last_waiter_stops_packaging_and_cleans_state(
    monkeypatch,
) -> None:
    packager = _packager()
    manifest = parse_manifest(KEY, MANIFEST)
    packager._manifests[(KEY, manifest.digest)] = manifest
    started = asyncio.Event()
    stopped = asyncio.Event()

    async def prepare(_identity, _segment):
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            stopped.set()

    monkeypatch.setattr(packager, "_prepare", prepare)
    task = asyncio.create_task(
        packager.async_acquire(KEY, f"pack-{manifest.digest}-0-media.m4s")
    )
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    await asyncio.wait_for(stopped.wait(), 1)
    await packager.async_close()


async def test_subprocess_is_killed_on_cancellation(monkeypatch, tmp_path) -> None:
    packager = _packager()
    started = asyncio.Event()
    finished = asyncio.Event()

    class Process:
        returncode = None
        killed = False

        async def wait(self):
            started.set()
            await finished.wait()
            return self.returncode

        def kill(self):
            self.killed = True
            self.returncode = -9
            finished.set()

    process = Process()
    monkeypatch.setattr(
        asyncio, "create_subprocess_exec", AsyncMock(return_value=process)
    )
    task = asyncio.create_task(packager._run_ffmpeg(tmp_path / "source", tmp_path))
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert process.killed
    await packager.async_close()


async def test_oversized_upstream_is_rejected_before_writing(monkeypatch) -> None:
    packager = _packager()

    async def chunks(_size):
        yield b"too large"

    response = SimpleNamespace(
        raise_for_status=lambda: None, content=SimpleNamespace(iter_chunked=chunks)
    )

    class ResponseContext:
        async def __aenter__(self):
            return response

        async def __aexit__(self, *_args):
            return None

    monkeypatch.setattr(
        "custom_components.camera_optics.features.recorded_media.packaging.async_get_clientsession",
        lambda _hass: SimpleNamespace(get=lambda *_args, **_kwargs: ResponseContext()),
    )
    stream = SimpleNamespace(write=AsyncMock())
    with pytest.raises(HomeAssistantError, match="32 MiB"):
        await packager._download(
            RecordedMediaResource(
                "https://provider/media", {}, "video/mp4", "media", True
            ),
            stream,
            MAX_INPUT_BYTES,
        )
    stream.write.assert_not_called()
    await packager.async_close()


async def test_cancelled_job_can_be_reopened_during_cleanup(
    monkeypatch, tmp_path
) -> None:
    packager = _packager()
    manifest = parse_manifest(KEY, MANIFEST)
    packager._manifests[(KEY, manifest.digest)] = manifest
    started, cleaning, finish = asyncio.Event(), asyncio.Event(), asyncio.Event()
    directory = tempfile.TemporaryDirectory(dir=tmp_path)
    init = Path(directory.name) / "init.mp4"
    init.write_bytes(b"init")
    result = PackagedSegment(directory, init, (), 4)
    runs = 0

    async def prepare(_identity, _segment):
        nonlocal runs
        runs += 1
        if runs > 1:
            return result
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            cleaning.set()
            await finish.wait()

    monkeypatch.setattr(packager, "_prepare", prepare)
    asset = f"pack-{manifest.digest}-0-init.mp4"
    first = asyncio.create_task(packager.async_acquire(KEY, asset))
    await started.wait()
    first.cancel()
    with pytest.raises(asyncio.CancelledError):
        await first
    await cleaning.wait()
    reopened = asyncio.create_task(packager.async_acquire(KEY, asset))
    await asyncio.sleep(0)
    finish.set()
    acquired, _ = await asyncio.wait_for(reopened, 1)
    assert runs == 2
    assert acquired is result
    packager.release(result)
    await packager.async_close()
    directory.cleanup()


async def test_manifest_requests_deduplicate_without_preparing_media(
    monkeypatch,
) -> None:
    packager = _packager()
    downloaded = 0

    async def chunks(_size):
        nonlocal downloaded
        downloaded += 1
        await asyncio.sleep(0.01)
        yield MANIFEST.encode()

    class ResponseContext:
        async def __aenter__(self):
            return SimpleNamespace(
                raise_for_status=lambda: None,
                content=SimpleNamespace(iter_chunked=chunks),
            )

        async def __aexit__(self, *_args):
            return None

    resolve = AsyncMock(
        return_value=RecordedMediaResource(
            "https://provider/index.m3u8",
            {"Authorization": "Bearer private"},
            "application/vnd.apple.mpegurl",
            "index.m3u8",
            True,
        )
    )
    monkeypatch.setattr(packager, "_resolve", resolve)
    monkeypatch.setattr(shutil, "which", lambda _name: "/usr/bin/ffmpeg")
    monkeypatch.setattr(
        "custom_components.camera_optics.features.recorded_media.packaging.async_get_clientsession",
        lambda _hass: SimpleNamespace(get=lambda *_args, **_kwargs: ResponseContext()),
    )
    monkeypatch.setattr(packager, "_prepare", AsyncMock())
    results = await asyncio.gather(
        packager.async_manifest(KEY), packager.async_manifest(KEY)
    )
    assert results[0] == results[1]
    assert "private" not in results[0]
    assert downloaded == 1
    resolve.assert_awaited_once_with(*KEY, "index.m3u8")
    packager._prepare.assert_not_awaited()
    assert await packager.async_manifest(KEY) == results[0]
    assert downloaded == 1
    await packager.async_close()


async def test_absent_ffmpeg_does_not_contact_provider(monkeypatch) -> None:
    packager = _packager()
    monkeypatch.setattr(shutil, "which", lambda _name: None)
    with pytest.raises(HomeAssistantError, match="installed FFmpeg"):
        await packager.async_manifest(KEY)
    packager._resolve.assert_not_awaited()
    await packager.async_close()


async def test_ts_recording_copies_into_progressive_fmp4(media, tmp_path) -> None:
    source = tmp_path / "recording.ts"
    await asyncio.to_thread(
        subprocess.run,
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(media / "index.m3u8"),
            "-t",
            "10",
            "-c",
            "copy",
            "-f",
            "mpegts",
            str(source),
        ],
        check=True,
        capture_output=True,
        timeout=10,
    )
    directory = tempfile.TemporaryDirectory(dir=tmp_path)
    packager = _packager()
    try:
        await packager._run_ffmpeg(source, Path(directory.name))
        result = packager._read_result(directory, 10)
        # Stream-copy trimming can retain trailing B frames beyond the nominal
        # endpoint, producing a short final fragment as well as two full ones.
        assert len(result.parts) >= 2
        copied = tmp_path / "copied.mp4"
        copied.write_bytes(
            result.init.read_bytes() + b"".join(p.read_bytes() for p in result.parts)
        )
        before, after = _packets(source), _packets(copied)
        for stream in (0, 1):
            expected = [p for p in before if p["stream_index"] == stream]
            actual = [p for p in after if p["stream_index"] == stream]
            assert len(expected) == len(actual)
            for left, right in zip(expected, actual, strict=True):
                assert float(left["pts_time"]) == pytest.approx(
                    float(right["pts_time"]), abs=0.0001
                )
    finally:
        directory.cleanup()
        await packager.async_close()


async def test_unload_stops_readers_before_removing_their_files(tmp_path) -> None:
    packager = _packager()
    manifest = parse_manifest(KEY, MANIFEST)
    packager._manifests[(KEY, manifest.digest)] = manifest
    directory = tempfile.TemporaryDirectory(dir=tmp_path)
    init = Path(directory.name) / "init.mp4"
    init.write_bytes(b"init")
    result = PackagedSegment(directory, init, (), 4)
    packager._cache[(KEY, manifest.digest, 0)] = result
    started = asyncio.Event()
    released_while_file_existed = False

    async def reader():
        nonlocal released_while_file_existed
        acquired, _ = await packager.async_acquire(
            KEY, f"pack-{manifest.digest}-0-init.mp4"
        )
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            released_while_file_existed = await asyncio.to_thread(init.exists)
            packager.release(acquired)

    task = asyncio.create_task(reader())
    await started.wait()
    await packager.async_close()
    assert task.cancelled()
    assert released_while_file_existed
    assert not await asyncio.to_thread(init.exists)
