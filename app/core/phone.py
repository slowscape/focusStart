"""Send tasks to a phone through a QR code (no Qt, no server, no phone app).

The QR holds a link to a small static page (docs/index.html, served by GitHub Pages) with the
tasks packed after the "#". Browsers never send that part to the server; the page unpacks it on
the phone and shows a checklist. Packing, smallest first:

1. Plain lines: the heading, then one line per task, steps as lines starting with a tab.
2. Raw deflate with a preset dictionary of common to-do words (phone_dict.txt, the same bytes
   the page uses), so even short text compresses.
3. Base-43: every 2 bytes become 3 characters from the QR "alphanumeric" set (digits, capitals
   and $*+-./:), which a QR stores at 5.5 bits per character instead of 8. Space and % are left
   out of the set so the link stays valid.
4. The QR uses the lowest error correction (built in qt/; this module only makes the links).

Fragment formats ("v1"):
    "1" + DATA                        everything in one code
    "2" + "i.n.SID." + CHUNK          part i of n (1-based); SID ties the parts together;
                                      the page joins CHUNKs in order and decodes like "1".
"""
from __future__ import annotations

import hashlib
import math
import zlib
from pathlib import Path

PAGE = "https://slowscape.github.io/focusStart/"
ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:"
# Line endings are normalised so a Windows checkout (CRLF) packs exactly like the page.
DICTIONARY = Path(__file__).with_name("phone_dict.txt").read_bytes().replace(b"\r\n", b"\n")
# Fragment characters per code. With the link in front this keeps a code at QR version 25
# (117 x 117 modules), which phones read easily off a screen (checked in tests).
MAX_FRAGMENT = 1750


def _clean(text: str) -> str:
    return " ".join(text.split())        # tabs and newlines inside a title would break the lines


def payload(heading: str, tasks: list[tuple[str, list[str]]]) -> str:
    lines = [_clean(heading) or "StepTask"]
    for title, steps in tasks:
        lines.append(_clean(title) or "(untitled)")
        lines.extend("\t" + _clean(s) for s in steps if _clean(s))
    return "\n".join(lines)


def parse_payload(text: str) -> tuple[str, list[tuple[str, list[str]]]]:
    lines = text.split("\n")
    tasks: list[tuple[str, list[str]]] = []
    for line in lines[1:]:
        if line.startswith("\t") and tasks:
            tasks[-1][1].append(line[1:])
        else:
            tasks.append((line, []))
    return lines[0], tasks


def compress(text: str) -> bytes:
    c = zlib.compressobj(9, zlib.DEFLATED, -15, 9, zlib.Z_DEFAULT_STRATEGY, DICTIONARY)
    return c.compress(text.encode("utf-8")) + c.flush()


def decompress(data: bytes) -> str:
    d = zlib.decompressobj(-15, zdict=DICTIONARY)
    return (d.decompress(data) + d.flush()).decode("utf-8")


def b43encode(data: bytes) -> str:
    out = []
    for i in range(0, len(data) - 1, 2):
        n = data[i] * 256 + data[i + 1]
        out += [ALPHABET[n % 43], ALPHABET[n // 43 % 43], ALPHABET[n // 1849]]
    if len(data) % 2:
        n = data[-1]
        out += [ALPHABET[n % 43], ALPHABET[n // 43]]
    return "".join(out)


def b43decode(text: str) -> bytes:
    vals = [ALPHABET.index(c) for c in text]
    out = bytearray()
    for i in range(0, len(vals) - 2, 3):
        n = vals[i] + vals[i + 1] * 43 + vals[i + 2] * 1849
        out += bytes([n >> 8, n & 255])
    if len(vals) % 3 == 2:
        out.append(vals[-2] + vals[-1] * 43)
    return bytes(out)


def fragments(text: str, limit: int = MAX_FRAGMENT) -> list[str]:
    data = b43encode(compress(text))
    if 1 + len(data) <= limit:
        return ["1" + data]
    sid = hashlib.sha1(data.encode()).hexdigest()[:6].upper()          # no "." (the separator)
    room = limit - len(f"299.99.{sid}.")
    n = math.ceil(len(data) / room)
    size = math.ceil(len(data) / n)                                     # even parts
    return [f"2{i + 1}.{n}.{sid}." + data[i * size:(i + 1) * size] for i in range(n)]


def links(heading: str, tasks: list[tuple[str, list[str]]]) -> list[str]:
    return [PAGE + "#" + f for f in fragments(payload(heading, tasks))]


def decode_fragments(frags: list[str]) -> str:
    """What the page does (used by tests): one "1" fragment, or every "2" part in any order."""
    if len(frags) == 1 and frags[0].startswith("1"):
        return decompress(b43decode(frags[0][1:]))
    parts = {}
    for f in frags:
        i, n, _sid, chunk = f[1:].split(".", 3)
        parts[int(i)] = chunk
    return decompress(b43decode("".join(parts[k] for k in sorted(parts))))
