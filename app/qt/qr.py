"""QR codes for "Send to phone": the links come from core/phone.py; segno (pure Python, pip)
turns each into a grid of modules that QrCode.qml paints. The link start is a normal-text
segment and the packed tasks an alphanumeric one (5.5 bits per character), at error level L."""
from __future__ import annotations


def matrices(links: list[str]) -> list[dict]:
    """[{"size": modules per side, "rows": ["0110...", ...]}] for each link (no quiet zone)."""
    import segno                         # imported here so the rest of the app runs without it
    from segno import consts

    out = []
    for link in links:
        head, frag = link.split("#", 1)
        qr = segno.make([(head + "#", consts.MODE_BYTE), (frag, consts.MODE_ALPHANUMERIC)],
                        error="l", boost_error=False)
        rows = ["".join("1" if m else "0" for m in row) for row in qr.matrix]
        out.append({"size": len(rows), "rows": rows, "version": qr.version})
    return out
