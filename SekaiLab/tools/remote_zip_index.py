"""List a remote zip's central directory via HTTP Range (no full download). Output CSV with offsets.
usage: remote_zip_index.py <url> <out.csv>"""
import sys, csv, time
from remotezip import RemoteZip
url, out = sys.argv[1], sys.argv[2]
for attempt in range(5):
    try:
        with RemoteZip(url) as z:
            infos = z.infolist(); break
    except Exception as e:
        print("retry", attempt, type(e).__name__); time.sleep(3 * (attempt + 1))
else:
    sys.exit("failed")
with open(out, "w", newline="") as f:
    w = csv.writer(f); w.writerow(["name", "size", "compressed", "crc", "header_offset", "method"])
    for i in infos:
        w.writerow([i.filename, i.file_size, i.compress_size, f"{i.CRC:08x}", i.header_offset, i.compress_type])
print("entries", len(infos))
