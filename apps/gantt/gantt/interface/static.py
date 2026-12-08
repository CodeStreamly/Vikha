"""The page's files: which one a URL names, and the content type it is sent with."""

from __future__ import annotations

from pathlib import Path

STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".svg": "image/svg+xml",
    ".json": "application/json",
}


def static_file(root: Path, url_path: str) -> Path | None:
    """The file under `root` that `url_path` names, or None (missing, a folder, or outside root)."""
    base = root.resolve()
    target = (base / (url_path.lstrip("/") or "index.html")).resolve()
    if base not in target.parents or not target.is_file():
        return None
    return target


def content_type(path: Path) -> str:
    """The Content-Type a page file is sent with."""
    return STATIC_TYPES.get(path.suffix, "application/octet-stream")
