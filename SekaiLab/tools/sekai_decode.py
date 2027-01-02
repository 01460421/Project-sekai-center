"""Hypothesis-driven decoder for the asset header obfuscation observed in the archives.
Format observed: 4-byte header 0x10000000, then the first 128 bytes have a bit-inverted pattern.
Output is in-memory only; original files are never modified."""
def decode(b: bytes) -> bytes:
    if not b.startswith(b"\x10\x00\x00\x00"):
        return b
    d = bytearray(b[4:])
    for i in range(0, min(128, len(d)), 8):
        for j in range(i, min(i + 5, len(d))):
            d[j] ^= 0xFF
    return bytes(d)
