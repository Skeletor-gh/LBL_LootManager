#!/usr/bin/env python3
"""Reference codec for LBL strings (docs/FORMAT.md section 2).

    !LBL:<version>:<kind>:<adler32 hex>!<raw DEFLATE, encoded for print>

Usage:
    python3 tools/lblstring.py encode E < export.json > export.txt
    python3 tools/lblstring.py decode < export.txt > export.json
    python3 tools/lblstring.py check  < export.txt          # prints kind, version, size

Kinds: E export (addon to app), I import (app to addon), V viewer data.
The addon's Lua codec (LibDeflate) must produce strings this decodes, and decode strings this makes.
"""
import json
import re
import sys
import zlib

VERSION = 1
KINDS = {"E": "export", "I": "import", "V": "viewer"}
ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789()"
VALUE = {c: i for i, c in enumerate(ALPHABET)}
HEADER = re.compile(r"^!LBL:(\d+):([A-Z]):([0-9a-f]{8})!")


class LBLStringError(ValueError):
    pass


def encode_for_print(data: bytes) -> str:
    """LibDeflate:EncodeForPrint: 3 bytes to 4 characters, least significant 6 bits first."""
    out = []
    n = len(data)
    i = 0
    while i + 2 < n:
        x = data[i] | data[i + 1] << 8 | data[i + 2] << 16
        out.append(ALPHABET[x & 63] + ALPHABET[x >> 6 & 63] + ALPHABET[x >> 12 & 63] + ALPHABET[x >> 18 & 63])
        i += 3
    cache, bits = 0, 0
    while i < n:
        cache |= data[i] << bits
        bits += 8
        i += 1
    while bits > 0:
        out.append(ALPHABET[cache & 63])
        cache >>= 6
        bits -= 6
    return "".join(out)


def decode_for_print(text: str) -> bytes:
    """LibDeflate:DecodeForPrint, the inverse of encode_for_print."""
    out = bytearray()
    cache, bits = 0, 0
    for ch in text:
        try:
            cache |= VALUE[ch] << bits
        except KeyError:
            raise LBLStringError(f"character {ch!r} can't appear in an LBL string") from None
        bits += 6
        while bits >= 8:
            out.append(cache & 255)
            cache >>= 8
            bits -= 8
    return bytes(out)


def adler32(data: bytes) -> str:
    return f"{zlib.adler32(data) & 0xFFFFFFFF:08x}"


def encode(obj, kind: str) -> str:
    if kind not in KINDS:
        raise LBLStringError(f"unknown kind {kind!r}")
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    comp = zlib.compressobj(9, zlib.DEFLATED, -15)
    raw = comp.compress(text) + comp.flush()
    return f"!LBL:{VERSION}:{kind}:{adler32(text)}!" + encode_for_print(raw)


def decode(s: str):
    """Returns (kind letter, object). Raises LBLStringError with a message for the loot master."""
    s = re.sub(r"\s+", "", s)
    m = HEADER.match(s)
    if not m:
        raise LBLStringError("this isn't an LBL string (it should start with !LBL:)")
    version, kind, check = int(m.group(1)), m.group(2), m.group(3)
    if version != VERSION:
        raise LBLStringError(f"this string is format version {version}; this reader knows version {VERSION}")
    if kind not in KINDS:
        raise LBLStringError(f"unknown kind {kind!r}")
    raw = decode_for_print(s[m.end():])
    try:
        text = zlib.decompress(raw, -15)
    except zlib.error:
        raise LBLStringError("the paste was cut short or changed (it doesn't unpack)") from None
    if adler32(text) != check:
        raise LBLStringError("the paste was cut short or changed (the checksum differs)")
    return kind, json.loads(text.decode("utf-8"))


def main(argv):
    if len(argv) < 2 or argv[1] not in ("encode", "decode", "check"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    data = sys.stdin.read()
    try:
        if argv[1] == "encode":
            kind = argv[2] if len(argv) > 2 else "E"
            sys.stdout.write(encode(json.loads(data), kind) + "\n")
        else:
            kind, obj = decode(data)
            if argv[1] == "decode":
                json.dump(obj, sys.stdout, ensure_ascii=False, indent=1)
                sys.stdout.write("\n")
            else:
                print(f"OK: {KINDS[kind]} (kind {kind}), version {VERSION}, {len(json.dumps(obj))} bytes of JSON")
    except LBLStringError as e:
        print(f"Not accepted: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
