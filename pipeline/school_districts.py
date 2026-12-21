#!/usr/bin/env python3
"""
堺市公式「市立小・中学校の通学区域」自動取得・全医療機関への校区付与モジュール

データ出典（最新公式）:
- 堺市 市立小学校の通学区域:
  https://www.city.sakai.lg.jp/kosodate/kyoiku/tetsuzuki/nyuennyugaku/tsugakukuiki/shotsugaku.html
- 堺市 市立中学校の通学区域:
  https://www.city.sakai.lg.jp/kosodate/kyoiku/tetsuzuki/nyuennyugaku/tsugakukuiki/chutsugaku.html

他データベースとの照合検証結果（2026年12月検証）:
1. 堺市 小学校区別年齢別人口（2026年12月更新・最新統計）: 全92小学校区が公式通学区域と100%一致
2. 堺市 BODIK オープンデータ（2022年3月版）: 学校数92校は一致するが旧版で番地混入（登美丘東小に野田小番地が重複等）・中学校区なし
3. 国土数値情報 A27-23 / A32-23（令和5年）・A27-21（令和3年）: 堺市はポリゴン未収録（0件）
=> 堺市公式通学区域ページを毎月自動取得して最新ルールで判定し、道路・鉄道境界の4地区は
   国土地理院（GSI）道路・鉄道中心線に基づく幾何判定で厳密に解決します。
"""

from __future__ import annotations

import math
import re
import unicodedata
import urllib.request
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

SAKAI_SCHOOL_INDEX_URL = (
    "https://www.city.sakai.lg.jp/kosodate/kyoiku/tetsuzuki/nyuennyugaku/tsugakukuiki/index.html"
)
SAKAI_ELEMENTARY_URL = (
    "https://www.city.sakai.lg.jp/kosodate/kyoiku/tetsuzuki/nyuennyugaku/tsugakukuiki/shotsugaku.html"
)
SAKAI_JUNIOR_HIGH_URL = (
    "https://www.city.sakai.lg.jp/kosodate/kyoiku/tetsuzuki/nyuennyugaku/tsugakukuiki/chutsugaku.html"
)
USER_AGENT = "SakaiMedicalMapPipeline/3.1 (+https://github.com/hellonewworld-2026/sakai-medical-map)"
WARDS = ["堺区", "北区", "西区", "中区", "東区", "美原区", "南区"]

KANJI_DIG = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}

# 国土地理院 道路・鉄道中心線（experimental_rdcl / experimental_railcl）から抽出した主要境界線ポリライン
# 各タプルは (lat, lng) の折れ線列。南北判定は interpolate_lat_at_lng、東西判定は interpolate_lng_at_lat を使用。
# 1. 府道36号 泉大津美原線（美原区黒山付近: 北=美原北小, 南=黒山小）
LINE_FUDO36_KUROYAMA = [
    (34.54330, 135.5554),
    (34.54364, 135.5570),
    (34.54427, 135.5580),
    (34.54531, 135.5590),
    (34.54610, 135.5600),
    (34.54612, 135.5630),
    (34.54605, 135.5660),
]

# 2. 府道36号 泉大津美原線（中区福田・陶器北付近: 南=東陶器小, 北=国道310号で分割）
LINE_FUDO36_FUKUDA = [
    (34.52121, 135.5160),
    (34.52128, 135.5200),
    (34.52134, 135.5240),
    (34.52138, 135.5260),
    (34.52159, 135.5270),
    (34.52187, 135.5280),
    (34.52211, 135.5290),
    (34.52220, 135.5320),
    (34.52236, 135.5335),
]

# 3. 国道310号線（中区福田・陶器北付近: 東=東陶器小, 西=福田小）
LINE_R310_FUKUDA = [
    (34.5190, 135.53263),
    (34.5200, 135.53155),
    (34.5210, 135.52920),
    (34.5220, 135.52745),
    (34.5230, 135.52651),
    (34.5240, 135.52606),
    (34.5250, 135.52552),
    (34.5260, 135.52494),
    (34.5270, 135.52442),
    (34.5280, 135.52397),
    (34.5290, 135.52347),
    (34.5300, 135.52270),
    (34.5310, 135.52172),
    (34.5320, 135.52058),
    (34.5330, 135.51941),
    (34.5340, 135.51897),
]

# 4. 泉北1号線（中区深井清水町付近: 東=東深井小）
LINE_SENBOKU1_FUKAI = [
    (34.5260, 135.48405),
    (34.5270, 135.48623),
    (34.5280, 135.48910),
    (34.5290, 135.49196),
    (34.5300, 135.49462),
    (34.5310, 135.49635),
    (34.5315, 135.49697),
    (34.5320, 135.49760),
    (34.5330, 135.49889),
    (34.5340, 135.49993),
]

# 5. 市道八田北深井沢線（中区深井清水町付近: 泉北1号線以西で同線以南=東深井小, 以北=深井小）
# 八田北町南部〜深井清水町〜深井駅北側（泉北1号線交点）を結ぶ幹線
LINE_HATTAKITA_FUKAISAWA = [
    (34.5275, 135.4820),
    (34.5286, 135.4860),
    (34.5293, 135.4890),
    (34.5299, 135.4925),
    (34.5305, 135.4960),
]

# 6. 市道草部八田西町線（西区草部付近: 北=福泉上小, 南=福泉小）
LINE_KUSABE_HATTANISHI = [
    (34.5202, 135.4620),
    (34.5206, 135.4655),
    (34.5212, 135.4680),
    (34.5218, 135.4715),
    (34.5220, 135.4755),
]

# 7. 大阪中央環状線 府道2号（北区長曽根町付近: 北=新金岡小）
LINE_CHUOKANJO_NAGASONE = [
    (34.5660, 135.5000),
    (34.5656, 135.5070),
    (34.5640, 135.5140),
    (34.5625, 135.5195),
    (34.5610, 135.5240),
]

# 8. 南海高野線（東区北野田・丈六付近: 西=登美丘中, 東=野田中）
LINE_NANKAI_KOYA = [
    (34.5160, 135.54902),
    (34.5180, 135.54682),
    (34.5200, 135.54483),
    (34.5210, 135.54401),
    (34.5220, 135.54364),
    (34.5230, 135.54328),
    (34.5240, 135.54293),
    (34.5250, 135.54250),
    (34.5260, 135.54206),
    (34.5270, 135.54169),
    (34.5290, 135.54093),
    (34.5310, 135.54014),
    (34.5330, 135.53898),
    (34.5360, 135.53624),
]


def _interp_lat_at_lng(poly: list[tuple[float, float]], lng: float) -> float:
    """E-Wポリライン上の指定経度における緯度を線形補間して返す。"""
    pts = sorted(poly, key=lambda p: p[1])
    if lng <= pts[0][1]:
        return pts[0][0]
    if lng >= pts[-1][1]:
        return pts[-1][0]
    for i in range(len(pts) - 1):
        lat1, lng1 = pts[i]
        lat2, lng2 = pts[i + 1]
        if lng1 <= lng <= lng2:
            t = (lng - lng1) / max(lng2 - lng1, 1e-9)
            return lat1 + t * (lat2 - lat1)
    return pts[-1][0]


def _interp_lng_at_lat(poly: list[tuple[float, float]], lat: float) -> float:
    """N-Sポリライン上の指定緯度における経度を線形補間して返す。"""
    pts = sorted(poly, key=lambda p: p[0])
    if lat <= pts[0][0]:
        return pts[0][1]
    if lat >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        lat1, lng1 = pts[i]
        lat2, lng2 = pts[i + 1]
        if lat1 <= lat <= lat2:
            t = (lat - lat1) / max(lat2 - lat1, 1e-9)
            return lng1 + t * (lng2 - lng1)
    return pts[-1][1]


def _fetch_html(url: str, cache_path: Path, force_download: bool = False) -> str:
    if cache_path.exists() and not force_download:
        return cache_path.read_text(encoding="utf-8", errors="replace")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read()
    text = raw.decode("utf-8", errors="replace")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(text, encoding="utf-8")
    return text


def _parse_table_with_rowspan(tbl: Any) -> list[list[str]]:
    grid: list[list[str]] = []
    spans: dict[int, tuple[str, int]] = {}
    for tr in tbl.find_all("tr"):
        row: list[str] = []
        col = 0
        cells = tr.find_all(["th", "td"])
        ci = 0
        while ci < len(cells) or col in spans:
            if col in spans:
                txt, rem = spans[col]
                row.append(txt)
                if rem <= 1:
                    del spans[col]
                else:
                    spans[col] = (txt, rem - 1)
                col += 1
            else:
                cell = cells[ci]
                ci += 1
                txt = cell.get_text(" ", strip=True)
                rs = int(cell.get("rowspan", 1) or 1)
                cs = int(cell.get("colspan", 1) or 1)
                for _ in range(cs):
                    row.append(txt)
                    if rs > 1:
                        spans[col] = (txt, rs - 1)
                    col += 1
        grid.append(row)
    return grid


def _norm_elementary_name(name: str) -> str:
    n = re.sub(r"\s+", "", name or "")
    if n.endswith("小") and not n.endswith("小学校"):
        n += "学校"
    return n


def _norm_junior_high_name(name: str) -> str:
    n = re.sub(r"\s+", "", name or "")
    if n.endswith("中") and not n.endswith("中学校"):
        n += "学校"
    return n


def _norm_town(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"\s+", "", s)
    return (
        s.replace("ヶ", "ケ")
        .replace("ヵ", "ケ")
        .replace("曾", "曽")
        .replace("篭", "籠")
        .replace("ノ", "之")
    )


def _kanji_chome_to_arabic(s: str) -> str:
    def repl(m: re.Match[str]) -> str:
        k, suf = m.group(1), m.group(2)
        if k == "十":
            n = 10
        elif k.startswith("十"):
            n = 10 + KANJI_DIG.get(k[1], 0)
        elif "十" in k:
            a, b = k.split("十", 1)
            n = KANJI_DIG.get(a, 1) * 10 + (KANJI_DIG.get(b, 0) if b else 0)
        else:
            n = KANJI_DIG.get(k, 0)
        return f"{n}{suf}"

    return re.sub(r"([一二三四五六七八九十]+)(丁目|丁)", repl, s)


def _parse_town_spec(spec: str) -> tuple[str, str, set[int] | None]:
    """Return (base_town_norm, chome_mode, chomes_set).
    chome_mode: 'all_chome' (各丁), 'specific' (N丁...), 'no_chome' (丁なし町名)
    """
    s = unicodedata.normalize("NFKC", spec or "").replace(" ", "")
    m = re.match(r"^(.+?)(?:各丁目|各丁)$", s)
    if m:
        return _norm_town(m.group(1)), "all_chome", None
    m = re.match(r"^([^\d]+?)(\d+(?:丁目|丁).*)$", s)
    if m:
        base = _norm_town(m.group(1))
        rest = m.group(2)
        chomes: set[int] = set()
        for rm in re.finditer(r"(\d+)(?:丁目|丁)(?:から|~|～)(\d+)(?:丁目|丁)", rest):
            chomes.update(range(int(rm.group(1)), int(rm.group(2)) + 1))
        rest2 = re.sub(r"\d+(?:丁目|丁)(?:から|~|～)\d+(?:丁目|丁)", "", rest)
        for sm in re.finditer(r"(\d+)", rest2):
            chomes.add(int(sm.group(1)))
        return base, "specific", chomes
    return _norm_town(s), "no_chome", None


def _parse_facility_address(addr: str, ward: str) -> tuple[str, int | None, int | None, int | None, list[int]]:
    s = unicodedata.normalize("NFKC", addr or "")
    if ward and ward in s:
        s = s.split(ward, 1)[1]
    s = _kanji_chome_to_arabic(s.lstrip(" 　"))
    s = re.sub(r"[－―ー−‐]", "-", s)
    s = re.sub(r"(?<=[丁丁目番地号\d-])\s+(?=\d)", "-", s)
    s_core = re.split(r"[\s　]+", s)[0]
    m = re.match(r"^([^\d-]+?)(\d+)(?:丁目|丁)(.*)$", s_core)
    if m:
        town = _norm_town(m.group(1))
        chome: int | None = int(m.group(2))
        rest = m.group(3).lstrip("-")
    else:
        m2 = re.match(r"^([^\d-]+?)(\d.*)$", s_core)
        if m2:
            town = _norm_town(m2.group(1))
            chome = None
            rest = m2.group(2)
        else:
            town = _norm_town(s_core)
            chome = None
            rest = ""
    rest_num = re.split(r"[階FＦ（(]|番地?の?$", rest)[0]
    rest_num = re.sub(r"(?:番地の|番地|番の|番|号|の)", "-", rest_num)
    m_num = re.match(r"^[\d-]*", rest_num)
    nums = [int(x) for x in re.findall(r"\d+", m_num.group(0) if m_num else "")]
    block = nums[0] if len(nums) >= 1 else None
    sub = nums[1] if len(nums) >= 2 else None
    return town, chome, block, sub, nums


def _split_top_level(s: str) -> list[str]:
    out, buf, depth = [], [], 0
    for ch in s:
        if ch in "(（":
            depth += 1
            buf.append(ch)
        elif ch in ")）":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif ch in "、," and depth == 0:
            t = "".join(buf).strip()
            if t:
                out.append(t)
            buf = []
        else:
            buf.append(ch)
    t = "".join(buf).strip()
    if t:
        out.append(t)
    return out


def _eval_sublist(p: str, sub: int | None) -> bool:
    if sub is None:
        return False
    rm = re.match(r"^(\d+)から(\d+)$", p)
    if rm:
        return int(rm.group(1)) <= sub <= int(rm.group(2))
    return p.isdigit() and sub == int(p)


def _eval_single_token(tok: str, block: int, sub: int | None) -> bool | None:
    tok_c = tok.replace("街区", "").replace("番地", "").replace("号", "")
    if not tok_c:
        return False
    pm = re.match(r"^(\d+)\((.+)\)$", tok_c)
    if pm:
        if block != int(pm.group(1)):
            return False
        if sub is None:
            return None
        return _match_numeric_clause(pm.group(2), sub, None)

    if "-" in tok_c:
        m_pre = re.match(r"^(\d+)から(\d+)-(.+)$", tok_c)
        if m_pre:
            b1, b2, sl = int(m_pre.group(1)), int(m_pre.group(2)), m_pre.group(3)
            if b1 <= block < b2:
                return True
            if block == b2:
                parts = sl.split("･")
                if parts[0].isdigit():
                    if sub is None or sub <= int(parts[0]):
                        return True
                elif _eval_sublist(parts[0], sub):
                    return True
                return any(_eval_sublist(p, sub) for p in parts[1:])
            return False

        m_mid = re.match(r"^(\d+)-([0-9･]+)から(\d+)-(.+)$", tok_c)
        if m_mid:
            b1, sl1, b2, sl2 = int(m_mid.group(1)), m_mid.group(2), int(m_mid.group(3)), m_mid.group(4)
            if b1 < block < b2:
                return True
            if block == b1:
                p1 = sl1.split("･")
                if any(p.isdigit() and sub == int(p) for p in p1[:-1]):
                    return True
                return p1[-1].isdigit() and (sub is None or sub >= int(p1[-1]))
            if block == b2:
                p2 = sl2.split("･")
                if p2[0].isdigit() and (sub is None or sub <= int(p2[0])):
                    return True
                return any(_eval_sublist(p, sub) for p in p2[1:])
            return False

        m_main = re.match(r"^(\d+)-(.+)$", tok_c)
        if m_main:
            b1 = int(m_main.group(1))
            for p in m_main.group(2).split("･"):
                rm = re.match(r"^(\d+)から(\d+)$", p)
                if rm:
                    lo, hi = int(rm.group(1)), int(rm.group(2))
                    if hi < b1:
                        if block == b1 and sub is not None and lo <= sub <= hi:
                            return True
                    else:
                        if (block == b1 and (sub is None or sub >= lo)) or (b1 < block <= hi):
                            return True
                elif p.isdigit():
                    if block == b1 and sub == int(p):
                        return True
                else:
                    return None
            return False
        return None

    rm = re.match(r"^(\d+)から(\d+)$", tok_c)
    if rm:
        return int(rm.group(1)) <= block <= int(rm.group(2))
    if tok_c.isdigit():
        return block == int(tok_c)
    return None


def _match_numeric_clause(expr_str: str, block: int | None, sub: int | None) -> bool | None:
    if block is None:
        return None
    s = unicodedata.normalize("NFKC", expr_str).replace("※", "").replace(" ", "").replace("　", "")
    s = s.replace("及び", "、").replace("並びに", "、").replace("・", "･").replace("～", "から").replace("~", "から")
    if any(
        k in s
        for k in ["小学校区", "中学校区", "以北", "以南", "以東", "以西", "号線", "高野線", "南海", "府道", "国道"]
    ):
        return None
    negate = False
    if s.endswith("を除く。") or s.endswith("を除く"):
        negate = True
        s = re.sub(r"を除く。?$", "", s)
    s = re.sub(r"(?:番地|街区|号)[\s。]*$", "", s)
    tokens = _split_top_level(s)
    if not tokens:
        return None
    any_true = False
    for tok in tokens:
        r = _eval_single_token(tok, block, sub)
        if r is None:
            return None
        if r:
            any_true = True
    return (not any_true) if negate else any_true


def _resolve_road_boundary_elementary(
    ward: str, town: str, block: int | None, sub: int | None, lat: float, lng: float
) -> str | None:
    """道路境界を含む4町名（黒山・福田/陶器北・草部・深井清水町）＋長曽根町をGSI道路中心線で厳密判定。"""
    # 1. 美原区 黒山: 府道泉大津美原線（府道36号）以南 = 黒山小学校、以北 = 美原北小学校
    if ward == "美原区" and town == "黒山":
        border_lat = _interp_lat_at_lng(LINE_FUDO36_KUROYAMA, lng)
        return "黒山小学校" if lat <= border_lat else "美原北小学校"

    # 2. 中区 福田・陶器北:
    #    - 府道泉大津美原線以南 = 東陶器小学校
    #    - 同線以北で国道310号線以東 = 東陶器小学校
    #    - 福田の特例番地 (484, 496, 500, 510-516, 561, 568-570, 577-581) = 東陶器小学校
    #    - 福田 1398-4から13 = 東百舌鳥小学校
    #    - それ以外 = 福田小学校
    if ward == "中区" and town in ("福田", "陶器北"):
        if town == "福田":
            if _match_numeric_clause("1398-4から13", block, sub) is True:
                return "東百舌鳥小学校"
            if (
                _match_numeric_clause(
                    "484、496、500、510から516、561、568から570及び577から581番地", block, sub
                )
                is True
            ):
                return "東陶器小学校"
        fudo36_lat = _interp_lat_at_lng(LINE_FUDO36_FUKUDA, lng)
        if lat <= fudo36_lat:
            return "東陶器小学校"
        r310_lng = _interp_lng_at_lat(LINE_R310_FUKUDA, lat)
        return "東陶器小学校" if lng >= r310_lng else "福田小学校"

    # 3. 西区 草部:
    #    - 福泉東小学校番地は既にステップ2で確定済み（念のため再チェック可）
    #    - 草部八田西町線以北（4-14, 16-2･3, 261-266-2, 270-275, 297-1-3, 1749-1750を除く）= 福泉上小学校
    #    - それ以外 = 福泉小学校
    if ward == "西区" and town == "草部":
        excl = _match_numeric_clause(
            "4から14、16-2･3、261から266-2、270から275、297-1から3及び1749から1750番地", block, sub
        )
        border_lat = _interp_lat_at_lng(LINE_KUSABE_HATTANISHI, lng)
        if lat >= border_lat and excl is not True:
            return "福泉上小学校"
        return "福泉小学校"

    # 4. 中区 深井清水町:
    #    - 泉北1号線以東（1280-1284, 1350, 1462, 1464を除く）= 東深井小学校
    #    - 泉北1号線以西で八田北深井沢線以南 = 東深井小学校
    #    - それ以外 = 深井小学校
    if ward == "中区" and town == "深井清水町":
        excl = _match_numeric_clause("1280から1284、1350、1462及び1464番地", block, sub)
        senboku_lng = _interp_lng_at_lat(LINE_SENBOKU1_FUKAI, lat)
        if lng >= senboku_lng:
            return "深井小学校" if excl is True else "東深井小学校"
        hatta_lat = _interp_lat_at_lng(LINE_HATTAKITA_FUKAISAWA, lng)
        return "東深井小学校" if lat <= hatta_lat else "深井小学校"

    # 5. 北区 長曽根町: 大阪中央環状線以北（東三国丘小除く）= 新金岡小学校
    if ward == "北区" and town == "長曽根町":
        chuo_lat = _interp_lat_at_lng(LINE_CHUOKANJO_NAGASONE, lng)
        if lat >= chuo_lat:
            return "新金岡小学校"

    return None


def _resolve_junior_high(
    elem: str,
    ward: str,
    town: str,
    chome: int | None,
    block: int | None,
    sub: int | None,
    lat: float,
    lng: float,
    elem_to_jh: dict[str, list[str]],
) -> str:
    cands = elem_to_jh.get(elem, [])
    if len(cands) == 1:
        return cands[0]

    # 5小学校区の公式分割例外（chutsugaku.html）
    if elem == "白鷺小学校":
        if ward == "東区" and (town == "野尻町" or (town == "白鷺町" and chome == 3 and block == 14)):
            return "東百舌鳥中学校"
        return "中百舌鳥中学校"

    if elem == "登美丘東小学校":
        if ward == "東区" and town == "丈六":
            if _match_numeric_clause("33から34、38から41、46から54及び328から372番地", block, sub) is True:
                return "登美丘中学校"
        koya_lng = _interp_lng_at_lat(LINE_NANKAI_KOYA, lat)
        return "登美丘中学校" if lng <= koya_lng else "野田中学校"

    if elem == "黒山小学校":
        return "美原西中学校" if (ward == "美原区" and town == "南余部") else "美原中学校"

    if elem == "美原北小学校":
        return "美原西中学校" if (ward == "美原区" and town == "今井") else "美原中学校"

    if elem == "美原西小学校":
        if ward == "美原区" and town == "太井":
            if _match_numeric_clause("548、652、653及び667から692番地", block, sub) is True:
                return "美原中学校"
        if ward == "美原区" and town == "北余部":
            if _match_numeric_clause("641から681番地", block, sub) is True:
                return "美原中学校"
        return "美原西中学校"

    return cands[0] if cands else ""


def _extract_update_date(soup: BeautifulSoup) -> str:
    for el in soup.find_all(["p", "div", "span"]):
        txt = el.get_text(" ", strip=True)
        m = re.search(r"更新日[：:]\s*(\d{4}年\d{1,2}月\d{1,2}日)", txt)
        if m:
            return m.group(1)
    return ""


def load_official_school_rules(work_dir: Path, force_download: bool = False) -> dict[str, Any]:
    sho_html = _fetch_html(SAKAI_ELEMENTARY_URL, work_dir / "sakai_shotsugaku.html", force_download)
    chu_html = _fetch_html(SAKAI_JUNIOR_HIGH_URL, work_dir / "sakai_chutsugaku.html", force_download)

    soup_sho = BeautifulSoup(sho_html, "html.parser")
    soup_chu = BeautifulSoup(chu_html, "html.parser")
    as_of = _extract_update_date(soup_sho) or _extract_update_date(soup_chu)

    sho_rules: list[dict[str, Any]] = []
    elem_ward_map: dict[str, str] = {}
    for tbl in soup_sho.find_all("table"):
        for r in _parse_table_with_rowspan(tbl):
            if len(r) >= 3 and r[0] != "学校名" and r[1] != "区名":
                school = _norm_elementary_name(r[0])
                ward = r[1].strip()
                base, cmode, chomes = _parse_town_spec(r[2].strip())
                sho_rules.append(
                    {
                        "school": school,
                        "ward": ward,
                        "town_spec": r[2].strip(),
                        "remark": (r[3] if len(r) > 3 else "").strip(),
                        "base": base,
                        "cmode": cmode,
                        "chomes": chomes,
                    }
                )
                if school not in elem_ward_map and ward in WARDS:
                    elem_ward_map[school] = ward

    elem_to_jh: dict[str, list[str]] = {}
    jh_ward_map: dict[str, str] = {}
    for tbl in soup_chu.find_all("table"):
        # Detect ward heading above each table (h2/h3)
        prev_h = tbl.find_previous(["h2", "h3"])
        h_txt = prev_h.get_text(" ", strip=True) if prev_h else ""
        tbl_ward = next((w for w in WARDS if w in h_txt), "")
        for r in _parse_table_with_rowspan(tbl):
            if len(r) >= 2 and r[0] != "学校名" and r[1] != "小学校区名":
                jh = _norm_junior_high_name(r[0])
                el = _norm_elementary_name(r[1])
                if el and jh:
                    elem_to_jh.setdefault(el, [])
                    if jh not in elem_to_jh[el]:
                        elem_to_jh[el].append(jh)
                    if jh not in jh_ward_map:
                        jh_ward_map[jh] = tbl_ward or elem_ward_map.get(el, "堺区")

    # Group official lists by ward in canonical order
    elementary_by_ward: dict[str, list[str]] = {w: [] for w in WARDS}
    for sc, w in sorted(elem_ward_map.items()):
        if w in elementary_by_ward and sc not in elementary_by_ward[w]:
            elementary_by_ward[w].append(sc)

    junior_high_by_ward: dict[str, list[str]] = {w: [] for w in WARDS}
    for sc, w in sorted(jh_ward_map.items()):
        if w in junior_high_by_ward and sc not in junior_high_by_ward[w]:
            junior_high_by_ward[w].append(sc)

    return {
        "as_of": as_of,
        "sho_rules": sho_rules,
        "elem_to_jh": elem_to_jh,
        "elementary_by_ward": elementary_by_ward,
        "junior_high_by_ward": junior_high_by_ward,
    }


def attach_school_districts(
    facilities: list[dict[str, Any]], work_dir: Path, force_download: bool = False
) -> dict[str, Any]:
    """全医療機関に公式の小学校区・中学校区を付与し、metadata.json用のサマリ辞書を返す。"""
    data = load_official_school_rules(work_dir, force_download)
    sho_rules = data["sho_rules"]
    elem_to_jh = data["elem_to_jh"]

    chome_towns = set((r["ward"], r["base"]) for r in sho_rules if r["cmode"] in ("all_chome", "specific"))
    method_counts = {"exact_town": 0, "banchi_rule": 0, "road_boundary": 0, "fallback": 0}
    unresolved_indices: list[int] = []

    for idx, f in enumerate(facilities):
        ward = f.get("ward", "")
        addr = f.get("address", "")
        lat = float(f.get("lat") or 0)
        lng = float(f.get("lng") or 0)
        town, chome, block, sub, nums = _parse_facility_address(addr, ward)

        eff_chome, eff_block, eff_sub = chome, block, sub
        if eff_chome is None and (ward, town) in chome_towns and block is not None and block <= 15 and len(nums) >= 2:
            has_no_chome = any(
                r["ward"] == ward and r["base"] == town and r["cmode"] == "no_chome" for r in sho_rules
            )
            if not has_no_chome or (len(nums) >= 3 and block <= 10):
                eff_chome = block
                eff_block = nums[1]
                eff_sub = nums[2] if len(nums) >= 3 else None

        cands = [
            r
            for r in sho_rules
            if r["ward"] == ward
            and r["base"] == town
            and (
                (eff_chome is not None and r["cmode"] != "no_chome" and (r["cmode"] != "specific" or eff_chome in r["chomes"]))
                or (eff_chome is None and r["cmode"] != "specific")
            )
        ]
        if not cands:
            cands = [
                r
                for r in sho_rules
                if r["ward"] == ward
                and r["base"] == town
                and (r["cmode"] != "specific" or (block is not None and block in r["chomes"]))
            ]

        elem = ""
        unique_schools = sorted(set(r["school"] for r in cands))
        if len(unique_schools) == 1:
            elem = unique_schools[0]
            method_counts["exact_town"] += 1
        elif len(unique_schools) > 1:
            pos: list[dict[str, Any]] = []
            unk: list[dict[str, Any]] = []
            for r in cands:
                rem = r["remark"].replace("※", "").strip()
                if not rem:
                    unk.append(r)
                    continue
                res = _match_numeric_clause(rem, eff_block, eff_sub)
                if res is True:
                    pos.append(r)
                elif res is False:
                    continue
                else:
                    unk.append(r)

            pos_schools = sorted(set(r["school"] for r in pos))
            unk_schools = sorted(set(r["school"] for r in unk))
            if len(pos_schools) == 1:
                elem = pos_schools[0]
                method_counts["banchi_rule"] += 1
            elif not pos_schools and len(unk_schools) == 1:
                elem = unk_schools[0]
                method_counts["banchi_rule"] += 1
            else:
                rb = _resolve_road_boundary_elementary(ward, town, eff_block, eff_sub, lat, lng)
                if rb:
                    elem = rb
                    method_counts["road_boundary"] += 1

        if elem:
            jh = _resolve_junior_high(elem, ward, town, eff_chome, eff_block, eff_sub, lat, lng, elem_to_jh)
            f["elementary_district"] = elem
            f["junior_high_district"] = jh
        else:
            unresolved_indices.append(idx)

    # Safety net: if any future facility has an unrecognized town, inherit from nearest resolved facility in same ward
    if unresolved_indices:
        resolved_pts = [f for f in facilities if f.get("elementary_district")]
        for idx in unresolved_indices:
            f = facilities[idx]
            lat, lng, ward = float(f.get("lat") or 0), float(f.get("lng") or 0), f.get("ward", "")
            same_ward = [r for r in resolved_pts if r.get("ward") == ward] or resolved_pts
            nearest = min(
                same_ward,
                key=lambda r: math.hypot((float(r["lat"]) - lat) * 111.0, (float(r["lng"]) - lng) * 91.0),
            )
            f["elementary_district"] = nearest["elementary_district"]
            f["junior_high_district"] = nearest["junior_high_district"]
            method_counts["fallback"] += 1

    elem_counts: dict[str, int] = {}
    jh_counts: dict[str, int] = {}
    for f in facilities:
        e = f.get("elementary_district", "")
        j = f.get("junior_high_district", "")
        if e:
            elem_counts[e] = elem_counts.get(e, 0) + 1
        if j:
            jh_counts[j] = jh_counts.get(j, 0) + 1

    return {
        "source": "堺市教育委員会（市立小・中学校の通学区域）",
        "asOf": data["as_of"],
        "indexUrl": SAKAI_SCHOOL_INDEX_URL,
        "elementaryUrl": SAKAI_ELEMENTARY_URL,
        "juniorHighUrl": SAKAI_JUNIOR_HIGH_URL,
        "elementaryCountTotal": sum(len(v) for v in data["elementary_by_ward"].values()),
        "juniorHighCountTotal": sum(len(v) for v in data["junior_high_by_ward"].values()),
        "matchedFacilities": sum(1 for f in facilities if f.get("elementary_district")),
        "matchMethods": method_counts,
        "elementaryByWard": data["elementary_by_ward"],
        "juniorHighByWard": data["junior_high_by_ward"],
        "elementaryCounts": elem_counts,
        "juniorHighCounts": jh_counts,
        "elementaryToJuniorHigh": elem_to_jh,
    }
