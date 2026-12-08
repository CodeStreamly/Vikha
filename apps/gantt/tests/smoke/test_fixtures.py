"""The test data itself is sound: every fixture passes the boundary the real data passes, so a broken fixture
fails here first and not in some unrelated test."""

from support import FIXTURES, payments_doc, raw_items, team


def test_every_fixture_file_is_used() -> None:
    assert sorted(p.name for p in FIXTURES.iterdir()) == ["config.toml", "jira_items.json", "payments.json"]


def test_jira_items_validate_and_are_project_cr() -> None:
    items = raw_items()
    assert items and all(i["key"].startswith("CR-") for i in items)


def test_team_and_payments_validate() -> None:
    assert team().members and payments_doc().get("payments")
