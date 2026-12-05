"""Demand-driven stream-copy packaging for progressive recorded HLS.

Playlist durations and discontinuities remain provider truth. Each requested
segment contains keyframe-aligned, roughly five-second fMP4 fragments; it is not
advertised as independently addressable five-second HLS segments. This avoids
reading an entire hour merely to discover every internal keyframe before play.
"""

from __future__ import annotations

import asyncio
import hashlib
import math
import re
import shutil
import tempfile
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from time import monotonic
from typing import IO

from aiohttp import ClientError, ClientTimeout
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from ...const import DOMAIN
from ...providers.media import RecordedMediaResource

ResolveResource = Callable[[str, float, float, str], Awaitable[RecordedMediaResource]]
RangeKey = tuple[str, float, float]
_ASSET = re.compile(r"^[A-Za-z0-9_.-]+\.(?:m4s|mp4|ts)$")
_PACKED_ASSET = re.compile(r"^pack-([a-f0-9]{16})-(\d{1,4})-(init\.mp4|media\.m4s)$")
_MAP = re.compile(r'^#EXT-X-MAP:URI="([A-Za-z0-9_.-]+\.mp4)"$')
MAX_INPUT_BYTES = 32 * 1024 * 1024
MAX_CACHE_BYTES = 64 * 1024 * 1024
MAX_CACHED_SEGMENTS = 4
MAX_MANIFESTS = 8
MAX_PENDING = 8
IDLE_SECONDS = 300
_FETCH_TIMEOUT = ClientTimeout(total=20)


@dataclass(frozen=True)
class Segment:
    """One original segment; its timing is never guessed from camera FPS."""

    asset: str
    init: str | None
    duration: float


@dataclass
class Manifest:
    """Bounded, idle-expiring playlist identity and its exact source mapping."""

    key: RangeKey
    digest: str
    text: str
    segments: tuple[Segment, ...]
    accessed: float = field(default_factory=monotonic)


@dataclass
class PackagedSegment:
    """Disk-backed result, pinned while a client reads it."""

    directory: tempfile.TemporaryDirectory[str]
    init: Path
    parts: tuple[Path, ...]
    size: int
    accessed: float = field(default_factory=monotonic)
    readers: int = 0


def parse_manifest(key: RangeKey, text: str) -> Manifest:
    """Keep exact HLS timing, replacing only provider-controlled resource URIs."""
    if len(text.encode()) > 512 * 1024:
        raise HomeAssistantError("Recording manifest is too large")
    digest = hashlib.sha256(text.encode()).hexdigest()[:16]
    lines = ["#EXTM3U", "#EXT-X-VERSION:7"]
    segments: list[Segment] = []
    init = None
    duration = None
    ended = False
    for line in text.splitlines():
        line = line.strip()
        if not line or line == "#EXTM3U" or line.startswith("#EXT-X-VERSION:"):
            continue
        if line.startswith("#EXT-X-MAP:"):
            match = _MAP.fullmatch(line)
            if match is None:
                raise HomeAssistantError("Recording initialization is unsupported")
            init = match[1]
        elif line.startswith("#EXTINF:"):
            try:
                duration = float(line.split(":", 1)[1].split(",", 1)[0])
            except ValueError as err:
                raise HomeAssistantError("Recording duration is invalid") from err
            if not math.isfinite(duration) or not 0 < duration <= 30:
                raise HomeAssistantError("Recording segment duration is unsupported")
            lines.append(line)
        elif not line.startswith("#"):
            if duration is None or not _ASSET.fullmatch(line) or len(segments) >= 1000:
                raise HomeAssistantError("Recording segment is unsupported")
            if line.endswith((".m4s", ".mp4")) and init is None:
                raise HomeAssistantError("Recording initialization is missing")
            index = len(segments)
            segments.append(Segment(line, init, duration))
            lines.extend(
                (
                    f'#EXT-X-MAP:URI="pack-{digest}-{index}-init.mp4"',
                    f"pack-{digest}-{index}-media.m4s",
                )
            )
            duration = None
        elif line.startswith(
            (
                "#EXT-X-TARGETDURATION:",
                "#EXT-X-MEDIA-SEQUENCE:",
                "#EXT-X-DISCONTINUITY-SEQUENCE:",
                "#EXT-X-PLAYLIST-TYPE:",
                "#EXT-X-DISCONTINUITY",
                "#EXT-X-PROGRAM-DATE-TIME:",
            )
        ):
            lines.append(line)
        elif line == "#EXT-X-ENDLIST":
            ended = True
            lines.append(line)
        elif line.startswith(("#EXT-X-INDEPENDENT-SEGMENTS", "#EXT-X-ALLOW-CACHE:")):
            continue
        elif line.startswith("#") and not line.startswith("#EXT"):
            continue
        else:
            # Byte ranges, encryption, alternate renditions, and unknown timeline
            # extensions need a deliberate compositor rather than a guessed map.
            raise HomeAssistantError("Recording playlist format is unsupported")
    if not segments or duration is not None or not ended:
        raise HomeAssistantError("Only finite recording playlists can be repackaged")
    return Manifest(key, digest, "\n".join(lines) + "\n", tuple(segments))


class RecordedMediaPackager:
    """One serialized process, a bounded disk cache, and no eager media work."""

    def __init__(self, hass: HomeAssistant, resolve: ResolveResource) -> None:
        self._hass = hass
        self._resolve = resolve
        self._manifests: OrderedDict[tuple[RangeKey, str], Manifest] = OrderedDict()
        self._cache: OrderedDict[tuple[RangeKey, str, int], PackagedSegment] = (
            OrderedDict()
        )
        self._pending: dict[
            tuple[RangeKey, str, int], asyncio.Task[PackagedSegment]
        ] = {}
        self._waiters: dict[tuple[RangeKey, str, int], int] = {}
        self._manifest_jobs: dict[RangeKey, asyncio.Task[str]] = {}
        self._worker = asyncio.Lock()
        self._timer: asyncio.TimerHandle | None = None
        self._cleanup_task: asyncio.Task[None] | None = None
        self._cache_root: Path | None = None
        self._readers: set[asyncio.Task[object]] = set()
        self._closed = False

    async def async_manifest(self, key: RangeKey) -> str:
        """Fetch a small manifest only; do not prepare any hour's media here."""
        if self._closed:
            raise HomeAssistantError("Recording packaging is closed")
        for manifest in reversed(self._manifests.values()):
            if manifest.key == key and monotonic() - manifest.accessed < IDLE_SECONDS:
                manifest.accessed = monotonic()
                self._manifests.move_to_end((key, manifest.digest))
                return manifest.text
        task = self._manifest_jobs.get(key)
        if task is None:
            if len(self._manifest_jobs) >= MAX_PENDING:
                raise HomeAssistantError("Recording packaging is busy")
            task = self._hass.async_create_task(
                self._load_manifest(key), "recorded packaging manifest"
            )
            self._manifest_jobs[key] = task
            task.add_done_callback(lambda done: self._manifest_done(key, done))
        return await asyncio.shield(task)

    def _manifest_done(self, key: RangeKey, task: asyncio.Task[str]) -> None:
        if self._manifest_jobs.get(key) is task:
            self._manifest_jobs.pop(key)
        if not task.cancelled():
            task.exception()  # A disconnected caller may no longer await it.

    async def _load_manifest(self, key: RangeKey) -> str:
        try:
            return await self._fetch_manifest(key)
        finally:
            self._manifest_jobs.pop(key, None)

    async def _fetch_manifest(self, key: RangeKey) -> str:
        binary = await self._hass.async_add_executor_job(shutil.which, "ffmpeg")
        if binary is None:
            raise HomeAssistantError("Recording packaging requires an installed FFmpeg")
        resource = await self._resolve(*key, "index.m3u8")
        chunks = bytearray()
        try:
            async with async_get_clientsession(self._hass).get(
                resource.url,
                headers=resource.headers,
                ssl=resource.verify_ssl,
                timeout=_FETCH_TIMEOUT,
            ) as response:
                response.raise_for_status()
                async for chunk in response.content.iter_chunked(64 * 1024):
                    if len(chunks) + len(chunk) > 512 * 1024:
                        raise HomeAssistantError("Recording manifest is too large")
                    chunks.extend(chunk)
            manifest = parse_manifest(key, chunks.decode("utf-8"))
        except (ClientError, TimeoutError, UnicodeError) as err:
            raise HomeAssistantError("Unable to read recording manifest") from err
        identity = (key, manifest.digest)
        self._manifests[identity] = manifest
        self._manifests.move_to_end(identity)
        while len(self._manifests) > MAX_MANIFESTS:
            self._manifests.popitem(last=False)
        self._schedule_cleanup()
        return manifest.text

    async def async_acquire(
        self, key: RangeKey, asset: str
    ) -> tuple[PackagedSegment, tuple[Path, ...]]:
        """Pin a deduplicated chunk until the HTTP boundary releases its reader."""
        if self._closed or (match := _PACKED_ASSET.fullmatch(asset)) is None:
            raise HomeAssistantError("Recording packaging resource is unavailable")
        digest, index_text, kind = match.groups()
        index = int(index_text)
        manifest = self._manifests.get((key, digest))
        if manifest is None or not 0 <= index < len(manifest.segments):
            raise HomeAssistantError("Recording packaging session expired")
        manifest.accessed = monotonic()
        self._manifests.move_to_end((key, digest))
        identity = (key, digest, index)
        result = self._cache.get(identity)
        if result is None:
            pending = self._pending.get(identity)
            # A seek/open can arrive while a cancelled predecessor kills its
            # process. Wait for cleanup, then start fresh rather than handing
            # that predecessor's cancellation to the new HTTP request.
            while pending is not None and pending.cancelling():
                try:
                    await asyncio.shield(pending)
                except asyncio.CancelledError:
                    current = asyncio.current_task()
                    if current is not None and current.cancelling():
                        raise
                if self._pending.get(identity) is pending:
                    self._pending.pop(identity)
                if self._closed:
                    raise HomeAssistantError("Recording packaging is closed")
                pending = self._pending.get(identity)
            if pending is None:
                if len(self._pending) >= MAX_PENDING:
                    raise HomeAssistantError("Recording packaging is busy")
                pending = self._hass.async_create_task(
                    self._prepare(identity, manifest.segments[index]),
                    "recorded media packaging",
                )
                self._pending[identity] = pending
                pending.add_done_callback(
                    lambda done: self._packaging_done(identity, done)
                )
            self._waiters[identity] = self._waiters.get(identity, 0) + 1
            try:
                result = await asyncio.shield(pending)
            finally:
                self._waiters[identity] -= 1
                if self._waiters[identity] == 0:
                    del self._waiters[identity]
                    if not pending.done():
                        pending.cancel()
        # No await between selecting a cached result and pinning it.
        result.readers += 1
        result.accessed = monotonic()
        if (reader := asyncio.current_task()) is not None:
            self._readers.add(reader)
            reader.add_done_callback(self._readers.discard)
        if identity in self._cache:
            self._cache.move_to_end(identity)
        return result, (result.init,) if kind == "init.mp4" else result.parts

    def _packaging_done(
        self, identity: tuple[RangeKey, str, int], task: asyncio.Task[PackagedSegment]
    ) -> None:
        if self._pending.get(identity) is task:
            self._pending.pop(identity)
        if not task.cancelled():
            task.exception()

    def release(self, result: PackagedSegment) -> None:
        """A reader never retains the whole recording or its media in RAM."""
        result.readers -= 1
        result.accessed = monotonic()
        if (reader := asyncio.current_task()) is not None:
            self._readers.discard(reader)

    async def _download(
        self, resource: RecordedMediaResource, stream: IO[bytes], used: int
    ) -> int:
        async with async_get_clientsession(self._hass).get(
            resource.url,
            headers=resource.headers,
            ssl=resource.verify_ssl,
            timeout=_FETCH_TIMEOUT,
        ) as response:
            response.raise_for_status()
            async for chunk in response.content.iter_chunked(64 * 1024):
                used += len(chunk)
                if used > MAX_INPUT_BYTES:
                    raise HomeAssistantError("Recording chunk exceeds the 32 MiB limit")
                await self._hass.async_add_executor_job(stream.write, chunk)
        return used

    async def _prepare(
        self, identity: tuple[RangeKey, str, int], segment: Segment
    ) -> PackagedSegment:
        directory = None
        try:
            async with asyncio.timeout(45), self._worker:
                if self._closed:
                    raise HomeAssistantError("Recording packaging is closed")
                await self._trim(required=MAX_INPUT_BYTES + 1024 * 1024)
                if self._cache_root is None:
                    # Keep media off a potentially RAM-backed system /tmp.
                    self._cache_root = await self._hass.async_add_executor_job(
                        self._initialize_cache,
                        Path(
                            self._hass.config.path(".storage", DOMAIN, "recorded-media")
                        ),
                    )
                directory = await self._hass.async_add_executor_job(
                    lambda: tempfile.TemporaryDirectory(
                        prefix="chunk-", dir=self._cache_root
                    )
                )
                root = Path(directory.name)
                source = root / (
                    "source.ts" if segment.asset.endswith(".ts") else "source.mp4"
                )
                stream = await self._hass.async_add_executor_job(source.open, "wb")
                try:
                    used = 0
                    for asset in (segment.init, segment.asset):
                        if asset is not None:
                            resource = await self._resolve(*identity[0], asset)
                            used = await self._download(resource, stream, used)
                finally:
                    await self._hass.async_add_executor_job(stream.close)
                await self._run_ffmpeg(source, root)
                result = await self._hass.async_add_executor_job(
                    self._read_result, directory, segment.duration
                )
                await self._hass.async_add_executor_job(source.unlink)
                self._cache[identity] = result
                directory = None
                self._schedule_cleanup()
                return result
        except (OSError, ClientError, TimeoutError, ValueError) as err:
            raise HomeAssistantError("Unable to repackage recording chunk") from err
        finally:
            if directory is not None:
                await self._hass.async_add_executor_job(directory.cleanup)

    @staticmethod
    def _initialize_cache(root: Path) -> Path:
        """Discard only our disposable media cache left by an unclean exit."""
        if root.exists():
            shutil.rmtree(root)
        root.mkdir(parents=True)
        return root

    async def _run_ffmpeg(self, source: Path, root: Path) -> None:
        process = await asyncio.create_subprocess_exec(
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
            # ADTS framing in TS must become MP4 AudioSpecificConfig. This
            # changes packet framing only; audio is never decoded/re-encoded.
            *(["-bsf:a", "aac_adtstoasc"] if source.suffix == ".ts" else []),
            "-sn",
            "-dn",
            "-copyts",
            "-f",
            "hls",
            "-hls_time",
            "5",
            "-hls_list_size",
            "0",
            "-hls_playlist_type",
            "vod",
            "-hls_segment_type",
            "fmp4",
            "-hls_segment_options",
            "movie_timescale=1000000:movflags=+frag_discont",
            "-hls_segment_filename",
            str(root / "part-%d.m4s"),
            str(root / "index.m3u8"),
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            async with asyncio.timeout(10):
                status = await process.wait()
            if status:
                raise HomeAssistantError("FFmpeg could not copy recording packets")
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()

    @staticmethod
    def _read_result(
        directory: tempfile.TemporaryDirectory[str], expected_duration: float
    ) -> PackagedSegment:
        root = Path(directory.name)
        text = (root / "index.m3u8").read_text()
        durations = [
            float(line.split(":", 1)[1].split(",", 1)[0])
            for line in text.splitlines()
            if line.startswith("#EXTINF:")
        ]
        if not durations or any(not math.isfinite(d) or d <= 0 for d in durations):
            raise HomeAssistantError("Packaged recording duration is invalid")
        if abs(sum(durations) - expected_duration) > 0.25:
            raise HomeAssistantError("Packaged recording timeline does not match")
        init = root / "init.mp4"
        parts = tuple(root / f"part-{i}.m4s" for i in range(len(durations)))
        size = init.stat().st_size + sum(part.stat().st_size for part in parts)
        if init.stat().st_size > 1024 * 1024 or size > MAX_INPUT_BYTES + 1024 * 1024:
            raise HomeAssistantError("Packaged recording exceeds its size limit")
        return PackagedSegment(directory, init, parts, size)

    async def _trim(self, required: int = 0) -> None:
        now = monotonic()
        total = sum(item.size for item in self._cache.values())
        removed = []
        for identity, item in tuple(self._cache.items()):
            over = total + required > MAX_CACHE_BYTES or (
                required > 0 and len(self._cache) >= MAX_CACHED_SEGMENTS
            )
            if (
                item.readers == 0
                and self._waiters.get(identity, 0) == 0
                and (over or now - item.accessed >= IDLE_SECONDS)
            ):
                del self._cache[identity]
                total -= item.size
                removed.append(item)
        for item in removed:
            await self._hass.async_add_executor_job(item.directory.cleanup)
        if total + required > MAX_CACHE_BYTES or (
            required > 0 and len(self._cache) >= MAX_CACHED_SEGMENTS
        ):
            raise HomeAssistantError("Recording packaging cache is busy")
        for manifest_identity, manifest in tuple(self._manifests.items()):
            if now - manifest.accessed >= IDLE_SECONDS:
                del self._manifests[manifest_identity]

    def _schedule_cleanup(self) -> None:
        if self._closed or self._timer is not None:
            return
        self._timer = asyncio.get_running_loop().call_later(IDLE_SECONDS, self._expire)

    def _expire(self) -> None:
        self._timer = None
        if not self._closed:
            self._cleanup_task = self._hass.async_create_task(
                self._async_expire(), "recorded media cache cleanup"
            )

    async def _async_expire(self) -> None:
        await self._trim()
        if self._cache or self._manifests:
            self._schedule_cleanup()

    async def async_close(self) -> None:
        """Stop subprocesses and reclaim every temporary directory on unload."""
        self._closed = True
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None
        tasks: list[asyncio.Task[object]] = [
            *self._pending.values(),
            *self._manifest_jobs.values(),
            *(
                reader
                for reader in self._readers
                if reader is not asyncio.current_task()
            ),
        ]
        if self._cleanup_task is not None:
            tasks.append(self._cleanup_task)
        for task in tasks:
            if not task.cancelling():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        for item in self._cache.values():
            await self._hass.async_add_executor_job(item.directory.cleanup)
        self._cache.clear()
        self._manifests.clear()
        self._readers.clear()
        if self._cache_root is not None:
            await self._hass.async_add_executor_job(
                shutil.rmtree, self._cache_root, True
            )
            self._cache_root = None
