"""The docs site's pages build: each page docs.json names exists, is not a file Mintlify skips, and holds no HTML comment."""

from __future__ import annotations

import json
from pathlib import Path

import docs_site
import pytest
from parsing import Json

CLEAN = "# Page\n\nText.\n\n```html\n<!-- inside code is fine -->\n```\n"
SKIP = "is a file Mintlify never publishes, as a page or an import: symlink it under another name"


def make_root(tmp_path: Path, pages: list[Json], files: dict[str, str]) -> Path:
    config: Json = {"navigation": {"groups": [{"group": "Start", "pages": pages}]}}
    (tmp_path / "docs.json").write_text(json.dumps(config))
    for name, text in files.items():
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text(text)
    return tmp_path


def with_start_link(root: Path) -> Path:
    """`start.md` as a symlink to `README.md`, the way the repository publishes its readme."""
    (root / "start.md").symlink_to("README.md")
    return root


def test_clean_pages_and_a_symlinked_readme_pass(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    nested: Json = {"group": "Inner", "pages": ["Docs/Stack"]}
    files = {"README.md": CLEAN, "Docs/Stack.mdx": "import Note from '/Docs/note.md';\n", "Docs/note.md": CLEAN}
    root = with_start_link(make_root(tmp_path, ["start", nested], files))
    assert docs_site.main(root) == 0
    assert capsys.readouterr().out == "2 pages and 1 imported file build as MDX\n"


def test_an_html_comment_in_a_page_or_an_imported_file_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    files = {
        "README.md": "Badge <!-- x-marker -->\n",
        "Docs/Quality.mdx": "import Note from '/Docs/note.md';\n",
        "Docs/note.md": "<!-- start -->\n",
    }
    root = with_start_link(make_root(tmp_path, ["start", "Docs/Quality"], files))
    assert docs_site.main(root) == 1
    assert capsys.readouterr().err.splitlines() == [
        "start.md:1: an HTML comment, which MDX cannot parse: write [//]: # 'text'",
        "Docs/note.md:1: an HTML comment, which MDX cannot parse: write [//]: # 'text'",
    ]


def test_a_missing_page_and_a_file_mintlify_skips_fail(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    files = {"CONTRIBUTING.md": CLEAN, "deploy/README.md": CLEAN, "index.mdx": "import Readme from '/README.md';\n"}
    root = make_root(tmp_path, ["gone", "CONTRIBUTING", "deploy/README", "index"], files)
    assert docs_site.main(root) == 1
    assert capsys.readouterr().err.splitlines() == [
        "docs.json: page gone has no gone.mdx or gone.md",
        f"CONTRIBUTING.md {SKIP}",
        f"deploy/README.md {SKIP}",
        f"README.md {SKIP}",
    ]


def test_a_docs_json_that_does_not_parse_fails(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    (tmp_path / "docs.json").write_text("{")
    assert docs_site.main(tmp_path) == 1
    assert capsys.readouterr().err.startswith("docs.json: not JSON")


def test_the_repository_site_builds() -> None:
    assert docs_site.main() == 0
