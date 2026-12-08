"""Vikha's local server: Jira + the team + time off + priorities + the PM's
payments file, joined into the plan the design system's GanttApp draws.

Clean architecture, dependencies pointing inward only (checked by import-linter, see pyproject.toml):

main             the composition root: environment -> adapters -> service -> server
interface        the HTTP server for the page                       -> application
infrastructure   Jira, Confluence, files, the clock (implement the ports) -> application, domain
application      ports (what is needed from outside) and the refresh use case -> domain
domain           the plan and the payments as pure functions: no I/O, no clock
"""
