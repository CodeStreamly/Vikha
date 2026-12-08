"""What never leaves in an error report: money amounts, secrets and tokens, emails. Pure.

Every ErrorReporter adapter passes the message, the traceback and the context through `scrub` / `scrubbed_context`
before anything is written or sent. A value is replaced by a marker: `[money]`, `[secret]`, `[email]`.

- Secrets: an Authorization header's value, a `Bearer` / `Basic` credential, the value of `token=`, `api_key=`,
  `password=`, `secret=` (and their kin, `:` or `=`, quoted or not), a JWT, a run of 32 or more letters and digits
  mixed (a key, a hash).
- Emails: anything shaped `name@domain.tld`.
- Money: a number with a currency sign or code before or after it (`$1,200.50`, `1200 USD`, `EUR 300`, `300 hrn`).
- In a context, a key that names money (`amount`, `price`, `fee`, `rate`, `total`, `salary`) or a secret (`token`,
  `password`, `secret`, `authorization`, `cookie`, `key`) has its whole value replaced; `request_id` is ours and kept.
"""

from __future__ import annotations

import re
from collections.abc import Mapping

# The hryvnia's short name in Ukrainian, written as code points so this file stays English only.
HRN = "\u0433\u0440\u043d"
SIGNS = "$\u20ac\u00a3\u20b4\u00a5"  # dollar, euro, pound, hryvnia, yen
CODES = f"USD|EUR|UAH|GBP|PLN|CHF|CZK|JPY|CAD|AUD|SEK|NOK|DKK|USDT|hrn|{HRN}"
NUMBER = r"\d+(?:[ ,.\u00a0']\d+)*"
HIDDEN_NAMES = r"access[_-]?token|refresh[_-]?token|client[_-]?secret|api[_-]?key|apikey|token|password|passwd|secret"
RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"(?i)(authorization[\"']?\s*[:=]\s*[\"']?)(?:(?:bearer|basic)\s+)?[^\s\"',;]+"), r"\1[secret]"),
    (re.compile(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+"), r"\1 [secret]"),
    (re.compile(rf"(?i)\b({HIDDEN_NAMES})([\"']?\s*[:=]\s*[\"']?)[^\s\"'&,;]+"), r"\1\2[secret]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*"), "[secret]"),
    (re.compile(r"\b(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[A-Za-z])[A-Za-z0-9+_-]{32,}=*"), "[secret]"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[email]"),
    (re.compile(rf"[{re.escape(SIGNS)}]\s?-?{NUMBER}"), "[money]"),
    (re.compile(rf"-?{NUMBER}\s?[{re.escape(SIGNS)}]"), "[money]"),
    (re.compile(rf"(?i)\b(?:{CODES})\s?-?{NUMBER}"), "[money]"),
    (re.compile(rf"-?{NUMBER}\s?(?:{CODES})(?![A-Za-z])", re.IGNORECASE), "[money]"),
)
MONEY_KEY = re.compile(r"(?i)amount|price|fee|rate|total|salary|money")
SECRET_KEY = re.compile(r"(?i)token|password|secret|authorization|cookie|key")
KEPT = frozenset({"request_id"})


def scrub(text: str) -> str:
    """The text with every money amount, secret and email replaced by its marker."""
    for pattern, marker in RULES:
        text = pattern.sub(marker, text)
    return text


def scrubbed_context(context: Mapping[str, str]) -> dict[str, str]:
    """The context with each value scrubbed, and a value whose key names money or a secret replaced whole."""
    out: dict[str, str] = {}
    for key, value in context.items():
        if key in KEPT:
            out[key] = value
        elif SECRET_KEY.search(key):
            out[key] = "[secret]"
        elif MONEY_KEY.search(key):
            out[key] = "[money]"
        else:
            out[key] = scrub(value)
    return out
