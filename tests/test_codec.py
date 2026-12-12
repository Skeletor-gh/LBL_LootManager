#!/usr/bin/env python3
"""Checks the reference codec (tools/lblstring.py) against docs/FORMAT.md.

Run: python3 tests/test_codec.py   (lua5.3 or texlua for the LibDeflate cross-check)

Also checks, through tests/codec_roundtrip.lua, that LibDeflate (the addon's codec, vendored in
addon/LBL_LootManager/Libs/LibDeflate/) and this codec read each other's strings.
"""
import json
import os
import random
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lblstring as L  # noqa: E402

checks = 0


def check(cond, msg):
    global checks
    if not cond:
        raise AssertionError(msg)
    checks += 1


# EncodeForPrint, worked by hand from the rule in FORMAT.md section 2:
# bytes 01 02 03 -> x = 1 + 2*256 + 3*65536 = 197121 = 1 + 8*64 + 48*64^2 + 0*64^3 -> "b", "i", "W", "a"
check(L.encode_for_print(bytes([1, 2, 3])) == "biWa", "3 bytes -> 4 characters, least significant first")
# a lone trailing byte 255 = 63 + 3*64 -> ")" then "d"
check(L.encode_for_print(bytes([255])) == ")d", "1 trailing byte -> 2 characters")
check(L.encode_for_print(b"") == "", "empty")
for n in range(0, 40):
    data = bytes(random.Random(n).randrange(256) for _ in range(n))
    check(L.decode_for_print(L.encode_for_print(data))[:n] == data, f"print encoding round trip, {n} bytes")


def samples():
    rnd = random.Random(7)
    yield {}
    yield {"v": 1, "kind": "import", "ackedSeq": 0, "players": [], "characters": [], "plusBase": {}, "excluded": []}
    yield {"name": "Ælfrida", "note": "ünïcödé ✓", "n": [1, 2, 3]}
    for size in (1, 2, 3, 4, 5, 50, 999, 5000):
        yield {"blob": "".join(rnd.choice("abcdefghij{}[]:,\"0123456789 ") for _ in range(size))}
    with open(os.path.join(ROOT, "viewer", "data.json"), encoding="utf-8") as f:
        yield json.load(f)


for obj in samples():
    s = L.encode(obj, "E")
    check(s.startswith("!LBL:1:E:") and s[17] == "!", "header shape")
    check(set(s[18:]) <= set(L.ALPHABET), "payload uses only the 64 print characters")
    kind, back = L.decode(s)
    check(kind == "E" and back == obj, "round trip")
    wrapped = "  " + "\n".join(s[i:i + 60] for i in range(0, len(s), 60)) + "\r\n"
    check(L.decode(wrapped)[1] == obj, "a wrapped paste with spaces still reads")
    body = s[18:]
    if len(body) > 8:
        try:
            L.decode(s[:-6])
            check(False, "a paste cut short must be refused")
        except L.LBLStringError:
            check(True, "")
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    check(s[9:17] == f"{zlib.adler32(text):08x}", "checksum is Adler-32 of the compact JSON")

for bad, why in (("hello", "not LBL"), ("!LBL:2:E:00000000!abc", "unknown version"),
                 ("!LBL:1:Q:00000000!abc", "unknown kind"), ("!LBL:1:E:00000000!ab#c", "bad character"),
                 (L.encode({"a": 1}, "E")[:18] + L.encode({"a": 2}, "E")[18:], "checksum mismatch")):
    try:
        L.decode(bad)
        check(False, "accepted: " + why)
    except L.LBLStringError:
        check(True, "")

# Cross-check with LibDeflate, the addon's codec: each side must read the other's strings.
import shutil  # noqa: E402
import subprocess  # noqa: E402

LUA = shutil.which("lua5.3") or shutil.which("texlua")
HELPER = os.path.join(ROOT, "tests", "codec_roundtrip.lua")
note = ""
if not LUA:
    if os.environ.get("CI"):
        raise SystemExit("lua5.3 is needed for the LibDeflate cross-check")
    note = " (LibDeflate cross-check skipped: no lua5.3 or texlua)"
else:
    def lua(args, data):
        r = subprocess.run([LUA, HELPER, ROOT, *args], input=data.encode("utf-8"), capture_output=True)
        if r.returncode:
            raise AssertionError("Lua: " + r.stderr.decode("utf-8", "replace"))
        return r.stdout.decode("utf-8")

    for obj in samples():
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        check(lua(["decode"], L.encode(obj, "E")) == text, "LibDeflate reads the Python string")
        kind, back = L.decode(lua(["encode", "V"], text))
        check(kind == "V" and back == obj, "Python reads the LibDeflate string")
print(f"codec: {checks} checks passed{note}")
