#!/usr/bin/env python3
"""
堺市医療機関マップ 医療政策データ拡張モジュール
- 国土地理院ハザードマップタイル（洪水・津波・土砂災害）からの施設別リスク自動判定
- 厚労省 DPC退院患者調査（令和5年度 施設別MDC実績）の統合
- 社人研「日本の地域別将来推計人口（令和5年推計）」堺市7区（2020〜2050年）の統合
- 地域包括ケア資源（近畿厚生局 薬局・歯科＋施設基準、厚労省 訪問看護ステーション）の統合
"""

from __future__ import annotations

import concurrent.futures
import csv
import io
import json
import math
import os
import re
import unicodedata
import urllib.parse
import zipfile
from pathlib import Path
from typing import Any

import openpyxl
import requests
from PIL import Image

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
WARDS = ["堺区", "北区", "西区", "中区", "東区", "美原区", "南区"]

IPSS_OSAKA_URL = "https://www.ipss.go.jp/pp-shicyoson/j/shicyoson23/3kekka/Municipalities/27.xlsx"
MHLW_DPC_PAGE = "https://www.mhlw.go.jp/stf/shingi2/newpage_00137.html"
MHLW_DPC_FALLBACK_XLSX = "https://www.mhlw.go.jp/content/12404000/001468867.xlsx"
MHLW_KAIGO_PAGE = "https://www.mhlw.go.jp/stf/kaigo-kouhyou_opendata.html"
MHLW_KAIGO_VN_FALLBACK = "https://www.mhlw.go.jp/content/12300000/jigyosho_130_all_20260709180342.csv"

HAZARD_TILE_URLS = {
    "flood": "https://disaportaldata.gsi.go.jp/raster/01_flood_l2_shinsuishin_data/{z}/{x}/{y}.png",
    "tsunami": "https://disaportaldata.gsi.go.jp/raster/04_tsunami_newlegend_data/{z}/{x}/{y}.png",
    "landslide": "https://disaportaldata.gsi.go.jp/raster/05_dosekiryukeikaikuiki/{z}/{x}/{y}.png",
}

# GSI official depth palette RGB -> Japanese depth label
GSI_DEPTH_PALETTE = [
    ((247, 245, 169), "0.5m未満"),
    ((255, 216, 192), "0.5〜3m"),
    ((255, 183, 183), "3〜5m"),
    ((255, 145, 145), "5〜10m"),
    ((242, 133, 201), "10〜20m"),
    ((220, 122, 220), "20m以上"),
]


def _download(url: str, dest: Path, timeout: int = 60) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists() or dest.stat().st_size == 0:
        r = requests.get(url, headers=HEADERS, timeout=timeout)
        r.raise_for_status()
        dest.write_bytes(r.content)
    return dest


def _norm_name(s: str) -> str:
    s = unicodedata.normalize("NFKC", str(s or ""))
    s = re.sub(
        r"^(医療法人社団|社会医療法人|医療法人|特定医療法人|財団法人|公益財団法人|一般財団法人|学校法人|独立行政法人労働者健康安全機構|独立行政法人国立病院機構|独立行政法人地域医療機能推進機構|地方独立行政法人|一般社団法人)[^\s　]*[\s　]*",
        "",
        s,
    )
    s = re.sub(r"[\s　・\-－‐()（）「」『』]", "", s)
    return s.lower()


def _extract_ward(addr: str) -> str:
    for w in WARDS:
        if w in (addr or ""):
            return w
    return ""


# ==============================================================================
# 1. GSI Hazard Map Tile Pixel Sampling (Exact official raster classification)
# ==============================================================================
def _latlng_to_tile_px(lat: float, lng: float, z: int) -> tuple[int, int, int, int]:
    n = 2**z
    x_float = ((lng + 180.0) / 360.0) * n
    rad = math.radians(lat)
    y_float = (1.0 - math.log(math.tan(rad) + 1.0 / math.cos(rad)) / math.pi) / 2.0 * n
    tx = int(math.floor(x_float))
    ty = int(math.floor(y_float))
    px = min(255, max(0, int((x_float - tx) * 256)))
    py = min(255, max(0, int((y_float - ty) * 256)))
    return tx, ty, px, py


def _classify_depth_rgb(r: int, g: int, b: int) -> str:
    best_label = "浸水想定"
    best_dist = 1e9
    for (pr, pg, pb), label in GSI_DEPTH_PALETTE:
        d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
        if d < best_dist:
            best_dist = d
            best_label = label
    return best_label


def assess_facility_hazards(facilities: list[dict[str, Any]], cache_dir: Path) -> dict[str, int]:
    """Sample GSI Flood / Tsunami / Landslide raster tiles at zoom 14 for all facilities."""
    z = 14
    tile_cache: dict[tuple[str, int, int], Image.Image | None] = {}
    needed: set[tuple[str, int, int]] = set()
    coords_map: list[tuple[dict[str, Any], int, int, int, int]] = []

    for f in facilities:
        lat, lng = f.get("lat"), f.get("lng")
        if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
            continue
        tx, ty, px, py = _latlng_to_tile_px(lat, lng, z)
        coords_map.append((f, tx, ty, px, py))
        for kind in HAZARD_TILE_URLS:
            needed.add((kind, tx, ty))

    tile_dir = cache_dir / "hazard_tiles"
    tile_dir.mkdir(parents=True, exist_ok=True)

    def fetch_one(item: tuple[str, int, int]) -> tuple[tuple[str, int, int], Image.Image | None]:
        kind, tx, ty = item
        p = tile_dir / f"{kind}_{z}_{tx}_{ty}.png"
        if p.exists():
            if p.stat().st_size == 0:
                return item, None
            try:
                return item, Image.open(p).convert("RGBA")
            except Exception:
                return item, None
        url = HAZARD_TILE_URLS[kind].format(z=z, x=tx, y=ty)
        try:
            resp = requests.get(url, headers=HEADERS, timeout=12)
            if resp.status_code == 200 and resp.content:
                p.write_bytes(resp.content)
                return item, Image.open(io.BytesIO(resp.content)).convert("RGBA")
            p.write_bytes(b"")
            return item, None
        except Exception:
            return item, None

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for key, img in ex.map(fetch_one, sorted(needed)):
            tile_cache[key] = img

    counts = {"flood": 0, "tsunami": 0, "landslide": 0, "any": 0}
    for f, tx, ty, px, py in coords_map:
        flood_lbl = None
        tsunami_lbl = None
        landslide_hit = False

        im_f = tile_cache.get(("flood", tx, ty))
        if im_f is not None:
            r, g, b, a = im_f.getpixel((px, py))
            if a > 20:
                flood_lbl = _classify_depth_rgb(r, g, b)

        im_t = tile_cache.get(("tsunami", tx, ty))
        if im_t is not None:
            r, g, b, a = im_t.getpixel((px, py))
            if a > 20:
                tsunami_lbl = _classify_depth_rgb(r, g, b)

        im_l = tile_cache.get(("landslide", tx, ty))
        if im_l is not None:
            _, _, _, a = im_l.getpixel((px, py))
            if a > 20:
                landslide_hit = True

        if flood_lbl or tsunami_lbl or landslide_hit:
            f["hazard"] = {
                "flood": flood_lbl,
                "tsunami": tsunami_lbl,
                "landslide": landslide_hit,
            }
            if flood_lbl:
                counts["flood"] += 1
            if tsunami_lbl:
                counts["tsunami"] += 1
            if landslide_hit:
                counts["landslide"] += 1
            counts["any"] += 1
        else:
            f.pop("hazard", None)

    return counts


# ==============================================================================
# 2. MHLW DPC Discharge Survey (令和5年度 MDC別医療機関別件数)
# ==============================================================================
def attach_dpc_data(facilities: list[dict[str, Any]], raw_dir: Path) -> int:
    xlsx_url = MHLW_DPC_FALLBACK_XLSX
    try:
        r = requests.get(MHLW_DPC_PAGE, headers=HEADERS, timeout=15)
        r.encoding = "utf-8"
        m = re.search(r'href="([^"]+\.xlsx?)"[^>]*>[^<]*MDC別医療機関別件数', r.text)
        if m:
            xlsx_url = urllib.parse.urljoin(MHLW_DPC_PAGE, m.group(1))
    except Exception:
        pass

    try:
        p = _download(xlsx_url, raw_dir / "dpc_r05_mdc.xlsx")
    except Exception as e:
        print(f"  [WARN] DPC Excel取得スキップ: {e}")
        return 0

    wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]

    # Parse pairs of rows (手術無し + 手術有り) per hospital
    by_norm: dict[str, dict[str, Any]] = {}
    cur_name = ""
    for row in ws.iter_rows(min_row=4, values_only=True):
        if not row or len(row) < 22:
            continue
        raw_name = str(row[2] or "").strip()
        if raw_name:
            cur_name = raw_name
        if not cur_name or any(skip in cur_name for skip in ("合計", "総計", "全体", "施設名", "病院名")):
            continue
        surg_flag = str(row[3] or "").strip()
        norm = _norm_name(cur_name)
        if len(norm) < 4:
            continue
        entry = by_norm.setdefault(
            norm,
            {"raw_name": cur_name, "total": 0, "surgery": 0, "mdc": {f"{i:02d}": 0 for i in range(1, 19)}},
        )
        for idx in range(1, 19):
            val = row[3 + idx]
            if isinstance(val, (int, float)) and val > 0:
                iv = int(round(val))
                entry["mdc"][f"{idx:02d}"] += iv
                entry["total"] += iv
                if surg_flag == "有り":
                    entry["surgery"] += iv

    matched = 0
    for f in facilities:
        if f.get("type") != "病院":
            continue
        fn = _norm_name(f.get("name", ""))
        if len(fn) < 4:
            continue
        rec = by_norm.get(fn)
        if not rec:
            # Partial fallback match (for long corporate prefixes; require both >= 4 chars and skip aggregates)
            for k, v in by_norm.items():
                if len(k) >= 4 and v["total"] < 200000 and (fn in k or k in fn):
                    rec = v
                    break
        if rec and 0 < rec["total"] < 200000:
            mdc = rec["mdc"]
            f["dpc"] = {
                "year": "令和5年度",
                "total": rec["total"],
                "surgery": rec["surgery"],
                "neuro": mdc["01"],
                "resp": mdc["04"],
                "cardio": mdc["05"],
                "digest": mdc["06"],
                "ortho": mdc["07"],
                "obgyn_ped": mdc["12"] + mdc["14"] + mdc["15"],
                "trauma": mdc["16"],
                "mdc": {k: v for k, v in mdc.items() if v > 0},
            }
            matched += 1
    return matched


# ==============================================================================
# 3. IPSS 2040 Future Population Projection (令和5年推計 堺市全体＋7区)
# ==============================================================================
def fetch_ipss_future_population(raw_dir: Path) -> dict[str, Any] | None:
    try:
        p = _download(IPSS_OSAKA_URL, raw_dir / "ipss_27.xlsx")
    except Exception as e:
        print(f"  [WARN] 社人研将来推計人口取得スキップ: {e}")
        return None

    wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
    target_sheets = {
        "27140_堺市": "堺市全体",
        "27141_堺市堺区": "堺区",
        "27142_堺市中区": "中区",
        "27143_堺市東区": "東区",
        "27144_堺市西区": "西区",
        "27145_堺市南区": "南区",
        "27146_堺市北区": "北区",
        "27147_堺市美原区": "美原区",
    }
    years = [2020, 2025, 2030, 2035, 2040, 2045, 2050]
    result_wards: dict[str, dict[str, Any]] = {}

    for sheet_name, label in target_sheets.items():
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]
        # Row 4: ['男女計', '2020年', '2025年', '2030年', '2035年', '2040年', '2045年', '2050年', ...]
        by_year = {str(y): {"total": 0, "age_0_14": 0, "age_15_64": 0, "age_65_plus": 0, "age_75_plus": 0} for y in years}
        for row in ws.iter_rows(min_row=5, max_row=26, values_only=True):
            if not row or not row[0]:
                continue
            age_lbl = str(row[0]).strip()
            for yi, y in enumerate(years):
                val = row[1 + yi]
                if not isinstance(val, (int, float)):
                    continue
                iv = int(round(val))
                ys = str(y)
                if age_lbl == "総数":
                    by_year[ys]["total"] = iv
                else:
                    m = re.match(r"(\d+)", age_lbl)
                    if not m:
                        continue
                    a0 = int(m.group(1))
                    if a0 <= 10:
                        by_year[ys]["age_0_14"] += iv
                    elif a0 <= 60:
                        by_year[ys]["age_15_64"] += iv
                    else:
                        by_year[ys]["age_65_plus"] += iv
                        if a0 >= 75:
                            by_year[ys]["age_75_plus"] += iv

        for ys, d in by_year.items():
            tot = d["total"] or 1
            d["aging_rate"] = round((d["age_65_plus"] / tot) * 100, 1)
            d["late_elderly_rate"] = round((d["age_75_plus"] / tot) * 100, 1)
        result_wards[label] = by_year

    if not result_wards:
        return None

    return {
        "source": "国立社会保障・人口問題研究所「日本の地域別将来推計人口（令和5年推計）」",
        "sourceUrl": "https://www.ipss.go.jp/pp-shicyoson/j/shicyoson23/3kekka/Municipalities.asp",
        "years": years,
        "wards": result_wards,
    }


# ==============================================================================
# 4. Community Care Resources (Pharmacy, Dental, Visiting Nursing)
# ==============================================================================
def _geocode_batch(addresses: list[str], cache_file: Path) -> dict[str, tuple[float, float]]:
    cache: dict[str, list[float]] = {}
    if cache_file.exists():
        try:
            cache = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            cache = {}

    missing = [a for a in set(addresses) if a and a not in cache]
    if missing:
        def lookup(addr: str) -> tuple[str, list[float] | None]:
            q = re.sub(r"[　\s].*$", "", addr)
            q = re.sub(r"(ビル|マンション|ハイツ|プラザ).*$", "", q)
            if not q.startswith("大阪府"):
                q = "大阪府" + q
            try:
                r = requests.get(
                    "https://msearch.gsi.go.jp/address-search/AddressSearch",
                    params={"q": q},
                    headers=HEADERS,
                    timeout=8,
                )
                if r.status_code == 200:
                    arr = r.json()
                    if arr:
                        # Prefer Sakai City match
                        best = next((x for x in arr if "堺市" in str(x.get("properties", {}).get("title", ""))), arr[0])
                        coords = best["geometry"]["coordinates"]
                        if 34.43 <= coords[1] <= 34.62 and 135.41 <= coords[0] <= 135.60:
                            return addr, [round(coords[1], 6), round(coords[0], 6)]
            except Exception:
                pass
            return addr, None

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
            for addr, res in ex.map(lookup, missing):
                if res:
                    cache[addr] = res

        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")

    return {k: (v[0], v[1]) for k, v in cache.items() if isinstance(v, list) and len(v) == 2}


def _parse_kinki_osaka_list_zip(zip_path: Path) -> list[dict[str, str]]:
    """Parse Osaka sheet from Kinki Bureau kikanzentai_{sika,yakkyoku}.zip for Sakai City."""
    rows_out: list[dict[str, str]] = []
    with zipfile.ZipFile(zip_path) as zf:
        osaka_name = next(
            (n for n in zf.namelist() if ("osaka" in n.lower() or "27" in n or "大阪" in n) and n.endswith(".xlsx") and "heisetu" not in n.lower()),
            None,
        )
        if not osaka_name:
            osaka_name = next((n for n in zf.namelist() if n.endswith(".xlsx")), None)
        if not osaka_name:
            return rows_out
        wb = openpyxl.load_workbook(io.BytesIO(zf.read(osaka_name)), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        for row in ws.iter_rows(min_row=8, values_only=True):
            if not row or len(row) < 5:
                continue
            vals = [str(c or "").strip() for c in row[:7]]
            code_raw = unicodedata.normalize("NFKC", vals[1])
            code_m = re.search(r"(\d{2})[-－]?(\d{5})", code_raw)
            if not code_m:
                continue
            addr_raw = unicodedata.normalize("NFKC", vals[3])
            if "堺市" not in addr_raw:
                continue
            addr = re.sub(r"^〒?\d{3}-?\d{4}\s*", "", addr_raw).strip()
            code = code_m.group(1) + code_m.group(2)
            name = unicodedata.normalize("NFKC", vals[2]).strip()
            tel = unicodedata.normalize("NFKC", vals[4]).strip()
            if not re.match(r"^0\d", tel):
                tel = ""
            rows_out.append({"code": code, "name": name, "address": addr, "tel": tel})
    return rows_out


def _parse_kinki_std_zip_tags(zip_path: Path, keyword_map: dict[str, list[str]]) -> dict[str, set[str]]:
    tags_by_code: dict[str, set[str]] = {}
    with zipfile.ZipFile(zip_path) as zf:
        osaka_name = next(
            (n for n in zf.namelist() if ("osaka" in n.lower() or "27" in n or "大阪" in n) and n.endswith(".xlsx")),
            None,
        )
        if not osaka_name:
            osaka_name = next((n for n in zf.namelist() if n.endswith(".xlsx")), None)
        if not osaka_name:
            return tags_by_code
        wb = openpyxl.load_workbook(io.BytesIO(zf.read(osaka_name)), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        for row in ws.iter_rows(min_row=5, values_only=True):
            if not row or len(row) < 14:
                continue
            addr = str(row[9] or "")
            if "堺市" not in addr:
                continue
            code_raw = unicodedata.normalize("NFKC", str(row[4] or "")).strip()
            code_m = re.search(r"(\d{2})[-－]?(\d{5})", code_raw)
            if not code_m:
                continue
            cur_code = code_m.group(1) + code_m.group(2)
            std_name = unicodedata.normalize("NFKC", str(row[13] or "")).strip()
            if not std_name:
                continue
            for tag, kws in keyword_map.items():
                if any(kw in std_name for kw in kws):
                    tags_by_code.setdefault(cur_code, set()).add(tag)
    return tags_by_code


def build_community_care_data(
    kinki_list_page: str,
    kinki_std_page: str,
    raw_dir: Path,
    cache_file: Path,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Build community_care.json (Pharmacies, Dental clinics, Visiting Nursing stations in Sakai City)."""
    items: list[dict[str, Any]] = []

    # 1. Visiting Nursing Stations (MHLW Kaigo Open Data CSV - already has exact lat/lng!)
    vn_url = MHLW_KAIGO_VN_FALLBACK
    try:
        rk = requests.get(MHLW_KAIGO_PAGE, headers=HEADERS, timeout=15)
        rk.encoding = "utf-8"
        m = re.search(r'href="([^"]+\.csv)"[^>]*>[^<]*130_訪問看護', rk.text)
        if m:
            vn_url = urllib.parse.urljoin(MHLW_KAIGO_PAGE, m.group(1))
    except Exception:
        pass

    try:
        p_vn = _download(vn_url, raw_dir / "kaigo_130.csv")
        with open(p_vn, "r", encoding="utf-8-sig", errors="replace") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) < 12:
                    continue
                city = row[3]
                addr = row[7]
                if "堺市" not in city and "堺市" not in addr:
                    continue
                ward = _extract_ward(city + " " + addr)
                if not ward:
                    continue
                try:
                    lat = float(row[9])
                    lng = float(row[10])
                except Exception:
                    continue
                if not (34.43 <= lat <= 34.62 and 135.41 <= lng <= 135.60):
                    continue
                items.append(
                    {
                        "kind": "visiting_nurse",
                        "code": row[15] if len(row) > 15 and row[15] else row[1],
                        "name": row[4].strip(),
                        "ward": ward,
                        "address": re.sub(r"^大阪府", "", addr.strip()),
                        "tel": row[11].strip(),
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "tags": ["visiting_nurse"],
                    }
                )
    except Exception as e:
        print(f"  [WARN] 訪問看護CSV取得スキップ: {e}")

    # 2. Kinki Bureau Pharmacies & Dental Clinics
    try:
        rl = requests.get(kinki_list_page, headers=HEADERS, timeout=20)
        rs = requests.get(kinki_std_page, headers=HEADERS, timeout=20)
        list_zips = re.findall(r'href="([^"]+\.zip)"', rl.text)
        std_zips = re.findall(r'href="([^"]+\.zip)"', rs.text)

        yak_list_rel = next((z for z in list_zips if "kikanzentai_yakkyoku" in z), None)
        yak_std_rel = next((z for z in std_zips if "sisetukijun_yakkyoku" in z), None)
        sika_list_rel = next((z for z in list_zips if "kikanzentai_sika" in z), None)
        sika_std_rel = next((z for z in std_zips if "sisetukijun_sika" in z), None)

        raw_kinki_rows: list[tuple[str, dict[str, str], list[str]]] = []

        if yak_list_rel:
            p_yl = _download(urllib.parse.urljoin(kinki_list_page, yak_list_rel), raw_dir / "kinki_yakkyoku.zip")
            y_rows = _parse_kinki_osaka_list_zip(p_yl)
            y_tags_map: dict[str, set[str]] = {}
            if yak_std_rel:
                p_ys = _download(urllib.parse.urljoin(kinki_std_page, yak_std_rel), raw_dir / "kinki_std_yakkyoku.zip")
                y_tags_map = _parse_kinki_std_zip_tags(
                    p_ys,
                    {
                        "home_pharmacy": ["在宅薬学総合体制加算", "地域支援", "在宅患者調剤加算"],
                        "sterile_pharmacy": ["無菌製剤処理加算"],
                    },
                )
            for r in y_rows:
                raw_kinki_rows.append(("pharmacy", r, sorted(y_tags_map.get(r["code"], set()))))

        if sika_list_rel:
            p_sl = _download(urllib.parse.urljoin(kinki_list_page, sika_list_rel), raw_dir / "kinki_sika.zip")
            s_rows = _parse_kinki_osaka_list_zip(p_sl)
            s_tags_map: dict[str, set[str]] = {}
            if sika_std_rel:
                p_ss = _download(urllib.parse.urljoin(kinki_std_page, sika_std_rel), raw_dir / "kinki_std_sika.zip")
                s_tags_map = _parse_kinki_std_zip_tags(
                    p_ss,
                    {
                        "home_dental": ["在宅療養支援歯科診療所", "在宅療養支援歯科病院"],
                    },
                )
            for r in s_rows:
                raw_kinki_rows.append(("dental", r, sorted(s_tags_map.get(r["code"], set()))))

        # Geocode addresses with persistent cache
        addr_list = [r["address"] for _, r, _ in raw_kinki_rows]
        geo_map = _geocode_batch(addr_list, cache_file)

        for kind, r, tags in raw_kinki_rows:
            ward = _extract_ward(r["address"])
            coords = geo_map.get(r["address"])
            if not ward or not coords:
                continue
            items.append(
                {
                    "kind": kind,
                    "code": r["code"],
                    "name": r["name"],
                    "ward": ward,
                    "address": re.sub(r"^大阪府", "", r["address"]),
                    "tel": r["tel"],
                    "lat": coords[0],
                    "lng": coords[1],
                    "tags": tags,
                }
            )
    except Exception as e:
        print(f"  [WARN] 近畿厚生局 薬局・歯科取得スキップ: {e}")

    # Ward summary counts
    summary: dict[str, Any] = {
        "total": {
            "pharmacy": sum(1 for x in items if x["kind"] == "pharmacy"),
            "home_pharmacy": sum(1 for x in items if x["kind"] == "pharmacy" and "home_pharmacy" in x["tags"]),
            "dental": sum(1 for x in items if x["kind"] == "dental"),
            "home_dental": sum(1 for x in items if x["kind"] == "dental" and "home_dental" in x["tags"]),
            "visiting_nurse": sum(1 for x in items if x["kind"] == "visiting_nurse"),
        },
        "wards": {},
    }
    for w in WARDS:
        wi = [x for x in items if x["ward"] == w]
        summary["wards"][w] = {
            "pharmacy": sum(1 for x in wi if x["kind"] == "pharmacy"),
            "home_pharmacy": sum(1 for x in wi if x["kind"] == "pharmacy" and "home_pharmacy" in x["tags"]),
            "dental": sum(1 for x in wi if x["kind"] == "dental"),
            "home_dental": sum(1 for x in wi if x["kind"] == "dental" and "home_dental" in x["tags"]),
            "visiting_nurse": sum(1 for x in wi if x["kind"] == "visiting_nurse"),
        }

    return items, summary
