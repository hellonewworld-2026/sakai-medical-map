#!/usr/bin/env python3
"""
大阪府公式資料（救急告示・災害拠点・地域医療支援病院・がん診療拠点・紹介受診重点・周産期・小児・認知症等）の
更新状況を確認し、堺市関連の記載を抽出してレポートする補助スクリプト。
"""

from __future__ import annotations

import hashlib
import io
import json
import urllib.request
from pathlib import Path
from typing import Any

import yaml
from bs4 import BeautifulSoup
from pypdf import PdfReader

REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPO_ROOT / "config" / "osaka_designations.yaml"
STATE_PATH = REPO_ROOT / "pipeline" / "osaka_sources_state.json"
USER_AGENT = "SakaiMedicalMapChecker/1.0"


def fetch(url: str) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read(), resp.headers.get("Content-Type", "")


def extract_sakai_lines(content: bytes, content_type: str, url: str) -> list[str]:
    text = ""
    if "pdf" in content_type.lower() or url.lower().endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        text = "\n".join(page.extract_text() or "" for page in reader.pages)
    else:
        soup = BeautifulSoup(content.decode("utf-8", errors="ignore"), "html.parser")
        text = soup.get_text("\n")
    return [line.strip() for line in text.splitlines() if "堺" in line and len(line.strip()) < 160][:30]


def main() -> None:
    cfg = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))
    prev_state: dict[str, Any] = (
        json.loads(STATE_PATH.read_text(encoding="utf-8")) if STATE_PATH.exists() else {}
    )
    next_state: dict[str, Any] = {}
    changed: list[str] = []

    for key, src in (cfg.get("sources") or {}).items():
        print(f"=== {key}: {src.get('title')} ===")
        for url in src.get("urls") or []:
            try:
                raw, ctype = fetch(url)
                digest = hashlib.sha256(raw).hexdigest()[:16]
                prev = prev_state.get(url, {}).get("sha256")
                status = "UNCHANGED" if prev == digest else ("NEW" if not prev else "UPDATED")
                if status == "UPDATED":
                    changed.append(f"{key} ({url})")
                lines = extract_sakai_lines(raw, ctype, url)
                next_state[url] = {"sha256": digest, "bytes": len(raw), "sakai_mentions": len(lines)}
                print(f"  [{status}] {url} ({len(raw):,} bytes, 堺言及行: {len(lines)})")
            except Exception as exc:
                print(f"  [ERROR] {url}: {exc}")

    STATE_PATH.write_text(json.dumps(next_state, ensure_ascii=False, indent=2), encoding="utf-8")
    report_path = Path("/tmp/osaka_updates.md")
    if changed:
        lines = [
            "以下の大阪府公式資料（HTML/PDF）で更新が検知されました。",
            "",
            *[f"- {c}" for c in changed],
            "",
            "内容を確認し、堺市内の指定医療機関に変更がある場合は `config/osaka_designations.yaml` を更新してください。",
        ]
        report_path.write_text("\n".join(lines), encoding="utf-8")
        print("\n★ 更新が検出された大阪府資料:")
        for c in changed:
            print("  -", c)
        print("必要に応じて config/osaka_designations.yaml を更新してください。")
    else:
        if report_path.exists():
            report_path.unlink()
        print("\n大阪府公式資料にハッシュ変更は検出されませんでした。")


if __name__ == "__main__":
    main()
