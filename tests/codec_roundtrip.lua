-- LibDeflate side of the LBL string format, for tests/test_codec.py.
--   lua5.3 tests/codec_roundtrip.lua <repo root> encode <kind>  < json        > LBL string
--   lua5.3 tests/codec_roundtrip.lua <repo root> decode         < LBL string  > json
-- This is how the addon will pack and unpack strings (docs/FORMAT.md section 2).
local root, mode, kind = arg[1], arg[2], arg[3]
local LibDeflate = dofile(root .. "/addon/LBL_LootManager/Libs/LibDeflate/LibDeflate.lua")
local input = io.read("a")

if mode == "encode" then
    local sum = string.format("%08x", LibDeflate:Adler32(input))
    local payload = LibDeflate:EncodeForPrint(LibDeflate:CompressDeflate(input, {level = 9}))
    io.write("!LBL:1:" .. kind .. ":" .. sum .. "!" .. payload)
elseif mode == "decode" then
    input = input:gsub("%s+", "")
    local version, sum, rest = input:match("^!LBL:(%d+):%u:(%x+)!(.*)$")
    assert(version == "1", "not an LBL version 1 string")
    local raw = assert(LibDeflate:DecodeForPrint(rest), "bad characters")
    local text = assert(LibDeflate:DecompressDeflate(raw), "does not unpack")
    assert(string.format("%08x", LibDeflate:Adler32(text)) == sum, "checksum differs")
    io.write(text)
else
    error("mode must be encode or decode")
end
