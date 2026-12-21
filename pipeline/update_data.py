#!/usr/bin/env python3
"""
堺市 医療機関マップ 公式データ自動更新パイプライン v3

以下の公式データソースを自動取得・突合・ジオコーディング・検証し、
public/data/sakai_facilities.json, metadata.json, standards_catalog.json, history.json を生成します。

1. 近畿厚生局 コード内容別医療機関一覧表（医科・医科併設 Excel） -> 堺市内全医科医療機関・病床・診療科・稼働/休止
2. 近畿厚生局 届出受理医療機関名簿（施設基準・医科 Excel） -> 全675施設基準（透析・在宅・オンライン診療・時間外・病棟等）
3. 厚生労働省 医療情報ネット（ナビイ）オープンデータ（病院・診療所 CSV） -> 正式診療科目名・診療時間（土曜午後/日祝/夜間）・座標・HP
4. 厚生労働省 病床機能報告（地域別の病床機能等の見える化 Excel） -> 4機能別病床数（高度急性期/急性期/回復期/慢性期）・救急車受入・手術・分娩
5. 厚生労働省 外来機能報告（年間値 Excel） -> 初診・紹介/逆紹介率・CT/MRI台数
6. 堺市 区域別年齢別人口統計表（公式XLS） -> 7区別総人口・年齢3区分・75歳以上人口・高齢化率
7. 大阪府公式指定マスタ（config/osaka_designations.yaml） -> 救急告示・災害拠点・地域医療支援・がん拠点・紹介受診重点・周産期・小児・認知症等
8. 月次差分履歴ログ（public/data/history.json） -> 新規開業・休止/再開・廃止・移転・病床変更の自動蓄積
"""

from __future__ import annotations

import argparse
import csv
import io
import json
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
import xlrd
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = REPO_ROOT / "config"
PIPELINE_DIR = REPO_ROOT / "pipeline"
DATA_DIR = REPO_ROOT / "public" / "data"

KINKI_LIST_PAGE = "https://kouseikyoku.mhlw.go.jp/kinki/tyousa/shinkishitei.html"
KINKI_STD_PAGE = "https://kouseikyoku.mhlw.go.jp/kinki/gyomu/gyomu/hoken_kikan/shitei_jokyo_00004.html"
MHLW_NAVI_PAGE = "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/iryou/newpage_43373.html"
MHLW_VISION_PAGE = "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000080850_00014.html"
MHLW_OUTPATIENT_INDEX = "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000095525_00013.html"
SAKAI_POP_XLS = "https://www.city.sakai.lg.jp/shisei/tokei/nenreibetsu/zensikunenrei.files/SPSR0702.xls"
GSI_SEARCH_URL = "https://msearch.gsi.go.jp/address-search/AddressSearch?q="

USER_AGENT = "SakaiMedicalMapPipeline/3.0 (+https://github.com/hellonewworld-2026/sakai-medical-map)"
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


def to_int(val: Any) -> int | None:
    if val is None:
        return None
    s = norm_str(str(val)).replace(",", "")
    if not s or s in ("-", "*", "－", "―", "未報告"):
        return None
    try:
        return int(round(float(s)))
    except ValueError:
        return None


def to_float(val: Any) -> float | None:
    if val is None:
        return None
    s = norm_str(str(val)).replace(",", "").replace("%", "")
    if not s or s in ("-", "*", "－", "―", "未報告"):
        return None
    try:
        return round(float(s), 1)
    except ValueError:
        return None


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


def discover_bfr_and_outpatient_urls() -> dict[str, str]:
    out = {"bfr_viz3": "", "bfr_year": "令和7年度", "outpatient_annual": "", "outpatient_year": "令和7年度"}
    try:
        v_html = http_get(MHLW_VISION_PAGE, timeout=30).decode("utf-8", errors="ignore")
        m_viz = re.search(r'href=["\']([^"\']+\.xlsx)["\'][^>]*>[^<]*③構想区域の医療機関', v_html, re.S)
        if m_viz:
            out["bfr_viz3"] = urllib.parse.urljoin(MHLW_VISION_PAGE, m_viz.group(1))
        m_yr = re.search(r"地域別の病床機能等の見える化[（(](令和[0-9０-９]+年度)[）)]", v_html)
        if m_yr:
            out["bfr_year"] = norm_str(m_yr.group(1))
    except Exception:
        pass

    try:
        o_html = http_get(MHLW_OUTPATIENT_INDEX, timeout=30).decode("utf-8", errors="ignore")
        # Pick the latest 令和N年度外来機能報告の結果 link
        matches = re.findall(r'href=["\']([^"\']*open_data[^"\']*\.html)["\'][^>]*>([^<]*外来機能報告[^<]*)<', o_html)
        if matches:
            latest_href, latest_txt = matches[-1]
            m_yr = re.search(r"令和[0-9０-９]+年度", latest_txt)
            if m_yr:
                out["outpatient_year"] = norm_str(m_yr.group(0))
            page_url = urllib.parse.urljoin(MHLW_OUTPATIENT_INDEX, latest_href)
            p_html = http_get(page_url, timeout=30).decode("utf-8", errors="ignore")
            m_ann = re.search(r'href=["\']([^"\']+\.xlsx)["\'][^>]*>[^<]*報告様式[１1][（(]年間[）)]', p_html, re.S)
            if m_ann:
                out["outpatient_annual"] = urllib.parse.urljoin(page_url, m_ann.group(1))
    except Exception:
        pass
    return out


def ensure_download(url: str, dest: Path, force: bool = False) -> Path:
    if dest.exists() and not force:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"  Downloading {url} -> {dest.name}")
    dest.write_bytes(http_get(url, timeout=120))
    return dest


# ---------- Parsers ----------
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

    m_bed = re.match(r"^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?\s+([\d,]+)$", tn)
    if m_bed:
        label = _normalize_bed_label(tn)
        cnt = int(m_bed.group(2).replace(",", ""))
        cur["bed_parts"].append(f"{label} {cnt}")
        cur["total_beds"] += cnt
        cur["pending_bed_label"] = ""
        return

    if re.match(r"^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?$", tn):
        cur["pending_bed_label"] = _normalize_bed_label(tn)
        return

    if cur.get("pending_bed_label") and re.match(r"^[\d,]+$", tn):
        cnt = int(tn.replace(",", ""))
        cur["bed_parts"].append(f"{cur['pending_bed_label']} {cnt}")
        cur["total_beds"] += cnt
        cur["pending_bed_label"] = ""
        return

    cur["pending_bed_label"] = ""
    if re.match(r"^(令和|平成|昭和|令|平|昭)\s*\d+", tn):
        return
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


def _parse_hhmm(val: str) -> int | None:
    s = norm_str(val)
    m = re.match(r"^(\d{1,2}):(\d{2})", s)
    if not m:
        return None
    return int(m.group(1)) * 60 + int(m.group(2))


def _fmt_hhmm(mins: int) -> str:
    return f"{mins // 60}:{mins % 60:02d}"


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
                    if (row.get("祝日に休診") or "").strip() == "1":
                        closed.append("祝")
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
                        "sat_am": False,
                        "sat_pm": False,
                        "sun_hol": False,
                        "night": False,
                        "weekday_min_start": None,
                        "weekday_max_end": None,
                        "sat_min_start": None,
                        "sat_max_end": None,
                    }

    for zp in (hosp_spec_zip, clinic_spec_zip):
        if not zp.exists():
            continue
        with zipfile.ZipFile(zp) as zf:
            with zf.open(zf.namelist()[0]) as cf:
                reader = csv.DictReader(io.TextIOWrapper(cf, encoding="utf-8-sig"))
                for row in reader:
                    fid = (row.get("ID") or "").strip()
                    rec = sakai_by_id.get(fid)
                    if not rec:
                        continue
                    dept = (row.get("診療科目名") or "").strip()
                    if dept and dept not in rec["departments"]:
                        rec["departments"].append(dept)

                    # Weekday hours (Mon-Fri)
                    for d in ("月", "火", "水", "木", "金"):
                        st = _parse_hhmm(row.get(f"{d}_診療開始時間") or row.get(f"{d}_外来受付開始時間") or "")
                        en = _parse_hhmm(row.get(f"{d}_診療終了時間") or row.get(f"{d}_外来受付終了時間") or "")
                        if st is not None:
                            if rec["weekday_min_start"] is None or st < rec["weekday_min_start"]:
                                rec["weekday_min_start"] = st
                        if en is not None:
                            if rec["weekday_max_end"] is None or en > rec["weekday_max_end"]:
                                rec["weekday_max_end"] = en
                            if en >= 18 * 60:
                                rec["night"] = True

                    # Saturday hours
                    sat_st = _parse_hhmm(row.get("土_診療開始時間") or row.get("土_外来受付開始時間") or "")
                    sat_en = _parse_hhmm(row.get("土_診療終了時間") or row.get("土_外来受付終了時間") or "")
                    if sat_st is not None or sat_en is not None:
                        rec["sat_am"] = True
                        if sat_st is not None and (rec["sat_min_start"] is None or sat_st < rec["sat_min_start"]):
                            rec["sat_min_start"] = sat_st
                        if sat_en is not None and (rec["sat_max_end"] is None or sat_en > rec["sat_max_end"]):
                            rec["sat_max_end"] = sat_en
                        if (sat_en is not None and sat_en >= 13 * 60 + 30) or (sat_st is not None and sat_st >= 13 * 60):
                            rec["sat_pm"] = True

                    # Sunday / Holiday hours
                    for d in ("日", "祝"):
                        st = _parse_hhmm(row.get(f"{d}_診療開始時間") or row.get(f"{d}_外来受付開始時間") or "")
                        en = _parse_hhmm(row.get(f"{d}_診療終了時間") or row.get(f"{d}_外来受付終了時間") or "")
                        if st is not None or en is not None:
                            rec["sun_hol"] = True

    for rec in sakai_by_id.values():
        parts = []
        if rec["weekday_min_start"] is not None and rec["weekday_max_end"] is not None:
            parts.append(f"平日 {_fmt_hhmm(rec['weekday_min_start'])}〜{_fmt_hhmm(rec['weekday_max_end'])}")
        if rec["sat_min_start"] is not None and rec["sat_max_end"] is not None:
            parts.append(f"土 {_fmt_hhmm(rec['sat_min_start'])}〜{_fmt_hhmm(rec['sat_max_end'])}")
        if rec["sun_hol"]:
            parts.append("日祝診療あり")
        rec["hours_summary"] = " ／ ".join(parts)

    return list(sakai_by_id.values())


# ---------- Sakai City Population Parser (SPSR0702.xls) ----------
def parse_sakai_population_xls(xls_path: Path) -> dict[str, Any]:
    wb = xlrd.open_workbook(str(xls_path))
    sh = wb.sheet_by_index(0)

    as_of = ""
    for c in range(sh.ncols):
        v = str(sh.cell_value(0, c) or "").strip()
        if "現在" in v:
            as_of = norm_str(v)
            break

    wards_data: dict[str, dict[str, Any]] = {}

    def parse_block(header_row: int, end_row: int) -> None:
        ward_cols: list[tuple[str, int]] = []
        for c in range(1, sh.ncols):
            v = str(sh.cell_value(header_row, c) or "").strip()
            if v.endswith("区域"):
                w = v.replace("区域", "区")
                if w in WARDS:
                    ward_cols.append((w, c))
        for w, col in ward_cols:
            age_0_14 = 0
            age_15_64 = 0
            age_65_plus = 0
            age_75_plus = 0
            total = 0
            for r in range(header_row + 2, end_row):
                a_raw = sh.cell_value(r, 0)
                a_str = str(a_raw).strip()
                if a_str in ("合計", "総数"):
                    total = int(round(float(sh.cell_value(r, col) or 0)))
                    break
                try:
                    age = int(float(a_raw))
                except (ValueError, TypeError):
                    if "100" in a_str or "以上" in a_str:
                        age = 100
                    else:
                        continue
                val = int(round(float(sh.cell_value(r, col) or 0)))
                if age <= 14:
                    age_0_14 += val
                elif age <= 64:
                    age_15_64 += val
                else:
                    age_65_plus += val
                    if age >= 75:
                        age_75_plus += val
            if total == 0:
                total = age_0_14 + age_15_64 + age_65_plus
            wards_data[w] = {
                "total": total,
                "age_0_14": age_0_14,
                "age_15_64": age_15_64,
                "age_65_plus": age_65_plus,
                "age_75_plus": age_75_plus,
                "aging_rate": round(age_65_plus / total * 100, 1) if total else 0.0,
                "late_elderly_rate": round(age_75_plus / total * 100, 1) if total else 0.0,
            }

    # Find all block header rows containing '区域'
    header_rows = []
    for r in range(sh.nrows):
        if any("区域" in str(sh.cell_value(r, c) or "") for c in range(1, sh.ncols)):
            header_rows.append(r)
    for idx, hr in enumerate(header_rows):
        er = header_rows[idx + 1] if idx + 1 < len(header_rows) else sh.nrows
        parse_block(hr, er)

    city_total = sum(v["total"] for v in wards_data.values())
    city_0_14 = sum(v["age_0_14"] for v in wards_data.values())
    city_15_64 = sum(v["age_15_64"] for v in wards_data.values())
    city_65 = sum(v["age_65_plus"] for v in wards_data.values())
    city_75 = sum(v["age_75_plus"] for v in wards_data.values())

    return {
        "asOf": as_of or "令和8年10月末現在",
        "sourceUrl": "https://www.city.sakai.lg.jp/shisei/tokei/nenreibetsu/zensikunenrei.html",
        "cityTotal": {
            "total": city_total,
            "age_0_14": city_0_14,
            "age_15_64": city_15_64,
            "age_65_plus": city_65,
            "age_75_plus": city_75,
            "aging_rate": round(city_65 / city_total * 100, 1) if city_total else 0.0,
            "late_elderly_rate": round(city_75 / city_total * 100, 1) if city_total else 0.0,
        },
        "wards": wards_data,
    }


# ---------- MHLW Bed Function Report (viz3) Parser ----------
def parse_bfr_viz3(xlsx_path: Path, fiscal_year: str) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    by_name: dict[str, dict[str, Any]] = {}
    region_summary: dict[str, Any] = {"fiscalYear": fiscal_year}

    # Scan Sakai sheet + Minami-Kawachi sheet (for Kindai Hospital which relocated to Sakai in Nov 2025)
    target_sheets = [s for s in wb.sheetnames if "堺" in s or "南河内" in s]
    for sname in target_sheets:
        ws = wb[sname]
        is_sakai = "堺" in sname
        for r_idx, row in enumerate(ws.iter_rows(values_only=True), 1):
            if is_sakai and r_idx == 7:
                region_summary["reported"] = {
                    "total": to_int(row[8]) or 0,
                    "highly_acute": to_int(row[9]) or 0,
                    "acute": to_int(row[10]) or 0,
                    "recovery": to_int(row[11]) or 0,
                    "chronic": to_int(row[12]) or 0,
                    "inactive": to_int(row[13]) or 0,
                }
            elif is_sakai and r_idx == 8:
                region_summary["needed2025"] = {
                    "total": to_int(row[8]) or 0,
                    "highly_acute": to_int(row[9]) or 0,
                    "acute": to_int(row[10]) or 0,
                    "recovery": to_int(row[11]) or 0,
                    "chronic": to_int(row[12]) or 0,
                }
                for cell in row[24:34]:
                    cs = str(cell or "")
                    if "流出" in cs:
                        region_summary["outflowNote"] = cs
                    if "流入" in cs:
                        region_summary["inflowNote"] = cs
            elif r_idx >= 14:
                rank = to_int(row[0])
                name = str(row[1] or "").strip()
                if rank is None or not name:
                    continue
                nk = norm_match_key(name)
                if not is_sakai and "近畿大学" not in name:
                    continue
                by_name[nk] = {
                    "year": fiscal_year,
                    "total": to_int(row[8]) or 0,
                    "highly_acute": to_int(row[9]) or 0,
                    "acute": to_int(row[10]) or 0,
                    "recovery": to_int(row[11]) or 0,
                    "chronic": to_int(row[12]) or 0,
                    "inactive": to_int(row[13]) or 0,
                    "ambulance": to_int(row[22]),
                    "general_anesthesia": to_int(row[23]),
                    "deliveries": to_int(row[24]),
                    "surgeries": to_int(row[25]),
                }
    wb.close()
    return by_name, region_summary


# ---------- MHLW Outpatient Function Report (Annual) Parser ----------
def parse_outpatient_annual(xlsx_path: Path, fiscal_year: str) -> dict[str, dict[str, Any]]:
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    ws = wb.active
    by_code: dict[str, dict[str, Any]] = {}
    by_name: dict[str, dict[str, Any]] = {}

    for r_idx, row in enumerate(ws.iter_rows(values_only=True), 1):
        if r_idx <= 6:
            continue
        pref = str(row[3] or "").strip()
        if pref != "27":
            continue
        area = str(row[5] or "")
        city = str(row[9] or "")
        name = str(row[2] or "").strip()
        if "堺" not in area and "堺" not in city and "近畿大学" not in name:
            continue

        code10 = norm_str(str(row[10] or "")).replace("-", "")
        code7 = code10[-7:] if len(code10) >= 7 else ""
        ct_cnt = sum((to_int(row[i]) or 0) for i in (91, 92, 93) if len(row) > i)
        mri_cnt = sum((to_int(row[i]) or 0) for i in (95, 96, 97) if len(row) > i)
        rec = {
            "year": fiscal_year,
            "first_visits": to_int(row[56]) if len(row) > 56 else None,
            "referrals": to_int(row[57]) if len(row) > 57 else None,
            "reverse_referrals": to_int(row[58]) if len(row) > 58 else None,
            "referral_rate": to_float(row[59]) if len(row) > 59 else None,
            "reverse_referral_rate": to_float(row[60]) if len(row) > 60 else None,
            "ct_count": ct_cnt,
            "mri_count": mri_cnt,
            "ambulance": to_int(row[113]) if len(row) > 113 else None,
        }
        if code7:
            by_code[code7] = rec
        if name:
            by_name[norm_match_key(name)] = rec
    wb.close()
    return {"by_code": by_code, "by_name": by_name}


# ---------- Department Expansion & Grouping ----------
def expand_and_group_departments(
    kinki_tokens: list[str], navi_depts: list[str], dept_cfg: dict[str, Any]
) -> tuple[list[str], list[str]]:
    abbr = dept_cfg.get("abbreviations", {})
    groups_cfg = dept_cfg.get("groups", [])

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

    group_keys: list[str] = []
    for g in groups_cfg:
        key = g["key"]
        kws = g.get("keywords", [])
        excludes = g.get("exclude_if_only", [])
        matched = False
        for d in expanded:
            if any(ex in d for ex in excludes):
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
    "時間外対応体制加算",
    "情報通信機器を用いた診療に係る基準",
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
    if any("情報通信機器を用いた診療に係る基準" in s for s in std_names):
        tags.add("online_care")
    if any("時間外対応体制加算" in s for s in std_names):
        tags.add("after_hours")
    if any("機能強化加算" in s for s in std_names):
        tags.add("enhanced_primary")

    return tags, labels, dialysis_stds, highlight_stds, start_dates


# ---------- Geocoding ----------
def geocode_gsi(address: str, ward: str, polygons: dict) -> tuple[float, float, str] | None:
    clean = norm_str(address)
    if not clean.startswith("大阪府"):
        clean = "大阪府" + clean

    candidates = [clean]
    m1 = re.match(r"^(.*?[0-9]+(?:番地?|号|-[0-9]+)+)", clean)
    if m1 and m1.group(1) != clean:
        candidates.append(m1.group(1))
    if " " in clean:
        candidates.append(clean.split(" ")[0])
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
            for item in data:
                coords = item.get("geometry", {}).get("coordinates")
                if not coords or len(coords) < 2:
                    continue
                lng, lat = float(coords[0]), float(coords[1])
                if point_in_ward(lat, lng, ward, polygons):
                    return lat, lng, item.get("properties", {}).get("title", q)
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
    if "emergency_primary_center" in tags:
        return "emergency_primary_center"
    if f_type == "病院":
        return "other_hospital"
    if "dialysis" in tags:
        return "dialysis_clinic"
    if f_type == "有床診療所" or "major_clinic" in tags:
        return "major_clinic"
    return "general_clinic"


# ---------- Monthly Diff History ----------
def update_monthly_history(
    prev_facilities: list[dict[str, Any]],
    next_facilities: list[dict[str, Any]],
    version_label: str,
    updated_at: str,
) -> dict[str, Any]:
    hist_path = DATA_DIR / "history.json"
    history: dict[str, Any] = (
        json.loads(hist_path.read_text(encoding="utf-8")) if hist_path.exists() else {"snapshots": []}
    )
    snapshots: list[dict[str, Any]] = history.get("snapshots", [])

    prev_map = {f["code"]: f for f in prev_facilities}
    next_map = {f["code"]: f for f in next_facilities}

    added = []
    removed = []
    status_changed = []
    moved = []
    beds_changed = []

    if prev_map:
        for code, nf in next_map.items():
            pf = prev_map.get(code)
            if not pf:
                added.append({"code": code, "name": nf["name"], "ward": nf["ward"], "type": nf["type"]})
            else:
                if pf.get("status") != nf.get("status"):
                    status_changed.append(
                        {
                            "code": code,
                            "name": nf["name"],
                            "ward": nf["ward"],
                            "from": pf.get("status", "現存"),
                            "to": nf.get("status", "現存"),
                        }
                    )
                if norm_str(pf.get("address", "")) != norm_str(nf.get("address", "")):
                    moved.append(
                        {
                            "code": code,
                            "name": nf["name"],
                            "ward": nf["ward"],
                            "from": pf.get("address", ""),
                            "to": nf.get("address", ""),
                        }
                    )
                if (pf.get("total_beds") or 0) != (nf.get("total_beds") or 0):
                    beds_changed.append(
                        {
                            "code": code,
                            "name": nf["name"],
                            "ward": nf["ward"],
                            "from": pf.get("total_beds") or 0,
                            "to": nf.get("total_beds") or 0,
                        }
                    )
        for code, pf in prev_map.items():
            if code not in next_map:
                removed.append({"code": code, "name": pf["name"], "ward": pf["ward"], "type": pf["type"]})

    entry = {
        "versionLabel": version_label,
        "updatedAt": updated_at,
        "totals": {
            "total": len(next_facilities),
            "active": sum(1 for f in next_facilities if f["status"] != "休止"),
            "suspended": sum(1 for f in next_facilities if f["status"] == "休止"),
            "hospitals": sum(1 for f in next_facilities if f["type"] == "病院"),
            "clinics": sum(1 for f in next_facilities if f["type"] != "病院"),
            "totalBeds": sum(f["total_beds"] for f in next_facilities),
        },
        "diff": {
            "added": added,
            "removed": removed,
            "statusChanged": status_changed,
            "moved": moved,
            "bedsChanged": beds_changed,
        },
    }

    # Replace same versionLabel snapshot if re-run on same month (preserve meaningful diff if already recorded)
    existing_idx = next((i for i, s in enumerate(snapshots) if s.get("versionLabel") == version_label), None)
    if existing_idx is not None:
        has_new_diff = any(len(v) > 0 for v in entry["diff"].values())
        if has_new_diff or not any(len(v) > 0 for v in snapshots[existing_idx].get("diff", {}).values()):
            snapshots[existing_idx] = entry
        else:
            snapshots[existing_idx]["totals"] = entry["totals"]
            snapshots[existing_idx]["updatedAt"] = updated_at
    else:
        snapshots.append(entry)

    # Keep latest 36 months
    history["snapshots"] = snapshots[-36:]
    hist_path.write_text(json.dumps(history, ensure_ascii=False, indent=2), encoding="utf-8")
    return history


def main() -> None:
    parser = argparse.ArgumentParser(description="堺市 医療機関マップ データ自動更新パイプライン v3")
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

    # Load previous facilities for monthly diff log
    prev_fac_path = DATA_DIR / "sakai_facilities.json"
    prev_facilities: list[dict[str, Any]] = (
        json.loads(prev_fac_path.read_text(encoding="utf-8")) if prev_fac_path.exists() else []
    )

    osaka_cfg = yaml.safe_load((CONFIG_DIR / "osaka_designations.yaml").read_text(encoding="utf-8"))
    dept_cfg = yaml.safe_load((CONFIG_DIR / "department_map.yaml").read_text(encoding="utf-8"))
    polygons = load_ward_polygons()

    geo_cache_path = PIPELINE_DIR / "geocode_cache.json"
    geo_cache: dict[str, dict[str, Any]] = (
        json.loads(geo_cache_path.read_text(encoding="utf-8")) if geo_cache_path.exists() else {}
    )

    # 1. Fetch & parse Kinki Bureau files
    print("[1/7] 近畿厚生局 医科データ（全体一覧・施設基準）を取得・解析中...")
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
    # Build global sorted standards catalog (frequency desc) for compact std_ids lookup
    std_freq: dict[str, int] = {}
    for rows in stds_by_code.values():
        for r in rows:
            std_freq[r["name"]] = std_freq.get(r["name"], 0) + 1
    standards_catalog = [name for name, _ in sorted(std_freq.items(), key=lambda kv: (-kv[1], kv[0]))]
    std_to_id = {name: i for i, name in enumerate(standards_catalog)}
    print(f"  堺市内 医科医療機関: {len(all_kinki)}件 / 施設基準届出あり: {len(stds_by_code)}件 / ユニーク基準: {len(standards_catalog)}種")

    # 2. Fetch & parse MHLW Navi open data (departments + hours + coordinates + website)
    navi_records: list[dict[str, Any]] = []
    navi_urls: dict[str, str] = {}
    if not args.skip_navi:
        print("[2/7] 厚生労働省 医療情報ネット（ナビイ）オープンデータを取得・解析中...")
        try:
            navi_urls = discover_navi_urls()
            hp_i = ensure_download(navi_urls["hospital_info"], work_dir / "navi_hosp_info.zip", args.force_download)
            hp_s = ensure_download(navi_urls["hospital_spec"], work_dir / "navi_hosp_spec.zip", args.force_download)
            cl_i = ensure_download(navi_urls["clinic_info"], work_dir / "navi_clinic_info.zip", args.force_download)
            cl_s = ensure_download(navi_urls["clinic_spec"], work_dir / "navi_clinic_spec.zip", args.force_download)
            navi_records = parse_navi_zips(hp_i, hp_s, cl_i, cl_s)
            print(f"  医療情報ネット 堺市施設: {len(navi_records)}件 ({navi_urls.get('as_of', '')})")
        except Exception as e:
            print(f"  警告: 医療情報ネットの取得に失敗しました: {e}")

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

    # 3. Fetch & parse Sakai City Population (SPSR0702.xls)
    print("[3/7] 堺市 区域別年齢別人口統計表（公式XLS）を取得・解析中...")
    population_data: dict[str, Any] = {}
    try:
        pop_xls = ensure_download(SAKAI_POP_XLS, work_dir / "SPSR0702.xls", args.force_download)
        population_data = parse_sakai_population_xls(pop_xls)
        print(f"  堺市総人口: {population_data['cityTotal']['total']:,}人 ({population_data['asOf']})")
    except Exception as e:
        print(f"  警告: 堺市人口データの取得に失敗しました: {e}")

    # 4. Fetch & parse MHLW Bed Function Report & Outpatient Function Report
    print("[4/7] 厚労省 病床機能報告・外来機能報告オープンデータを取得・解析中...")
    bfr_by_name: dict[str, dict[str, Any]] = {}
    bfr_summary: dict[str, Any] = {}
    outpatient_data: dict[str, Any] = {"by_code": {}, "by_name": {}}
    report_urls = discover_bfr_and_outpatient_urls()
    try:
        if report_urls.get("bfr_viz3"):
            bfr_xlsx = ensure_download(report_urls["bfr_viz3"], work_dir / "bfr_r07_viz3.xlsx", args.force_download)
            bfr_by_name, bfr_summary = parse_bfr_viz3(bfr_xlsx, report_urls["bfr_year"])
            print(f"  病床機能報告({report_urls['bfr_year']}): {len(bfr_by_name)}施設取得")
    except Exception as e:
        print(f"  警告: 病床機能報告の取得に失敗しました: {e}")

    try:
        if report_urls.get("outpatient_annual"):
            op_xlsx = ensure_download(report_urls["outpatient_annual"], work_dir / "gairai_r07_annual.xlsx", args.force_download)
            outpatient_data = parse_outpatient_annual(op_xlsx, report_urls["outpatient_year"])
            print(f"  外来機能報告({report_urls['outpatient_year']}): {len(outpatient_data['by_code'])}施設取得")
    except Exception as e:
        print(f"  警告: 外来機能報告の取得に失敗しました: {e}")

    # 5. Merge all sources & geocode
    print("[5/7] 全公式データを突合・ジオコーディング中...")
    osaka_by_code: dict[str, list[tuple[str, str]]] = {}
    for tag, info in (osaka_cfg.get("designations") or {}).items():
        lbl = info.get("label", tag)
        for fac in info.get("facilities") or []:
            code = str(fac.get("code", "")).zfill(7)
            osaka_by_code.setdefault(code, []).append((tag, lbl))

    facilities: list[dict[str, Any]] = []
    navi_matched = 0
    bfr_matched = 0
    op_matched = 0
    gsi_called = 0
    fallback_centroids = 0

    for rec in all_kinki:
        code = rec["code"]
        ward = rec["ward"]
        nk = norm_match_key(rec["name"])
        is_hospital = rec["kind_raw"] in ("病院", "地域支援", "特定機能") or rec["total_beds"] >= 20
        if is_hospital:
            f_type = "病院"
        elif rec["total_beds"] > 0:
            f_type = "有床診療所"
        else:
            f_type = "診療所"

        nr = navi_by_name_ward.get((nk, ward))
        if not nr:
            # Try matching last whitespace-separated token (e.g. "社会医療法人清恵会 清恵会病院" -> "清恵会病院")
            parts = re.split(r"[\s　]+", rec["name"].strip())
            if len(parts) >= 2:
                nr = navi_by_name_ward.get((norm_match_key(parts[-1]), ward))
        if not nr and rec["tel"]:
            cand = navi_by_tel.get(norm_tel(rec["tel"]))
            if cand and extract_ward(cand.get("address", "")) == ward:
                nr = cand
        if nr:
            navi_matched += 1

        departments, dept_groups = expand_and_group_departments(
            rec["dept_tokens"], nr["departments"] if nr else [], dept_cfg
        )

        std_rows = stds_by_code.get(code, [])
        std_tags, std_labels, dialysis_stds, highlight_stds, start_dates = classify_standards(is_hospital, std_rows)
        std_ids = sorted({std_to_id[s["name"]] for s in std_rows if s["name"] in std_to_id})

        tags: set[str] = set(std_tags)
        labels: list[str] = []

        def add_label(lbl: str) -> None:
            if lbl and lbl not in labels:
                labels.append(lbl)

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

        if rec["kind_raw"] == "地域支援" and "regional_support" not in tags:
            tags.add("regional_support")
            add_label("地域医療支援病院")
        if rec["kind_raw"] == "特定機能" and "advanced_treatment" not in tags:
            tags.add("advanced_treatment")
            add_label("特定機能病院")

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
                tags & {"dialysis", "home_support_clinic", "chiiki_houkatsu_clinic", "ped_primary_clinic", "non_emerg_coop", "emergency_primary_center"}
            ):
                tags.add("major_clinic")
            else:
                tags.add("general_clinic")

        # Schedule flags from MHLW Navi
        hours_flags: list[str] = []
        hours_summary = ""
        closed_days_override: list[str] | None = None
        if nr:
            if nr.get("sat_am"):
                hours_flags.append("sat_am")
            if nr.get("sat_pm"):
                hours_flags.append("sat_pm")
            if nr.get("sun_hol"):
                hours_flags.append("sun_hol")
            if nr.get("night"):
                hours_flags.append("night")
            hours_summary = nr.get("hours_summary", "")

        # Official Sakai City Emergency Primary Centers (night/holiday specialized)
        if code == "6300559":
            hours_flags = ["night", "sat_pm", "sun_hol"]
            hours_summary = "小児科（中学生以下）｜受付: 平日20:30〜翌4:30 ／ 土17:30〜翌4:30 ／ 日祝9:30〜11:30・12:45〜16:30・17:30〜翌4:30"
            closed_days_override = []
        elif code == "0116068":
            hours_flags = ["night", "sat_pm", "sun_hol"]
            hours_summary = "内科（高校生以上）｜受付: 土17:30〜20:30 ／ 日祝9:30〜11:30・12:45〜16:30・17:30〜20:30（平日休診）"
            closed_days_override = ["月", "火", "水", "木", "金"]

        # Match Bed Function Report (4-function beds + clinical activity)
        bfr = bfr_by_name.get(nk)
        if not bfr and is_hospital:
            # Partial fallback for names with corporate prefix differences
            for b_key, b_val in bfr_by_name.items():
                if len(nk) >= 4 and (nk in b_key or b_key in nk):
                    bfr = b_val
                    break
        if bfr:
            bfr_matched += 1
            if bfr.get("highly_acute", 0) > 0:
                tags.add("bfr_highly_acute")
            if bfr.get("acute", 0) > 0:
                tags.add("bfr_acute")
            if bfr.get("recovery", 0) > 0:
                tags.add("bfr_recovery")
            if bfr.get("chronic", 0) > 0:
                tags.add("bfr_chronic")

        # Match Outpatient Function Report
        op = outpatient_data["by_code"].get(code) or outpatient_data["by_name"].get(nk)
        if op:
            op_matched += 1

        # Resolve coordinates
        # Priority: 1. MHLW Navi official building-level coords (most accurate; avoids GSI cho-centroid drift)
        #           2. Cached coords (matching address or verified_seed)
        #           3. GSI AddressSearch API
        #           4. Ward centroid fallback
        lat: float | None = None
        lng: float | None = None
        geo_source = ""

        if nr and nr.get("lat") and nr.get("lng"):
            nlat, nlng = float(nr["lat"]), float(nr["lng"])
            if point_in_ward(nlat, nlng, ward, polygons):
                lat, lng = nlat, nlng
                geo_source = "mhlw_navi"
                geo_cache[code] = {"lat": round(lat, 6), "lng": round(lng, 6), "address": rec["address"], "source": geo_source}
            elif point_in_sakai(nlat, nlng, polygons):
                lat, lng = nlat, nlng
                geo_source = "mhlw_navi_border"
                geo_cache[code] = {"lat": round(lat, 6), "lng": round(lng, 6), "address": rec["address"], "source": geo_source}

        if lat is None:
            cached = geo_cache.get(code)
            if cached and cached.get("lat") and cached.get("lng") and (
                cached.get("source") == "verified_seed" or norm_str(cached.get("address", "")) == norm_str(rec["address"])
            ):
                lat, lng = float(cached["lat"]), float(cached["lng"])
                geo_source = cached.get("source", "cache")

        if lat is None and not args.skip_geocode:
            gsi_res = geocode_gsi(rec["address"], ward, polygons)
            gsi_called += 1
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
            lat, lng = WARD_CENTROIDS.get(ward, (34.5733, 135.4830))
            geo_source = "ward_centroid_fallback"
            fallback_centroids += 1

        tier = compute_tier(f_type, tags)
        item: dict[str, Any] = {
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
            "std_ids": std_ids,
            "start_dates": start_dates,
            "website": nr["website"] if nr and nr.get("website") else "",
            "closed_days": closed_days_override if closed_days_override is not None else (nr["closed_days"] if nr and nr.get("closed_days") else []),
            "hours_flags": hours_flags,
            "hours_summary": hours_summary,
            "doctors_ft": rec["doctors_ft"],
            "doctors_pt": rec["doctors_pt"],
            "tier": tier,
            "lat": round(lat, 6),
            "lng": round(lng, 6),
            "geo_source": geo_source,
        }
        if bfr:
            item["bed_func"] = bfr
        if op:
            item["outpatient"] = op
        facilities.append(item)

    ward_idx = {w: i for i, w in enumerate(WARDS)}
    facilities.sort(
        key=lambda f: (
            0 if f["type"] == "病院" else (1 if f["type"] == "有床診療所" else 2),
            ward_idx.get(f["ward"], 99),
            -f["total_beds"],
            f["name"],
        )
    )

    geo_cache_path.write_text(json.dumps(geo_cache, ensure_ascii=False, indent=2), encoding="utf-8")

    # 5.5 Enrich with Policy Databases (Hazard BCP, DPC MDC, IPSS 2040, Community Care, School Districts)
    print("[6/8] 医療政策DB（ハザード判定・DPC実績・2040年将来推計・薬局/歯科/訪問看護・通学校区）を統合中...")
    from enrich_policy_data import (
        assess_facility_hazards,
        attach_dpc_data,
        build_community_care_data,
        fetch_ipss_future_population,
    )
    from school_districts import SAKAI_SCHOOL_INDEX_URL, attach_school_districts
    from build_school_polygons import reconcile_and_build_school_polygons

    raw_dir = Path("/tmp/sakai_pipeline_raw")
    hazard_counts = assess_facility_hazards(facilities, raw_dir)
    dpc_matched = attach_dpc_data(facilities, raw_dir)
    future_pop = fetch_ipss_future_population(raw_dir)
    community_items, community_summary = build_community_care_data(
        KINKI_LIST_PAGE, KINKI_STD_PAGE, raw_dir, PIPELINE_DIR / "community_geocode_cache.json"
    )
    school_district_meta = attach_school_districts(facilities, work_dir, args.force_download)
    poly_stats = reconcile_and_build_school_polygons(
        facilities, school_district_meta, work_dir, DATA_DIR, args.force_download
    )
    print(
        f"  ハザード該当: 洪水 {hazard_counts['flood']} / 津波 {hazard_counts['tsunami']} / 土砂 {hazard_counts['landslide']}件"
    )
    print(
        f"  DPC突合: {dpc_matched}病院 / 地域包括ケア: 薬局 {community_summary['total']['pharmacy']}・歯科 {community_summary['total']['dental']}・訪問看護 {community_summary['total']['visiting_nurse']}件"
    )
    print(
        f"  通学校区付与: {school_district_meta['matchedFacilities']}/{len(facilities)}施設"
        f"（小学校 {school_district_meta['elementaryCountTotal']}区・中学校 {school_district_meta['juniorHighCountTotal']}区／"
        f"公式更新日: {school_district_meta['asOf']}／ポリゴン整合: 小 {poly_stats['elContained']}/{len(facilities)}・中 {poly_stats['jhContained']}/{len(facilities)}, GSI補正 {poly_stats['gsiCoordFixes']}件, 境界調整 {poly_stats['elBoundaryAdjusted']}/{poly_stats['jhBoundaryAdjusted']}件）"
    )

    # 6. Build metadata & update monthly diff history
    print("[7/8] メタデータ・施設基準カタログ・地域包括ケア・月次差分履歴を書き出し中...")
    now_jst = datetime.now(JST)
    version_label = kinki_as_of or now_jst.strftime("%Y年%m月現在")
    updated_at = now_jst.strftime("%Y-%m-%d")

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
        "versionLabel": version_label,
        "updatedAt": updated_at,
        "updatedAtIso": now_jst.isoformat(timespec="seconds"),
        "sourceNote": f"近畿厚生局（{version_label}）＋医療情報ネット（{navi_urls.get('as_of', '')}）＋病床/外来機能報告（{report_urls.get('bfr_year', '')}）＋DPC実績＋社人研2040推計＋堺市人口（{population_data.get('asOf', '')}）＋堺市通学区域（{school_district_meta.get('asOf', '')}）＋大阪府指定",
        "counts": {
            "total": len(facilities),
            "active": active_cnt,
            "suspended": suspended_cnt,
            "hospitals": hosp_cnt,
            "clinicsWithBeds": bed_clinic_cnt,
            "clinicsNoBeds": clinic_cnt,
            "clinicsTotal": bed_clinic_cnt + clinic_cnt,
            "naviMatched": navi_matched,
            "bfrMatched": bfr_matched,
            "outpatientMatched": op_matched,
            "dpcMatched": dpc_matched,
            "schoolDistrictMatched": school_district_meta["matchedFacilities"],
            "hazardFlood": hazard_counts["flood"],
            "hazardTsunami": hazard_counts["tsunami"],
            "hazardLandslide": hazard_counts["landslide"],
            "onlineCare": sum(1 for f in facilities if "online_care" in f["tags"]),
            "nightCare": sum(1 for f in facilities if "night" in f["hours_flags"]),
            "satPmCare": sum(1 for f in facilities if "sat_pm" in f["hours_flags"]),
            "sunHolCare": sum(1 for f in facilities if "sun_hol" in f["hours_flags"]),
            "fallbackCentroids": fallback_centroids,
        },
        "wardSummary": ward_summary,
        "deptGroupCounts": dept_group_counts,
        "population": population_data,
        "futurePopulation": future_pop,
        "bfrSummary": bfr_summary,
        "communityCareSummary": community_summary,
        "schoolDistricts": school_district_meta,
        "sources": {
            "kinkiListPage": KINKI_LIST_PAGE,
            "kinkiStdPage": KINKI_STD_PAGE,
            "mhlwNaviPage": MHLW_NAVI_PAGE,
            "mhlwVisionPage": MHLW_VISION_PAGE,
            "mhlwOutpatientPage": MHLW_OUTPATIENT_INDEX,
            "mhlwDpcPage": "https://www.mhlw.go.jp/stf/shingi2/newpage_00137.html",
            "mhlwKaigoPage": "https://www.mhlw.go.jp/stf/kaigo-kouhyou_opendata.html",
            "ipssFuturePopPage": "https://www.ipss.go.jp/pp-shicyoson/j/shicyoson23/3kekka/Municipalities.asp",
            "sakaiPopPage": "https://www.city.sakai.lg.jp/shisei/tokei/nenreibetsu/zensikunenrei.html",
            "sakaiSchoolDistrictPage": SAKAI_SCHOOL_INDEX_URL,
            "osakaSources": osaka_cfg.get("sources", {}),
        },
    }

    (DATA_DIR / "sakai_facilities.json").write_text(
        json.dumps(facilities, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DATA_DIR / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "standards_catalog.json").write_text(
        json.dumps(standards_catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DATA_DIR / "community_care.json").write_text(
        json.dumps(community_items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    update_monthly_history(prev_facilities, facilities, version_label, updated_at)

    print("[8/8] 完了!")
    print(f"  全医科施設: {len(facilities)}件（病院 {hosp_cnt}・有床診 {bed_clinic_cnt}・無床診 {clinic_cnt}／休止 {suspended_cnt}）")
    print(
        f"  突合実績: 医療情報ネット {navi_matched}件 / 病床機能報告 {bfr_matched}件 / 外来機能報告 {op_matched}件 / DPC {dpc_matched}病院 / オンライン診療 {meta['counts']['onlineCare']}件"
    )
    print(
        f"  診療時間: 夜間(18時以降) {meta['counts']['nightCare']}件 / 土曜午後 {meta['counts']['satPmCare']}件 / 日祝 {meta['counts']['sunHolCare']}件"
    )


if __name__ == "__main__":
    main()
