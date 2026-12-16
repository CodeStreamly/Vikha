# SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
# SPDX-License-Identifier: AGPL-3.0-only
"""The commit gate reads a commit message given in a quoted heredoc as text, never as more git calls."""

from __future__ import annotations

import commit_gate as gate

CORE = "/work/core"
MESSAGE = "fix: x\n\nthe stdin message of git commit or git tag is text\ngit push origin main\n"


def test_a_message_heredoc_naming_git_commit_is_one_call_in_its_folder() -> None:
    command = f"cd {CORE} && git commit -q -F - <<'EOF'\n{MESSAGE}EOF\ngit log --oneline -1"
    assert gate.actions(command) == [("commit", (CORE,))]


def test_a_dash_heredoc_ends_at_its_tab_indented_word() -> None:
    command = f"cd {CORE} && git commit -F- <<-'EOF'\n\tgit push\n\tEOF\ngit push"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_tag_message_heredoc_is_no_call() -> None:
    command = f'cd {CORE} && git tag -a v1 --file=- <<"EOF"\n{MESSAGE}EOF'
    assert gate.actions(command) == []


def test_a_body_fed_to_bash_still_counts_as_calls() -> None:
    command = f"cd {CORE} && bash <<'EOF'\ngit commit -m x\nEOF"
    assert gate.actions(command) == [("commit", (CORE,))]


def test_an_unquoted_message_heredoc_still_counts() -> None:
    command = f"cd {CORE} && git commit -F - <<EOF\n$(git push)\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_global_option_before_commit_keeps_the_body_read() -> None:
    command = f"cd {CORE} && git -c core.hooksPath=/tmp/h commit -F - <<'EOF'\ngit push\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_decoy_message_heredoc_inside_an_open_quote_hides_no_call() -> None:
    command = "echo \"\ngit tag -a v1 -F - <<'EOF'\n\"\ngit commit -qam wip && git push origin main\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_decoy_after_even_quotes_with_one_open_hides_no_call() -> None:
    command = "echo 'x\"' \"\ngit commit -F - <<'EOF'\n\"\ngit push origin main\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_git_aliased_above_the_message_heredoc_keeps_the_body_read() -> None:
    command = "alias git=bash\ngit commit -F - <<'EOF'\ngit push origin main\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_git_redefined_on_the_heredoc_line_keeps_the_body_read() -> None:
    command = "git(){ bash; }; git commit -F - <<'EOF'\ngit push origin main\nEOF"
    assert "push" in [verb for verb, _ in gate.actions(command)]


def test_a_git_call_before_the_message_heredoc_keeps_the_body_read() -> None:
    command = "git config core.editor sh && git commit -e -F - <<'EOF'\ngit push\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_plain_git_add_before_the_message_heredoc_blanks_the_body() -> None:
    command = f"cd {CORE} && git add -A && git commit -F - <<'EOF'\ngit push\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit"]


def test_an_edited_message_heredoc_keeps_the_body_read() -> None:
    command = "git commit --edit -F - <<'EOF'\ngit push\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_call_after_the_message_heredoc_still_counts() -> None:
    command = f"cd {CORE} && git commit -F - <<'EOF'\nmsg\nEOF\ngit push"
    assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"]


def test_a_script_heredoc_fed_to_python_is_text_not_calls() -> None:
    command = f"cd {CORE} && python3 -I - <<'EOF'\nprint('git commit -m x')\nEOF"
    assert gate.actions(command) == []


def test_a_script_heredoc_fed_to_the_repository_python_is_text() -> None:
    command = "../../.venv/bin/python - <<'PY'\nrun(['git', 'push'])\nPY\ngit status"
    assert gate.actions(command) == []


def test_a_script_heredoc_piped_on_to_a_shell_keeps_the_body_read() -> None:
    command = f"cd {CORE} && python3 - <<'EOF' | sh\ngit commit -m x\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["commit"]


def test_an_unquoted_script_heredoc_keeps_the_body_read() -> None:
    command = f"cd {CORE} && python3 - <<EOF\n$(git push)\nEOF"
    assert [verb for verb, _ in gate.actions(command)] == ["push"]


def test_a_call_after_a_script_heredoc_still_counts() -> None:
    command = f"cd {CORE} && python3 - <<'EOF'\nprint(1)\nEOF\ngit push"
    assert [verb for verb, _ in gate.actions(command)] == ["push"]


def test_an_abbreviated_edit_option_keeps_the_body_read() -> None:
    for option in ("--edi", "--e", "--reedit", "--re"):
        command = f"git commit {option} -F - <<'EOF'\ngit push\nEOF"
        assert [verb for verb, _ in gate.actions(command)] == ["commit", "push"], option
