"""Cut the full legacy folders down to a small sample (3 products) by script.

    python sample_data/make_sample.py <full exports folder> <full company_files folder>

Writes sample_data/exports and sample_data/company_files with the same layout as
the real folders: SAP download lines are copied unchanged (only lines for other
products, items and vendors are left out); Excel files are copied unchanged.
The products kept for evaluation (see eval/test_set.json) are NOT in the sample.
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

SAMPLE_PRODUCTS = {"200001", "200003", "200006"}  # rice cooker 1.8L, kettle, standing fan
HERE = Path(__file__).resolve().parent


def sid(x: str) -> str:
    return x.strip().lstrip("0")


def main(exports: Path, company: Path) -> None:
    out_e, out_c = HERE / "exports", HERE / "company_files"
    for d in (out_e, out_c):
        if d.exists():
            shutil.rmtree(d)
    out_e.mkdir(parents=True)
    (out_c / "price_lists").mkdir(parents=True)
    (out_c / "Old Product Bom").mkdir(parents=True)

    def lines(name):
        return (exports / name).read_bytes().decode("cp1252").split("\r\n")

    def write(name, kept):
        (out_e / name).write_bytes("\r\n".join(kept).encode("cp1252"))

    items: set[str] = set()
    for name in ("SAP_EXPORT_BOM.csv", "SAP_EXPORT_COSTED_BOM.csv"):
        kept = []
        for ln in lines(name):
            f = ln.split(";")
            if f[0].strip().isdigit():
                if sid(f[0]) not in SAMPLE_PRODUCTS:
                    continue
                items.add(sid(f[3]))
            elif f[0].strip() == "*" and not any(p in ln for p in SAMPLE_PRODUCTS):
                continue
            kept.append(ln)
        write(name, kept)

    vendors: set[str] = set()
    kept = []
    for ln in lines("SAP_EXPORT_PRICE_CONDITIONS.csv"):
        f = ln.split(";")
        if f[0].strip().isdigit():
            if sid(f[2]) not in items:
                continue
            vendors.add(sid(f[0]))
        elif f[0].strip() == "*":
            continue  # vendor subtotal counts would no longer be right; the reader ignores them
        kept.append(ln)
    write("SAP_EXPORT_PRICE_CONDITIONS.csv", kept)

    for name, key in (("SE16_MARA.txt", 0), ("SE16_LFA1.txt", 0), ("SE16_TCURR.txt", None)):
        out = []
        for ln in lines(name):
            f = ln.split("\t")
            if key is not None and len(f) > 1 and f[0].strip().isdigit():
                v = sid(f[0])
                if name == "SE16_MARA.txt" and v not in items | SAMPLE_PRODUCTS:
                    continue
                if name == "SE16_LFA1.txt" and v not in vendors:
                    continue
            out.append(ln)
        write(name, out)

    for p in (company / "price_lists").glob("*.xlsx"):
        if any(f"_{i}_" in p.name for i in items):
            shutil.copy2(p, out_c / "price_lists" / p.name)
    for p in (company / "Old Product Bom").glob("*.xlsx"):
        if any(f"_{i}_" in p.name for i in SAMPLE_PRODUCTS):
            shutil.copy2(p, out_c / "Old Product Bom" / p.name)
    print(f"sample: {len(SAMPLE_PRODUCTS)} products, {len(items)} items, {len(vendors)} vendors")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]))
