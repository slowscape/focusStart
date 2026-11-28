import base64
import json
import zlib
from pathlib import Path

import pytest

from app.core import phone

ROOT = Path(__file__).resolve().parents[1]

SAMPLE = [
    ("Plan trip itinerary for the long weekend", ["Pick dates", "Book flights and compare the two cheapest",
                                                  "Find hotel near the beach"]),
    ("Water plants", []),
    ("Call the dentist to reschedule", ["Look up the number", "Check calendar for next week"]),
    ("Renew passport", ["Print the application form", "Get new photos taken", "Fill out the form"]),
    ("Groceries", ["Milk", "Eggs", "Bread", "Coffee"]),
]


def test_payload_round_trip_and_cleaning():
    text = phone.payload(" My  Day ", [("Two\nlines\tin title", ["a\tstep", "  ", "ok"]), ("", [])])
    assert text == "My Day\nTwo lines in title\n\ta step\n\tok\n(untitled)"
    assert phone.parse_payload(text) == ("My Day", [("Two lines in title", ["a step", "ok"]), ("(untitled)", [])])


def test_base43_round_trip_all_lengths():
    for n in range(0, 12):
        data = bytes((i * 97 + 255) % 256 for i in range(n)) + b"\xff\xff"[: n % 3]
        enc = phone.b43encode(data)
        assert set(enc) <= set(phone.ALPHABET)
        assert phone.b43decode(enc) == data
    assert len(phone.b43encode(b"ab")) == 3 and len(phone.b43encode(b"abc")) == 5
    assert " " not in phone.ALPHABET and "%" not in phone.ALPHABET and len(phone.ALPHABET) == 43


def test_single_code_round_trip_with_unicode():
    tasks = SAMPLE + [("Café ☕ with Zoë", ["Bring the 🎁"])]
    frags = phone.fragments(phone.payload("My Day", tasks))
    assert len(frags) == 1 and frags[0].startswith("1")
    assert phone.parse_payload(phone.decode_fragments(frags)) == ("My Day", tasks)


def test_dictionary_beats_plain_json():
    text = phone.payload("My Day", SAMPLE)
    js = json.dumps({"title": "My Day", "tasks": [{"title": t, "steps": s} for t, s in SAMPLE]})
    plain = len(base64.urlsafe_b64encode(zlib.compress(js.encode(), 9)))
    ours = len(phone.fragments(text)[0])
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    no_dict = len(c.compress(text.encode()) + c.flush())
    assert len(phone.compress(text)) < no_dict          # the dictionary pays off
    assert ours < plain * 0.8


def test_splits_into_parts_and_rejoins_in_any_order():
    big = [(f"Task number {i} with some words zq{i * 7919}", [f"step {i}.{j} xk{j * i}" for j in range(3)])
           for i in range(150)]
    text = phone.payload("Big list", big)
    frags = phone.fragments(text)
    assert len(frags) > 1
    assert all(len(f) <= phone.MAX_FRAGMENT for f in frags)
    sids = {f.split(".")[2] for f in frags}
    assert len(sids) == 1
    assert phone.decode_fragments(list(reversed(frags))) == text


def test_dictionary_is_the_same_as_the_page_copy():
    page_copy = (ROOT / "docs" / "dict.txt").read_bytes().replace(b"\r\n", b"\n")
    assert page_copy == phone.DICTIONARY


def test_codes_stay_easy_to_scan():
    segno = pytest.importorskip("segno")
    from segno import consts

    def version(frag):
        return segno.make([(phone.PAGE + "#", consts.MODE_BYTE), (frag, consts.MODE_ALPHANUMERIC)],
                          error="l", boost_error=False).version

    assert version("1" + "Z" * (phone.MAX_FRAGMENT - 1)) <= 25
    assert version(phone.fragments(phone.payload("My Day", SAMPLE))[0]) <= 12
