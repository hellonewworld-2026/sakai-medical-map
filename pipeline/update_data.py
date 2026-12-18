#!/usr/bin/env python3
"""
堺市 医療機関マップ 公式データ自動更新パイプライン

以下の公式データソースを自動取得・突合・ジオコーディング・検証し、
public/data/sakai_facilities.json および public/data/metadata.json を生成します。

1. 近畿厚生局 コード内容別医療機関一覧表（医科・医科併設 Excel） -> 堺市内全医科医療機関・病床・診療科
2. 近畿厚生局 届出受理医療機関名簿（施設基準・医科 Excel） -> 透析・在宅・回復期・地域包括ケア・緩和ケア等の届出基準
3. 厚生労働省 医療情報ネット（ナビイ）オープンデータ（病院・診療所 CSV） -> 正式診療科目名・座標・公式HP・休診日
4. 大阪府公式指定マスタ（config/osaka_designations.yaml） -> 救急告示・災害拠点・地域医療支援・がん拠点・紹介受診重点・周産期・小児・認知症等
5. 国土地理院 住所検索API -> 未登録施設の緯度経度補完（堺市7区ポリゴン包含検証付）
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

import openpyxl
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = REPO_ROOT / "config"
PIPELINE_DIR = REPO_ROOT / "pipeline"
DATA_DIR = REPO_ROOT / "public" / "data"

KINKI_LIST_PAGE = "https://kouseikyoku.mhlw.go.jp/kinki/tyousa/shinkishitei.html"
KINKI_STD_PAGE = "https://kouseikyoku.mhlw.go.jp/kinki/gyomu/gyomu/hoken_kikan/shitei_jokyo_00004.html"
MHLW_NAVI_PAGE = "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html"
GSI_SEARCH_URL = "https://msearch.gsi.go.jp/address-search/AddressSearch?q="

USER_AGENT = "SakaiMedicalMapPipeline/2.0 (+https://github.com/hellonewworld-2026/sakai-medical-map)"
WARDS = ["堺区", "北区", "西区", "中区", "東区", "美原区", "南区"]
WARD_CENTROIDS = {
    "堺区": (34.5733, 135.4830),
    "北区": (34.5695, 135.5120),
    "西区": (34.5340, 135.4590),
    "中区": (34.5250, 135.4950),
    "東区": (34.5345, 135.5340),
    "美原区": (34.5440, 135.5650),
    "南区": (34.4880, 135.5050),
}
JST = timezone(timedelta(hours=9))


def http_get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def norm_str(s: str) -> str:
    return unicodedata.normalize("NFKC", s or "").strip()


def norm_match_key(s: str) -> str:
    s = norm_str(s)
    s = re.sub(r"[\s　・\-－ー（）()「」『』.,、。]", "", s)
    # Remove common corporate prefixes for fuzzy facility name matching
    s = re.sub(
        r"^(医療法人社団|医療法人財団|社会医療法人|医療法人|公益財団法人|一般財団法人|一般社団法人|独立行政法人労働者健康安全機構|独立行政法人国立病院機構|独立行政法人|学校法人|社会福祉法人|地方独立行政法人)",
        "",
        s,
    )
    return s.lower()


def norm_tel(s: str) -> str:
    return re.sub(r"[^\d]", "", norm_str(s))


def extract_ward(address: str) -> str:
    a = norm_str(address)
    for w in WARDS:
        if f"堺市{w}" in a:
            return w
    for w in WARDS:
        if w in a:
            return w
    return "堺区"


def extract_zip_and_addr(raw: str) -> tuple[str, str]:
    s = raw.strip()
    m = re.match(r"〒\s*([0-9０-９]{3}[-－ー][0-9０-９]{4})\s*(.*)", s)
    if m:
        z = norm_str(m.group(1)).replace("−", "-").replace("ー", "-")
        addr = m.group(2).strip()
        return z, addr
    return "", s


# ---------- Geometry: Point in Ward Polygon ----------
def load_ward_polygons() -> dict[str, list[list[list[tuple[float, float]]]]]:
    geo_path = DATA_DIR / "sakai_wards.geojson"
    if not geo_path.exists():
        return {}
    data = json.loads(geo_path.read_text(encoding="utf-8"))
    out: dict[str, list[list[list[tuple[float, float]]]]] = {}
    for feat in data.get("features", []):
        w = feat.get("properties", {}).get("ward")
        geom = feat.get("geometry", {})
        if not w or not geom:
            continue
        if geom["type"] == "Polygon":
            out[w] = [[[(pt[0], pt[1]) for pt in ring] for ring in geom["coordinates"]]]
        elif geom["type"] == "MultiPolygon":
            out[w] = [[[(pt[0], pt[1]) for pt in ring] for ring in poly] for poly in geom["coordinates"]]
    return out


def point_in_ring(lng: float, lat: float, ring: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > lat) != (yj > lat)) and (lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def point_in_ward(lat: float, lng: float, ward: str, polygons: dict) -> bool:
    polys = polygons.get(ward)
    if not polys:
        return 34.40 <= lat <= 34.65 and 135.38 <= lng <= 135.62
    for poly in polys:
        if point_in_ring(lng, lat, poly[0]):
            in_hole = any(point_in_ring(lng, lat, hole) for hole in poly[1:])
            if not in_hole:
                return True
    return False


def point_in_sakai(lat: float, lng: float, polygons: dict) -> bool:
    if not (34.42 <= lat <= 34.63 and 135.40 <= lng <= 135.61):
        return False
    if not polygons:
        return True
    return any(point_in_ward(lat, lng, w, polygons) for w in polygons)


# ---------- Auto-discover official URLs ----------
def discover_kinki_urls() -> dict[str, str]:
    list_html = http_get(KINKI_LIST_PAGE).decode("utf-8", errors="ignore")
    std_html = http_get(KINKI_STD_PAGE).decode("utf-8", errors="ignore")

    m_list = re.search(r'href=["\']([^"\']*kikanzentai_ika\.zip)["\']', list_html, re.I)
    m_std = re.search(r'href=["\']([^"\']*sisetukijun_ika\.zip)["\']', std_html, re.I)
    m_asof = re.search(r"(令和\s*[0-9０-９]+年\s*[0-9０-９]+月\s*[0-9０-９]+日現在)", list_html)

    if not m_list or not m_std:
        raise RuntimeError("近畿厚生局ページから医科ZIPのURLを検出できませんでした")

    return {
        "kikanzentai_zip": urllib.parse.urljoin(KINKI_LIST_PAGE, m_list.group(1)),
        "sisetukijun_zip": urllib.parse.urljoin(KINKI_STD_PAGE, m_std.group(1)),
        "as_of": norm_str(m_asof.group(1)).replace(" ", "") if m_asof else "",
    }


def discover_navi_urls() -> dict[str, str]:
    html = http_get(MHLW_NAVI_PAGE).decode("utf-8", errors="ignore")
    links = re.findall(r'href=["\']([^"\']+\.zip)["\']', html, re.I)

    def first_match(pat: str) -> str:
        for l in links:
            if re.search(pat, l, re.I):
                return urllib.parse.urljoin(MHLW_NAVI_PAGE, l)
        return ""

    h_info = first_match(r"01-1_hospital_facility_info")
    h_spec = first_match(r"01-2_hospital_speciality_hours")
    c_info = first_match(r"02-1_clinic_facility_info")
    c_spec = first_match(r"02-2_clinic_speciality_hours")
    m_date = re.search(r"_(\d{8})\.", h_info or c_info or "")
    as_of = ""
    if m_date:
        d = m_date.group(1)
        as_of = f"{d[:4]}年{int(d[4:6])}月{int(d[6:8])}日時点"
    return {
        "hospital_info": h_info,
        "hospital_spec": h_spec,
        "clinic_info": c_info,
        "clinic_spec": c_spec,
        "as_of": as_of,
    }


def ensure_download(url: str, dest: Path, force: bool = False) -> Path:
    if dest.exists() and not force:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"  Downloading {url} -> {dest.name}")
    dest.write_bytes(http_get(url, timeout=120))
    return dest


# ---------- Parsers ----------
BED_LINE_RE = re.compile(r"^(一般|療養|精神|結核|感染)[^\d]*(\d+)")
DOC_LINE_RE = re.compile(r"^(常\s*勤|非常勤|\(医|\(歯)[:：]?\s*(\d+)")


def parse_kikanzentai_xlsx(xlsx_path: Path) -> tuple[list[dict[str, Any]], str]:
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    ws = wb.active
    records: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None
    as_of = ""

    for row in ws.iter_rows(values_only=True):
        c0 = str(row[0] or "").strip()
        c1 = str(row[1] or "").strip() if len(row) > 1 else ""

        if not as_of and "現在" in c0:
            m = re.search(r"(令和\s*[0-9０-９]+年\s*[0-9０-９]+月\s*[0-9０-９]+日現在)", c0)
            if m:
                as_of = norm_str(m.group(1)).replace(" ", "")

        if c0.isdigit() and re.match(r"^\d{2}-\d{5}", c1):
            if cur:
                records.append(cur)
            z, addr = extract_zip_and_addr(str(row[3] or ""))
            kind_raw = str(row[9] or "").strip() if len(row) > 9 else ""
            cur = {
                "code": c1.replace("-", "").strip(),
                "name": re.sub(r"[\s　]+", " ", str(row[2] or "").strip()),
                "zip": z,
                "address": addr,
                "ward": extract_ward(addr) if "堺市" in addr else "",
                "tel": norm_str(str(row[4] or "")),
                "owner": re.sub(r"[\s　]+", " ", str(row[5] or "").strip()),
                "manager": re.sub(r"[\s　]+", " ", str(row[6] or "").strip()),
                "kind_raw": kind_raw,
                "bed_parts": [],
                "total_beds": 0,
                "pending_bed_label": "",
                "dept_tokens": [],
                "status": "現存",
                "doctors_ft": 0,
                "doctors_pt": 0,
            }
            c8 = str(row[8] or "").strip() if len(row) > 8 else ""
            _consume_col8(cur, c8)
        elif cur:
            if "コード内容別医療機関一覧表" in c0 or c0.startswith("[令和"):
                continue
            c4 = str(row[4] or "").strip() if len(row) > 4 else ""
            c8 = str(row[8] or "").strip() if len(row) > 8 else ""
            c9 = str(row[9] or "").strip() if len(row) > 9 else ""
            if c9 in ("現存", "休止"):
                cur["status"] = c9
            if c4:
                c4n = norm_str(c4).replace(" ", "")
                m_ft = re.match(r"常勤:([\d,]+)", c4n)
                m_pt = re.match(r"非常勤:([\d,]+)", c4n)
                if m_ft:
                    cur["doctors_ft"] = int(m_ft.group(1).replace(",", ""))
                elif m_pt:
                    cur["doctors_pt"] = int(m_pt.group(1).replace(",", ""))
            if c8:
                _consume_col8(cur, c8)

    if cur:
        records.append(cur)
    wb.close()
    sakai = [r for r in records if "堺市" in r["address"]]
    return sakai, as_of


def _normalize_bed_label(raw_label: str) -> str:
    tn = norm_str(raw_label)
    if "感染" in tn:
        return "感染症"
    for base in ("一般", "療養", "精神", "結核"):
        if tn.startswith(base):
            return base
    return tn


def _consume_col8(cur: dict[str, Any], text: str) -> None:
    t = text.strip()
    if not t:
        return
    tn = norm_str(t)

    # Case 1: Single-line bed breakdown (including comma-formatted counts like "療養 1,024" or "一般(感染) 7")
    m_bed = re.match(r"^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?\s+([\d,]+)$", tn)
    if m_bed:
        label = _normalize_bed_label(tn)
        cnt = int(m_bed.group(2).replace(",", ""))
        cur["bed_parts"].append(f"{label} {cnt}")
        cur["total_beds"] += cnt
        cur["pending_bed_label"] = ""
        return

    # Case 2: Standalone bed label wrapped across two rows (e.g. "一般（感染）" followed by "7" on next row)
    if re.match(r"^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?$", tn):
        cur["pending_bed_label"] = _normalize_bed_label(tn)
        return

    # Case 3: Standalone number continuing a pending wrapped bed label
    if cur.get("pending_bed_label") and re.match(r"^[\d,]+$", tn):
        cnt = int(tn.replace(",", ""))
        cur["bed_parts"].append(f"{cur['pending_bed_label']} {cnt}")
        cur["total_beds"] += cnt
        cur["pending_bed_label"] = ""
        return

    cur["pending_bed_label"] = ""
    if re.match(r"^(令和|平成|昭和|令|平|昭)\s*\d+", tn):
        return
    # Otherwise, department tokens (split on spaces / full-width spaces / commas)
    for tok in re.split(r"[\s　、,]+", t):
        tok = tok.strip()
        if not tok or tok.replace(",", "").isdigit():
            continue
        if re.match(r"^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?$", norm_str(tok)):
            continue
        cur["dept_tokens"].append(tok)


def parse_sisetukijun_xlsx(xlsx_path: Path) -> dict[str, list[dict[str, str]]]:
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    ws = wb.active
    by_code: dict[str, list[dict[str, str]]] = {}
    header_idx: dict[str, int] = {}

    for row in ws.iter_rows(values_only=True):
        if not header_idx:
            row_strs = [str(c or "").strip() for c in row]
            if "医療機関番号" in row_strs and "受理届出名称" in row_strs:
                for i, name in enumerate(row_strs):
                    header_idx[name] = i
            continue

        addr_i = header_idx.get("医療機関所在地（住所）", 9)
        addr = str(row[addr_i] or "") if len(row) > addr_i else ""
        if "堺市" not in addr:
            continue
        code_i = header_idx.get("医療機関番号", 4)
        std_i = header_idx.get("受理届出名称", 13)
        date_i = header_idx.get("算定開始年月日", 15)
        code = norm_str(str(row[code_i] or "")).replace("-", "").zfill(7)
        std = str(row[std_i] or "").strip()
        start_date = str(row[date_i] or "").strip() if len(row) > date_i else ""
        if code and std:
            by_code.setdefault(code, []).append({"name": std, "start_date": start_date})
    wb.close()
    return by_code


def parse_navi_zips(
    hosp_info_zip: Path, hosp_spec_zip: Path, clinic_info_zip: Path, clinic_spec_zip: Path
) -> list[dict[str, Any]]:
    sakai_by_id: dict[str, dict[str, Any]] = {}
    day_names = ["月", "火", "水", "木", "金", "土", "日"]

    for zp in (hosp_info_zip, clinic_info_zip):
        if not zp.exists():
            continue
        with zipfile.ZipFile(zp) as zf:
            with zf.open(zf.namelist()[0]) as cf:
                reader = csv.DictReader(io.TextIOWrapper(cf, encoding="utf-8-sig"))
                for row in reader:
                    pref = (row.get("都道府県コード") or "").strip()
                    city = (row.get("市区町村コード") or "").strip()
                    addr = (row.get("所在地") or "").strip()
                    if not (pref == "27" and (city.startswith("14") or "堺市" in addr)):
                        continue
                    fid = (row.get("ID") or "").strip()
                    lat_s = (row.get("所在地座標（緯度）") or "").strip()
                    lng_s = (row.get("所在地座標（経度）") or "").strip()
                    lat = float(lat_s) if lat_s else None
                    lng = float(lng_s) if lng_s else None
                    closed = [
                        d for d in day_names if (row.get(f"毎週決まった曜日に休診（{d}）") or "").strip() == "1"
                    ]
                    tel = ""
                    for k in row.keys():
                        if "電話番号" in k and row.get(k):
                            tel = row[k].strip()
                            break
                    sakai_by_id[fid] = {
                        "id": fid,
                        "name": (row.get("正式名称") or "").strip(),
                        "short_name": (row.get("略称") or "").strip(),
                        "address": addr,
                        "lat": lat,
                        "lng": lng,
                        "website": (row.get("案内用ホームページアドレス") or "").strip(),
                        "closed_days": closed,
                        "tel": tel,
                        "departments": [],
                    }

    for zp in (hosp_spec_zip, clinic_spec_zip):
        if not zp.exists():
            continue
        with zipfile.ZipFile(zp) as zf:
            with zf.open(zf.namelist()[0]) as cf:
                reader = csv.DictReader(io.TextIOWrapper(cf, encoding="utf-8-sig"))
                for row in reader:
                    fid = (row.get("ID") or "").strip()
                    if fid not in sakai_by_id:
                        continue
                    dept = (row.get("診療科目名") or "").strip()
                    if dept and dept not in sakai_by_id[fid]["departments"]:
                        sakai_by_id[fid]["departments"].append(dept)

    return list(sakai_by_id.values())


# ---------- Department Expansion & Grouping ----------
def expand_and_group_departments(
    kinki_tokens: list[str], navi_depts: list[str], dept_cfg: dict[str, Any]
) -> tuple[list[str], list[str]]:
    abbr = dept_cfg.get("abbreviations", {})
    groups_cfg = dept_cfg.get("groups", [])

    # Prefer Navi's detailed full names, supplemented by expanded Kinki Bureau tokens
    expanded: list[str] = []
    seen: set[str] = set()

    def add_dept(name: str) -> None:
        n = norm_str(name)
        if not n or n in seen:
            return
        seen.add(n)
        expanded.append(n)

    for d in navi_depts:
        add_dept(d)

    for tok in kinki_tokens:
        t = norm_str(tok)
        full = abbr.get(t, t)
        # Skip generic Kinki abbreviation if Navi already gave a more specific sub-specialty
        if full == "消化器科" and any("消化器" in x for x in expanded):
            continue
        if full == "循環器科" and any("循環器" in x for x in expanded):
            continue
        if full == "呼吸器科" and any("呼吸器" in x for x in expanded):
            continue
        if full == "胃腸科" and any("胃腸" in x or "消化器" in x for x in expanded):
            continue
        if full == "放射線科" and any("放射線" in x for x in expanded):
            continue
        if full == "肛門科" and any("肛門" in x for x in expanded):
            continue
        add_dept(full)

    # Map expanded departments to standardized search groups
    group_keys: list[str] = []
    for g in groups_cfg:
        key = g["key"]
        kws = g.get("keywords", [])
        excludes = g.get("exclude_if_only", [])
        matched = False
        for d in expanded:
            if any(ex in d for ex in excludes):
                # Only exclude if it's purely a specialized department and not plain 内科/外科
                if key == "naika" and d != "内科" and not any(
                    k in d for k in ("総合診療", "老年内科", "感染症内科", "血液内科", "腫瘍内科", "睡眠障害内科", "漢方内科")
                ):
                    continue
                if key == "geka" and d != "外科" and "乳腺" not in d:
                    continue
            if any(kw in d for kw in kws):
                matched = True
                break
        if matched:
            group_keys.append(key)

    return expanded, group_keys


# ---------- Standards Classification ----------
HIGHLIGHT_PATTERNS = [
    "人工腎臓",
    "導入期加算",
    "透析液水質確保加算",
    "在宅血液透析指導管理料",
    "在宅自己腹膜灌流指導管理料",
    "救命救急入院料",
    "特定集中治療室管理料",
    "ハイケアユニット入院医療管理料",
    "脳卒中ケアユニット入院医療管理料",
    "新生児特定集中治療室管理料",
    "総合周産期特定集中治療室管理料",
    "小児特定集中治療室管理料",
    "回復期リハビリテーション病棟入院料",
    "地域包括ケア病棟入院料",
    "地域包括医療病棟入院料",
    "緩和ケア病棟入院料",
    "在宅療養後方支援病院",
    "在宅療養支援病院",
    "在宅療養支援診療所",
    "地域包括診療料",
    "地域包括診療加算",
    "小児かかりつけ診療料",
    "機能強化加算",
    "精神科救急急性期医療入院料",
    "認知症治療病棟入院料",
]


def classify_standards(
    is_hospital: bool, stds: list[dict[str, str]]
) -> tuple[set[str], list[str], list[str], list[str], dict[str, str]]:
    tags: set[str] = set()
    labels: list[str] = []
    dialysis_stds: list[str] = []
    highlight_stds: list[str] = []
    start_dates: dict[str, str] = {}

    std_names = [s["name"] for s in stds]
    std_date_map = {s["name"]: s.get("start_date", "") for s in stds}

    for name in std_names:
        if any(pat in name for pat in HIGHLIGHT_PATTERNS):
            if name not in highlight_stds:
                highlight_stds.append(name)

        # Dialysis (explicitly exclude 透析予防指導管理料 only!)
        if "人工腎臓" in name or "導入期加算" in name or "透析液水質確保" in name or "在宅血液透析" in name or "在宅自己腹膜灌流" in name:
            if name not in dialysis_stds:
                dialysis_stds.append(name)
            if std_date_map.get(name):
                start_dates[name] = std_date_map[name]

    has_hd = any("人工腎臓" in s or "導入期加算" in s for s in dialysis_stds)
    has_home_hd = any("在宅血液透析" in s for s in dialysis_stds)
    has_pd = any("在宅自己腹膜灌流" in s for s in dialysis_stds)
    if has_hd or has_home_hd or has_pd:
        tags.add("dialysis")
        if any("導入期加算２" in s or "導入期加算2" in s or "導入期加算３" in s or "導入期加算3" in s for s in dialysis_stds):
            tags.add("dialysis_intro23")
        if has_home_hd:
            tags.add("dialysis_home_hd")
        if has_pd:
            tags.add("dialysis_pd")

    if any("在宅療養後方支援病院" in s for s in std_names):
        tags.add("home_back")
        labels.append("在宅療養後方支援病院")
    if is_hospital and any("在宅療養支援病院" in s for s in std_names):
        tags.add("home_support_hosp")
        labels.append("在宅療養支援病院")
    if not is_hospital and any("在宅療養支援診療所" in s for s in std_names):
        tags.add("home_support_clinic")
        labels.append("在宅療養支援診療所")
    if any("回復期リハビリテーション病棟" in s for s in std_names):
        tags.add("kaifukuki")
    if any("地域包括ケア病棟" in s or "地域包括ケア入院医療管理料" in s for s in std_names):
        tags.add("chiiki_care_ward")
    if any("緩和ケア病棟" in s for s in std_names):
        tags.add("kanwa")
    if not is_hospital and any("地域包括診療料" in s or "地域包括診療加算" in s for s in std_names):
        tags.add("chiiki_houkatsu_clinic")
        labels.append("地域包括診療届出")
    if not is_hospital and any("小児かかりつけ診療料" in s for s in std_names):
        tags.add("ped_primary_clinic")
        labels.append("小児かかりつけ診療所")

    return tags, labels, dialysis_stds, highlight_stds, start_dates


# ---------- Geocoding ----------
def geocode_gsi(address: str, ward: str, polygons: dict) -> tuple[float, float, str] | None:
    clean = norm_str(address)
    if not clean.startswith("大阪府"):
        clean = "大阪府" + clean

    # Build progressively simpler queries (strip building name, floor, room numbers)
    candidates = [clean]
    # Remove trailing building names after 号 / 番地 / digits
    m1 = re.match(r"^(.*?[0-9]+(?:番地?|号|-[0-9]+)+)", clean)
    if m1 and m1.group(1) != clean:
        candidates.append(m1.group(1))
    # Strip space-separated trailing building name
    if " " in clean:
        candidates.append(clean.split(" ")[0])
    # Town + chome fallback
    m2 = re.match(r"^(大阪府堺市[^区]+区[^\d０-９一二三四五六七八九十]+(?:[一二三四五六七八九十\d]+丁)?)", clean)
    if m2:
        candidates.append(m2.group(1))

    seen = set()
    for q in candidates:
        if not q or q in seen:
            continue
        seen.add(q)
        try:
            url = GSI_SEARCH_URL + urllib.parse.quote(q)
            data = json.loads(http_get(url, timeout=15).decode("utf-8"))
            if not data:
                continue
            # Prefer a result inside the exact ward polygon
            for item in data:
                coords = item.get("geometry", {}).get("coordinates")
                if not coords or len(coords) < 2:
                    continue
                lng, lat = float(coords[0]), float(coords[1])
                if point_in_ward(lat, lng, ward, polygons):
                    return lat, lng, item.get("properties", {}).get("title", q)
            # Otherwise accept if inside Sakai City
            for item in data:
                coords = item.get("geometry", {}).get("coordinates")
                if not coords or len(coords) < 2:
                    continue
                lng, lat = float(coords[0]), float(coords[1])
                if point_in_sakai(lat, lng, polygons):
                    return lat, lng, item.get("properties", {}).get("title", q)
        except Exception:
            continue
    return None


def compute_tier(f_type: str, tags: set[str]) -> str:
    if "disaster_base" in tags or "emergency_3" in tags:
        return "disaster_tertiary"
    if "emergency_general" in tags:
        return "emergency_general"
    if "emergency_psych" in tags:
        return "emergency_psych"
    if f_type == "病院":
        return "other_hospital"
    if "dialysis" in tags:
        return "dialysis_clinic"
    if f_type == "有床診療所" or "major_clinic" in tags:
        return "major_clinic"
    return "general_clinic"


def main() -> None:
    parser = argparse.ArgumentParser(description="堺市 医療機関マップ データ自動更新パイプライン")
    parser.add_argument("--work-dir", default="/tmp/sakai_pipeline_raw", help="ダウンロード一時ディレクトリ")
    parser.add_argument("--force-download", action="store_true", help="キャッシュを無視して再ダウンロード")
    parser.add_argument("--skip-navi", action="store_true", help="医療情報ネットCSVの取得をスキップ")
    parser.add_argument("--skip-geocode", action="store_true", help="未キャッシュ住所のGSIジオコーディングをスキップ")
    parser.add_argument("--local-kikanzentai", type=Path, help="ローカルのコード内容別医療機関一覧表(.xlsx)")
    parser.add_argument("--local-sisetukijun", type=Path, help="ローカルの施設基準届出受理状況(.xlsx)")
    args = parser.parse_args()

    work_dir = Path(args.work_dir)
    work_dir.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # Load configs
    osaka_cfg = yaml.safe_load((CONFIG_DIR / "osaka_designations.yaml").read_text(encoding="utf-8"))
    dept_cfg = yaml.safe_load((CONFIG_DIR / "department_map.yaml").read_text(encoding="utf-8"))
    polygons = load_ward_polygons()

    geo_cache_path = PIPELINE_DIR / "geocode_cache.json"
    geo_cache: dict[str, dict[str, Any]] = (
        json.loads(geo_cache_path.read_text(encoding="utf-8")) if geo_cache_path.exists() else {}
    )

    # 1. Fetch & parse Kinki Bureau files
    print("[1/5] 近畿厚生局 医科データ（全体一覧・施設基準）を取得・解析中...")
    kinki_urls = discover_kinki_urls() if not (args.local_kikanzentai and args.local_sisetukijun) else {"as_of": ""}

    if args.local_kikanzentai:
        kikan_files = [args.local_kikanzentai]
    else:
        kz_zip = ensure_download(kinki_urls["kikanzentai_zip"], work_dir / "kikanzentai_ika.zip", args.force_download)
        kikan_files = []
        with zipfile.ZipFile(kz_zip) as zf:
            for fn in zf.namelist():
                if "osaka" in fn.lower() and fn.endswith(".xlsx"):
                    zf.extract(fn, work_dir)
                    kikan_files.append(work_dir / fn)

    if args.local_sisetukijun:
        std_xlsx = args.local_sisetukijun
    else:
        st_zip = ensure_download(kinki_urls["sisetukijun_zip"], work_dir / "sisetukijun_ika.zip", args.force_download)
        std_xlsx = None
        with zipfile.ZipFile(st_zip) as zf:
            for fn in zf.namelist():
                if "osaka" in fn.lower() and fn.endswith(".xlsx"):
                    zf.extract(fn, work_dir)
                    std_xlsx = work_dir / fn
        if not std_xlsx:
            raise RuntimeError("施設基準ZIPから大阪府Excelが見つかりません")

    all_kinki: list[dict[str, Any]] = []
    kinki_as_of = kinki_urls.get("as_of", "")
    seen_codes: set[str] = set()
    for kf in sorted(kikan_files):
        recs, asof = parse_kikanzentai_xlsx(kf)
        if asof and not kinki_as_of:
            kinki_as_of = asof
        for r in recs:
            if r["code"] not in seen_codes:
                seen_codes.add(r["code"])
                all_kinki.append(r)

    stds_by_code = parse_sisetukijun_xlsx(std_xlsx)
    print(f"  堺市内 医科医療機関: {len(all_kinki)}件 / 施設基準届出あり: {len(stds_by_code)}件 ({kinki_as_of})")

    # 2. Fetch & parse MHLW Navi open data
    navi_records: list[dict[str, Any]] = []
    navi_urls: dict[str, str] = {}
    if not args.skip_navi:
        print("[2/5] 厚生労働省 医療情報ネット（ナビイ）オープンデータを取得・解析中...")
        try:
            navi_urls = discover_navi_urls()
            hp_i = ensure_download(navi_urls["hospital_info"], work_dir / "navi_hosp_info.zip", args.force_download)
            hp_s = ensure_download(navi_urls["hospital_spec"], work_dir / "navi_hosp_spec.zip", args.force_download)
            cl_i = ensure_download(navi_urls["clinic_info"], work_dir / "navi_clinic_info.zip", args.force_download)
            cl_s = ensure_download(navi_urls["clinic_spec"], work_dir / "navi_clinic_spec.zip", args.force_download)
            navi_records = parse_navi_zips(hp_i, hp_s, cl_i, cl_s)
            print(f"  医療情報ネット 堺市施設: {len(navi_records)}件 ({navi_urls.get('as_of', '')})")
        except Exception as e:
            print(f"  警告: 医療情報ネットの取得に失敗しました（近畿厚生局のみで続行）: {e}")

    # Build Navi lookup indexes (by tel, by normalized name + ward)
    navi_by_tel: dict[str, dict[str, Any]] = {}
    navi_by_name_ward: dict[tuple[str, str], dict[str, Any]] = {}
    for nr in navi_records:
        t = norm_tel(nr.get("tel", ""))
        if t:
            navi_by_tel[t] = nr
        w = extract_ward(nr.get("address", ""))
        for nm in (nr.get("name", ""), nr.get("short_name", "")):
            nk = norm_match_key(nm)
            if nk:
                navi_by_name_ward[(nk, w)] = nr

    # 3. Build Osaka Prefecture designation lookup by code
    osaka_by_code: dict[str, list[tuple[str, str]]] = {}
    for tag, info in (osaka_cfg.get("designations") or {}).items():
        lbl = info.get("label", tag)
        for fac in info.get("facilities") or []:
            code = str(fac.get("code", "")).zfill(7)
            osaka_by_code.setdefault(code, []).append((tag, lbl))

    # 4. Merge all sources & geocode
    print("[3/5] 近畿厚生局・医療情報ネット・大阪府指定を突合・ジオコーディング中...")
    facilities: list[dict[str, Any]] = []
    navi_matched = 0
    gsi_called = 0
    fallback_centroids = 0

    for rec in all_kinki:
        code = rec["code"]
        ward = rec["ward"]
        is_hospital = rec["kind_raw"] in ("病院", "地域支援", "特定機能") or rec["total_beds"] >= 20
        if is_hospital:
            f_type = "病院"
        elif rec["total_beds"] > 0:
            f_type = "有床診療所"
        else:
            f_type = "診療所"

        # Match MHLW Navi record
        nr = navi_by_name_ward.get((norm_match_key(rec["name"]), ward))
        if not nr and rec["tel"]:
            cand = navi_by_tel.get(norm_tel(rec["tel"]))
            if cand and extract_ward(cand.get("address", "")) == ward:
                nr = cand
        if nr:
            navi_matched += 1

        # Expand & standardize departments
        departments, dept_groups = expand_and_group_departments(
            rec["dept_tokens"], nr["departments"] if nr else [], dept_cfg
        )

        # Classify Kinki Bureau facility standards
        std_rows = stds_by_code.get(code, [])
        std_tags, std_labels, dialysis_stds, highlight_stds, start_dates = classify_standards(is_hospital, std_rows)

        tags: set[str] = set(std_tags)
        labels: list[str] = []

        def add_label(lbl: str) -> None:
            if lbl and lbl not in labels:
                labels.append(lbl)

        # Add Osaka Prefecture designations first (higher display priority)
        for o_tag, o_lbl in osaka_by_code.get(code, []):
            if o_tag in ("pediatric_core", "pediatric_regional"):
                tags.add("pediatric")
                tags.add(o_tag)
            elif o_tag in ("cancer_national", "cancer_pref"):
                tags.add("cancer")
                tags.add(o_tag)
            else:
                tags.add(o_tag)
            add_label(o_lbl)

        # Infer regional_support / advanced_treatment from Kinki kind_raw if newly designated
        if rec["kind_raw"] == "地域支援" and "regional_support" not in tags:
            tags.add("regional_support")
            add_label("地域医療支援病院")
        if rec["kind_raw"] == "特定機能" and "advanced_treatment" not in tags:
            tags.add("advanced_treatment")
            add_label("特定機能病院")

        # Add base facility type tags
        if is_hospital:
            tags.add("hospital")
            if any("精神" in p for p in rec["bed_parts"]) and not any("一般" in p for p in rec["bed_parts"]):
                tags.add("psych_hospital")
                add_label("精神科病院")
        else:
            tags.add("clinic")
            if f_type == "有床診療所":
                tags.add("clinic_with_beds")
                add_label(f"有床診療所（{'／'.join(rec['bed_parts'])}）")

        for sl in std_labels:
            add_label(sl)

        if not is_hospital:
            if f_type == "有床診療所" or bool(
                tags & {"dialysis", "home_support_clinic", "chiiki_houkatsu_clinic", "ped_primary_clinic", "non_emerg_coop"}
            ):
                tags.add("major_clinic")
            else:
                tags.add("general_clinic")

        # Resolve coordinates (priority: verified cache -> Navi coords inside ward -> GSI API -> ward centroid)
        lat: float | None = None
        lng: float | None = None
        geo_source = ""

        cached = geo_cache.get(code)
        if cached and cached.get("lat") and cached.get("lng") and (
            cached.get("source") == "verified_seed" or norm_str(cached.get("address", "")) == norm_str(rec["address"])
        ):
            lat, lng = float(cached["lat"]), float(cached["lng"])
            geo_source = cached.get("source", "cache")

        if lat is None and nr and nr.get("lat") and nr.get("lng"):
            nlat, nlng = float(nr["lat"]), float(nr["lng"])
            if point_in_ward(nlat, nlng, ward, polygons):
                lat, lng = nlat, nlng
                geo_source = "mhlw_navi"
                geo_cache[code] = {
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "address": rec["address"],
                    "source": geo_source,
                }

        if lat is None and not args.skip_geocode:
            gsi_res = geocode_gsi(rec["address"], ward, polygons)
            gsi_called += 1
            if gsi_called % 25 == 0:
                print(f"  GSI geocoded {gsi_called} addresses...")
            if gsi_res:
                lat, lng, title = gsi_res
                geo_source = "gsi_api"
                geo_cache[code] = {
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "address": rec["address"],
                    "geo_title": title,
                    "source": geo_source,
                }
            time.sleep(0.08)

        if lat is None:
            # Final fallback to Navi even if near border, or ward centroid
            if nr and nr.get("lat") and nr.get("lng") and point_in_sakai(float(nr["lat"]), float(nr["lng"]), polygons):
                lat, lng = float(nr["lat"]), float(nr["lng"])
                geo_source = "mhlw_navi_border"
            else:
                lat, lng = WARD_CENTROIDS.get(ward, (34.5733, 135.4830))
                geo_source = "ward_centroid_fallback"
                fallback_centroids += 1

        tier = compute_tier(f_type, tags)
        facilities.append(
            {
                "code": code,
                "name": rec["name"],
                "zip": rec["zip"],
                "address": rec["address"],
                "ward": ward,
                "tel": rec["tel"],
                "type": f_type,
                "status": rec["status"],
                "beds": "／".join(rec["bed_parts"]),
                "total_beds": rec["total_beds"],
                "departments": departments,
                "dept_groups": dept_groups,
                "tags": sorted(tags),
                "labels": labels,
                "dialysis_stds": dialysis_stds,
                "highlight_stds": highlight_stds,
                "start_dates": start_dates,
                "website": nr["website"] if nr and nr.get("website") else "",
                "closed_days": nr["closed_days"] if nr and nr.get("closed_days") else [],
                "doctors_ft": rec["doctors_ft"],
                "doctors_pt": rec["doctors_pt"],
                "tier": tier,
                "lat": round(lat, 6),
                "lng": round(lng, 6),
                "geo_source": geo_source,
            }
        )

    # Sort cleanly: Hospitals first (by ward order & bed count desc), then clinics (by ward order & name)
    ward_idx = {w: i for i, w in enumerate(WARDS)}
    facilities.sort(
        key=lambda f: (
            0 if f["type"] == "病院" else (1 if f["type"] == "有床診療所" else 2),
            ward_idx.get(f["ward"], 99),
            -f["total_beds"],
            f["name"],
        )
    )

    # Persist updated geocode cache
    geo_cache_path.write_text(json.dumps(geo_cache, ensure_ascii=False, indent=2), encoding="utf-8")

    # 5. Compute summary metadata
    print("[4/5] 集計メタデータを作成中...")
    now_jst = datetime.now(JST)
    hosp_cnt = sum(1 for f in facilities if f["type"] == "病院")
    bed_clinic_cnt = sum(1 for f in facilities if f["type"] == "有床診療所")
    clinic_cnt = sum(1 for f in facilities if f["type"] == "診療所")
    active_cnt = sum(1 for f in facilities if f["status"] == "現存")
    suspended_cnt = len(facilities) - active_cnt

    ward_summary = {}
    for w in WARDS:
        wf = [f for f in facilities if f["ward"] == w]
        ward_summary[w] = {
            "total": len(wf),
            "hospitals": sum(1 for f in wf if f["type"] == "病院"),
            "clinics_with_beds": sum(1 for f in wf if f["type"] == "有床診療所"),
            "clinics": sum(1 for f in wf if f["type"] != "病院"),
            "emergency_general": sum(1 for f in wf if "emergency_general" in f["tags"]),
            "dialysis": sum(1 for f in wf if "dialysis" in f["tags"]),
            "home_support_clinic": sum(1 for f in wf if "home_support_clinic" in f["tags"]),
        }

    dept_group_counts: dict[str, int] = {}
    for f in facilities:
        for dg in f["dept_groups"]:
            dept_group_counts[dg] = dept_group_counts.get(dg, 0) + 1

    meta = {
        "versionLabel": kinki_as_of or now_jst.strftime("%Y年%m月現在"),
        "updatedAt": now_jst.strftime("%Y-%m-%d"),
        "updatedAtIso": now_jst.isoformat(timespec="seconds"),
        "sourceNote": f"近畿厚生局 全医科一覧・施設基準（{kinki_as_of}）＋医療情報ネット（{navi_urls.get('as_of', '')}）＋大阪府公式指定一覧",
        "counts": {
            "total": len(facilities),
            "active": active_cnt,
            "suspended": suspended_cnt,
            "hospitals": hosp_cnt,
            "clinicsWithBeds": bed_clinic_cnt,
            "clinicsNoBeds": clinic_cnt,
            "clinicsTotal": bed_clinic_cnt + clinic_cnt,
            "naviMatched": navi_matched,
            "fallbackCentroids": fallback_centroids,
        },
        "wardSummary": ward_summary,
        "deptGroupCounts": dept_group_counts,
        "sources": {
            "kinkiListPage": KINKI_LIST_PAGE,
            "kinkiStdPage": KINKI_STD_PAGE,
            "mhlwNaviPage": MHLW_NAVI_PAGE,
            "osakaSources": osaka_cfg.get("sources", {}),
        },
    }

    (DATA_DIR / "sakai_facilities.json").write_text(
        json.dumps(facilities, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DATA_DIR / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    print("[5/5] 完了!")
    print(f"  全医科施設: {len(facilities)}件（病院 {hosp_cnt}・有床診 {bed_clinic_cnt}・無床診 {clinic_cnt}／うち休止 {suspended_cnt}）")
    print(f"  医療情報ネット突合: {navi_matched}件 / GSI API呼出: {gsi_called}件 / 区中心フォールバック: {fallback_centroids}件")


if __name__ == "__main__":
    main()
