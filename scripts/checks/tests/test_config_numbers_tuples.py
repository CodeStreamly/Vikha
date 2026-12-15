"""The weakening check pairs a number set in a tuple assignment with its own name (VK-63 point 18)."""

from __future__ import annotations

import config_numbers
import pytest

BEFORE = "def f():\n    out: list[str] = []\n    max_at, limit_quote = 0, 5\n"


def test_two_assignments_joined_into_one_line_remove_nothing() -> None:
    after = "def f():\n    out, max_at, limit_quote = list[str](), 0, 5\n"
    assert config_numbers.numbers(BEFORE, after) == []


def test_a_tuple_value_raised_is_still_named() -> None:
    after = "def f():\n    out, max_at, limit_quote = list[str](), 0, 9\n"
    assert config_numbers.numbers(BEFORE, after) == ["limit_quote raised (5 -> 9)"]


@pytest.mark.parametrize(
    ("before", "after", "expected"),
    [
        ("run(\n    cov, fail_under=80)\n", "run(\n    cov, fail_under=10)\n", "fail_under lowered (80 -> 10)"),
        (
            "f(\n    verbose, max_complexity=8,\n)\n",
            "f(\n    verbose, max_complexity=30,\n)\n",
            "max_complexity raised (8 -> 30)",
        ),
    ],
)
def test_a_call_argument_after_a_comma_is_no_tuple(before: str, after: str, expected: str) -> None:  # guard review
    assert config_numbers.numbers(before, after) == [expected]


@pytest.mark.parametrize(
    ("before", "after", "expected"),
    [
        ('a, b = {"fail_under": 80}, 1\n', 'a, b = {"fail_under": 10}, 1\n', "fail_under lowered (80 -> 10)"),
        ("a, b = {'max_complexity': 8}, 1\n", "a, b = {'max_complexity': 30}, 1\n", "max_complexity raised (8 -> 30)"),
        (
            'o, x = {"min_coverage": 90, "y": 2}, 0\n',
            'o, x = {"min_coverage": 50, "y": 2}, 0\n',
            "min_coverage lowered (90 -> 50)",
        ),
    ],
)
def test_a_number_inside_brackets_of_a_tuple_keeps_its_own_key(before: str, after: str, expected: str) -> None:
    assert config_numbers.numbers(before, after) == [expected]  # guard review, round 2


def test_the_variables_removed_are_still_refused() -> None:
    after = "def f():\n    out: list[str] = []\n"
    assert config_numbers.numbers(BEFORE, after) == ["removes max_at (1 -> 0)", "removes limit_quote (1 -> 0)"]
