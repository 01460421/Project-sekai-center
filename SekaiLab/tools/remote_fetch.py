"""Fetch single zip members by HTTP Range using a precomputed index (with retries)."""
import struct, zlib, time, requests
_s = requests.Session()
def _range(url, a, b, tries=6):
    for t in range(tries):
        try:
            r = _s.get(url, headers={"Range": f"bytes={a}-{b}"}, timeout=60)
            if r.status_code == 206 and len(r.content) == b - a + 1:
                return r.content
        except requests.RequestException:
            pass
        time.sleep(1.5 * (t + 1))
    raise IOError(f"range fetch failed {a}-{b}")
def read_member(url, row):
    off, csize = int(row["header_offset"]), int(row["compressed"])
    hdr = _range(url, off, off + 29)
    n, m = struct.unpack("<HH", hdr[26:30])
    start = off + 30 + n + m
    data = _range(url, start, start + csize - 1) if csize else b""
    meth = int(row["method"])
    if meth == 0: out = data
    elif meth == 8: out = zlib.decompress(data, -15)
    else: raise ValueError(f"compression {meth}")
    if f"{zlib.crc32(out):08x}" != row["crc"]: raise IOError("crc mismatch")
    return out
