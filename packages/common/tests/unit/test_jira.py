"""What every app reads from a Jira issue the same way (vikhacommon.jira)."""

from vikhacommon.jira import (
    AdfNode,
    Basics,
    RawFields,
    RawWorklog,
    RawWorklogPage,
    all_pages,
    all_worklogs,
    basics,
    day,
    mentions,
)


def test_basics_of_a_full_issue() -> None:
    fields: RawFields = {
        "summary": "Launch",
        "issuetype": {"name": "Story"},
        "status": {"name": "In Progress", "statusCategory": {"key": "indeterminate"}},
        "assignee": {"accountId": "acc-1"},
        "parent": {"key": "CR-68"},
        "duedate": "2026-12-04",
        "updated": "2026-12-01T10:00:00.000+0200",
    }
    assert basics(fields) == Basics(
        summary="Launch",
        type_name="Story",
        status_name="In Progress",
        category="indeterminate",
        assignee="acc-1",
        parent="CR-68",
        due="2026-12-04",
        updated="2026-12-01",
    )


def test_basics_of_an_issue_with_nothing_set() -> None:
    assert basics({"assignee": None, "parent": None, "duedate": None}) == Basics(
        summary="", type_name="", status_name="", category="", assignee=None, parent=None, due=None, updated=None
    )


def test_day_cuts_a_timestamp_and_refuses_a_short_value() -> None:
    assert day("2026-12-01T10:00:00.000+0200") == "2026-12-01"
    assert day("2026-12") is None
    assert day(None) is None


def test_all_pages_reads_on_to_the_total() -> None:
    data = list(range(5))
    asked: list[int] = []

    def page(start: int) -> tuple[list[int], int]:
        asked.append(start)
        return data[start : start + 2], len(data)

    assert all_pages(page) == data
    assert asked == [0, 2, 4]


def test_all_pages_stops_at_an_empty_page_whatever_the_total_says() -> None:
    assert all_pages(lambda start: ([], 10)) == []


def test_all_worklogs_asks_the_issue_page_by_page() -> None:
    log: RawWorklog = {"started": "2026-12-01T10:00:00.000+0200", "timeSpentSeconds": 3600}
    asked: list[tuple[str, dict[str, str | int]]] = []

    def read(path: str, params: dict[str, str | int]) -> RawWorklogPage:
        asked.append((path, params))
        return {"worklogs": [log], "total": 2}

    assert all_worklogs("CR-1", read, 1) == [log, log]
    assert asked == [
        ("/rest/api/3/issue/CR-1/worklog", {"startAt": 0, "maxResults": 1}),
        ("/rest/api/3/issue/CR-1/worklog", {"startAt": 1, "maxResults": 1}),
    ]


def test_mentions_in_order_each_once_anywhere_in_the_body() -> None:
    body: AdfNode = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [
                    {"type": "text", "text": "OK to merge? "},
                    {"type": "mention", "attrs": {"id": "acc-D"}},
                    {"type": "mention", "attrs": {}},
                ],
            },
            {
                "type": "bulletList",
                "content": [
                    {
                        "type": "listItem",
                        "content": [
                            {
                                "type": "paragraph",
                                "content": [
                                    {"type": "mention", "attrs": {"id": "acc-T"}},
                                    {"type": "mention", "attrs": {"id": "acc-D"}},
                                ],
                            },
                        ],
                    }
                ],
            },
        ],
    }
    assert mentions(body) == ["acc-D", "acc-T"]


def test_no_mentions_in_plain_text_or_nothing() -> None:
    assert mentions("@Leo please") == []
    assert mentions(None) == []
    assert mentions({"type": "doc"}) == []
