"""Validate filesystem-backed folders exposed by Home Assistant Media."""

from pathlib import Path

from homeassistant.core import HomeAssistant

LOCAL_MEDIA_ROOT = "media-source://media_source/"


def local_media_path(hass: HomeAssistant, media_id: str) -> tuple[Path, Path] | None:
    """Resolve a local media identifier lexically against a configured media mount."""
    if not media_id.startswith(LOCAL_MEDIA_ROOT):
        return None
    mount, _, relative = media_id[len(LOCAL_MEDIA_ROOT) :].partition("/")
    root = hass.config.media_dirs.get(mount)
    parts = relative.rstrip("/").split("/") if relative else []
    if not root or any(
        not part
        or part.startswith(".")
        or "\\" in part
        or any(ord(c) < 32 for c in part)
        for part in parts
    ):
        return None
    return Path(root), Path(root).joinpath(*parts)


def confined_path(root: Path, path: Path) -> Path | None:
    """Check real filesystem containment before reading a selected media path."""
    try:
        resolved = path.resolve(strict=True)
        expected = root.resolve(strict=True) / path.relative_to(root)
        return resolved if resolved == expected else None
    except OSError, RuntimeError:
        return None
