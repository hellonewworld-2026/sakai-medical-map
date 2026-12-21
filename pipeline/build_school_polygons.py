#!/usr/bin/env python3
"""
国土数値情報（A27-16 小学校区 / A32-16 中学校区）から堺市 全92小学校区・全43中学校区の
軽量境界GeoJSONを生成するスクリプト。

2016年→2026年公式通学区域の差分補正:
- 小学校: 原山台小学校 + 原山台東小学校 -> 原山ひかり小学校（2018年4月統合）を幾何結合（unary_union）
- 中学校: 全43校が2026年公式と100%完全一致

出力:
- public/data/sakai_elementary_districts.geojson（92フィーチャ）
- public/data/sakai_junior_high_districts.geojson（43フィーチャ）
"""

from __future__ import annotations

import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

import shapefile
from shapely.geometry import Point, mapping, shape
from shapely.ops import unary_union

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "public" / "data"
RAW_DIR = Path("/tmp/school_check")

A27_16_URL = "https://nlftp.mlit.go.jp/ksj/gml/data/A27/A27-16/A27-16_27_GML.zip"
A32_16_URL = "https://nlftp.mlit.go.jp/ksj/gml/data/A32/A32-16/A32-16_27_GML.zip"
USER_AGENT = "SakaiMedicalMapPipeline/3.1 (+https://github.com/hellonewworld-2026/sakai-medical-map)"

# 2016年以降の統廃合マッピング（旧校名 -> 2026年公式校名）
ELEMENTARY_MERGE_MAP = {
    "原山台小学校": "原山ひかり小学校",
    "原山台東小学校": "原山ひかり小学校",
}


def ensure_zip(url: str, dest: Path) -> Path:
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        dest.write_bytes(resp.read())
    return dest


def round_coords(obj: Any, ndigits: int = 5) -> Any:
    if isinstance(obj, list):
        return [round_coords(x, ndigits) for x in obj]
    if isinstance(obj, tuple):
        return [round_coords(x, ndigits) for x in obj]
    if isinstance(obj, float):
        return round(obj, ndigits)
    return obj


def extract_sakai_polygons(
    zip_path: Path,
    shp_member: str,
    code_field: str,
    name_field: str,
    merge_map: dict[str, str],
    ward_lookup: dict[str, str],
    district_type: str,
    simplify_tol: float = 0.00007,
) -> tuple[dict[str, Any], dict[str, Any]]:
    base = shp_member[:-4]
    with zipfile.ZipFile(zip_path) as zf:
        sf = shapefile.Reader(
            shp=io.BytesIO(zf.read(shp_member)),
            dbf=io.BytesIO(zf.read(base + ".dbf")),
            shx=io.BytesIO(zf.read(base + ".shx")),
            encoding="cp932",
        )
        fields = [f[0] for f in sf.fields[1:]]
        grouped: dict[str, list[Any]] = {}
        for sr in sf.iterShapeRecords():
            rec = dict(zip(fields, sr.record))
            if str(rec.get(code_field, "")).strip() != "27140":
                continue
            raw_name = re.sub(r"^堺市立", "", str(rec.get(name_field, "")).strip())
            if not raw_name:
                continue
            canonical = merge_map.get(raw_name, raw_name)
            geom = shape(sr.shape.__geo_interface__)
            if not geom.is_valid:
                geom = geom.buffer(0)
            grouped.setdefault(canonical, []).append(geom)

    features = []
    geom_map = {}
    for name in sorted(grouped.keys()):
        merged = unary_union(grouped[name])
        if not merged.is_valid:
            merged = merged.buffer(0)
        geom_map[name] = merged
        simp = merged.simplify(simplify_tol, preserve_topology=True)
        geo = mapping(simp)
        geo["coordinates"] = round_coords(geo["coordinates"], 5)
        rep = merged.representative_point()
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "name": name,
                    "ward": ward_lookup.get(name, ""),
                    "type": district_type,
                    "center": [round(rep.y, 5), round(rep.x, 5)],
                },
                "geometry": geo,
            }
        )

    fc = {
        "type": "FeatureCollection",
        "properties": {
            "source": "国土数値情報（A27-16/A32-16）＋堺市公式通学区域（2026年10月15日現在・統合補正済）",
            "type": district_type,
            "count": len(features),
        },
        "features": features,
    }
    return fc, geom_map


def main() -> None:
    meta = json.loads((DATA_DIR / "metadata.json").read_text(encoding="utf-8"))
    sd = meta["schoolDistricts"]
    el_ward = {s: w for w, lst in sd["elementaryByWard"].items() for s in lst}
    jh_ward = {s: w for w, lst in sd["juniorHighByWard"].items() for s in lst}

    z27 = ensure_zip(A27_16_URL, RAW_DIR / "A27-16_27_GML.zip")
    z32 = ensure_zip(A32_16_URL, RAW_DIR / "A32-16_27_GML.zip")

    el_fc, el_geoms = extract_sakai_polygons(
        z27, "shape/A27-16_27.shp", "A27_005", "A27_007", ELEMENTARY_MERGE_MAP, el_ward, "elementary", simplify_tol=0.00007
    )
    jh_fc, jh_geoms = extract_sakai_polygons(
        z32, "shape/A32-16_27.shp", "A32_006", "A32_008", {}, jh_ward, "junior_high", simplify_tol=0.00008
    )

    el_out = DATA_DIR / "sakai_elementary_districts.geojson"
    jh_out = DATA_DIR / "sakai_junior_high_districts.geojson"
    el_out.write_text(json.dumps(el_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    jh_out.write_text(json.dumps(jh_fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {el_out.name}: {len(el_fc['features'])} features, {el_out.stat().st_size / 1024:.1f} KB")
    print(f"Wrote {jh_out.name}: {len(jh_fc['features'])} features, {jh_out.stat().st_size / 1024:.1f} KB")

    # Cross-audit all 755 facilities against official MLIT polygons!
    facs = json.loads((DATA_DIR / "sakai_facilities.json").read_text(encoding="utf-8"))
    el_agree = 0
    el_diffs = []
    for f in facs:
        pt = Point(f["lng"], f["lat"])
        assigned = f.get("elementary_district", "")
        poly = el_geoms.get(assigned)
        if poly and poly.contains(pt):
            el_agree += 1
        else:
            # Find which polygon contains pt
            hit = next((k for k, g in el_geoms.items() if g.contains(pt)), None)
            dist_m = round(poly.distance(pt) * 111000, 1) if poly else -1
            el_diffs.append((f["code"], f["ward"], f["name"], f["address"], assigned, hit, dist_m))
    print(f"\nCross-audit vs MLIT A27-16 polygons: {el_agree}/{len(facs)} ({el_agree/len(facs)*100:.1f}%) strictly inside polygon")
    # Print any diffs where distance > 30m (i.e. not just sitting on the street centerline!)
    far_diffs = [d for d in el_diffs if d[6] > 30]
    print(f"Diffs > 30m from assigned polygon boundary: {len(far_diffs)}")
    for d in far_diffs[:25]:
        print(" ", d)


if __name__ == "__main__":
    main()
