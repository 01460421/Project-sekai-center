"""Infer schema (fields, types, row counts, primary-key candidates) from a master data JSON directory.
usage: master_schema.py <dir> <out_prefix>"""
import json, sys, os, collections
src, out = sys.argv[1:3]
def tname(v):
    if v is None: return "null"
    if isinstance(v, bool): return "bool"
    if isinstance(v, int): return "int"
    if isinstance(v, float): return "float"
    if isinstance(v, str): return "str"
    if isinstance(v, list): return "list"
    return "object"
schema = {}
for fn in sorted(os.listdir(src)):
    if not fn.endswith(".json"): continue
    try: data = json.load(open(os.path.join(src, fn), encoding="utf-8"))
    except Exception as e: schema[fn[:-5]] = {"error": str(e)}; continue
    if isinstance(data, dict): schema[fn[:-5]] = {"kind": "object", "keys": sorted(data)[:50]}; continue
    fields = collections.defaultdict(collections.Counter)
    for row in data:
        if isinstance(row, dict):
            for k, v in row.items(): fields[k][tname(v)] += 1
    ids = [r.get("id") for r in data if isinstance(r, dict)]
    schema[fn[:-5]] = {"kind": "array", "rows": len(data),
        "id_unique": bool(ids) and None not in ids and len(set(ids)) == len(ids),
        "fields": {k: dict(c) for k, c in fields.items()}}
json.dump(schema, open(out + ".json", "w"), ensure_ascii=False, indent=1)
md = [f"# Master data schema: {src}", "", f"tables: {len(schema)}", "", "| table | rows | id unique | fields |", "|---|---|---|---|"]
for t, s in sorted(schema.items(), key=lambda kv: -kv[1].get("rows", 0)):
    f = ", ".join(s.get("fields", {}))[:160] if s.get("kind") == "array" else "(object) " + ", ".join(s.get("keys", []))[:150]
    md.append(f"| {t} | {s.get('rows','')} | {s.get('id_unique','')} | {f} |")
open(out + ".md", "w").write("\n".join(md) + "\n")
print("tables", len(schema), "rows", sum(s.get("rows", 0) for s in schema.values()))
