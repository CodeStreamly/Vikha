# Security policy

## Reporting a vulnerability

Please report a vulnerability **privately**, never in a public issue, pull request or discussion:

- through GitHub's private vulnerability reporting: the repository's **Security** tab → **Report a vulnerability**;
  or
- by e-mail to **info@codestreamly.com**, with "Vikha security" in the subject.

Say what is affected, how to reproduce it, and what an attacker could do with it. We confirm receipt within a few
working days, keep you informed while we fix it, and credit you in the release notes unless you prefer otherwise.
Please give us a reasonable time to release a fix before you disclose anything publicly.

## How a vulnerability is handled

Every vulnerability, reported to us or found by us, goes the same way:

1. It is kept in a private draft security advisory, seen only by the maintainers (and by you, when you reported it).
   The public issue that tracks it names that advisory and nothing more, and the code carries no comment about it.
2. It is fixed before other work, with a test that fails on it.
3. The fix is released; then the advisory is published, with a CVE where it applies and credit to whoever reported
   it, and the public issue gets its full description.

## Supported versions

Only the **latest release** receives security fixes. Vikha is in its `0.x` stage: upgrade to the latest version
before reporting, and check the [changelog](CHANGELOG.md) for what changed.

## Scope

Vikha's own code in this repository: the server, the page, the MCP server and the plugins. Problems in a dependency
are welcome too; we will pass them on upstream where they belong.
