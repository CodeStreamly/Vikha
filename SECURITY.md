# Security policy

## Reporting a vulnerability

Please report a vulnerability **privately**, never in a public issue, pull request or discussion:

- through GitHub's private vulnerability reporting: the repository's **Security** tab → **Report a vulnerability**;
  or
- by e-mail to **info@codestreamly.com**, with "Vikha security" in the subject.

Say what is affected, how to reproduce it, and what an attacker could do with it. We confirm receipt within a few
working days, keep you informed while we fix it, and credit you in the release notes unless you prefer otherwise.
Please give us a reasonable time to release a fix before you disclose anything publicly.

## Supported versions

Only the **latest release** receives security fixes. Vikha is in its `0.x` stage: upgrade to the latest version
before reporting, and check the [changelog](CHANGELOG.md) for what changed.

## Scope

Vikha's own code in this repository: the server, the page, the MCP server and the plugins. Problems in a dependency
are welcome too; we will pass them on upstream where they belong.
