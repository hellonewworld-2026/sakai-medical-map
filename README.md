# 堺市 全医科医療機関マップ（Sakai Medical Map）

大阪府堺市（全7行政区：堺区・北区・西区・中区・東区・美原区・南区）に所在する**全医科医療機関（病院・有床診療所・無床診療所）**を網羅し、**診療科検索・医療機能検索・公式データ自動更新・PDF / PowerPoint資料出力**に対応したWebアプリケーションです。

- **公開サイト（GitHub Pages）**: https://hellonewworld-2026.github.io/sakai-medical-map/

---

## 主な機能

1. **堺市内 全医科医療機関（755施設）を完全収録**
   - 従来の主要クリニック抜粋（274施設）から、近畿厚生局「コード内容別医療機関一覧表（医科・医科併設）」に基づき**全病院43施設＋全診療所712施設（有床18・無床694）**へ拡張。
   - 医療情報ネット（ナビイ）オープンデータ・国土地理院住所検索API・堺市7区GeoJSONポリゴン包含検証により、全施設の正確な位置座標を整備。
2. **診療科検索（複数選択・AND/OR切替・フリーワード横断検索）**
   - 内科・消化器・循環器・呼吸器・糖尿病/内分泌・腎臓/透析・脳神経内科・小児科・外科・整形外科・脳神経外科・形成外科・産婦人科・眼科・耳鼻いんこう科・皮膚科・泌尿器科・精神科/心療内科・リハビリテーション科・アレルギー/リウマチ科など27標準診療科グループで絞り込み可能。
   - 救急告示・災害拠点・地域医療支援病院・がん診療拠点病院・紹介受診重点医療機関・周産期/小児拠点・透析・在宅療養支援等の大阪府指定＆施設基準区分と掛け合わせ検索が可能。
3. **PDF / PowerPoint (`.pptx`) / 高解像度PNG 資料出力**
   - 現在の絞り込み条件（行政区・診療科・指定機能）を反映した**編集可能なPowerPoint資料（`.pptx`）**（表紙・分布マップ・行政区別集計表＆棒グラフ・診療科別グラフ・対象施設一覧テーブル）をワンクリック生成。
   - **A4横・高精細PDF資料（`.pdf`）**および**高解像度マップ画像（`.png`）**もブラウザから直接出力可能。
4. **近畿厚生局・大阪府・厚労省データからの継続的な更新**
   - **GitHub Actions 自動更新**（`.github/workflows/update-data.yml`）：毎月5日の自動実行および手動実行（`Run workflow`）で近畿厚生局の最新Excelと厚労省医療情報ネットCSVを取得し、データJSONを更新してGitHub Pagesへ自動デプロイ。
   - **大阪府公式指定マスタ**（`config/osaka_designations.yaml`）：救急告示・災害拠点・地域医療支援病院・がん拠点等の指定区分をYAMLで管理（GitHub画面上から直接編集可能）。`pipeline/check_osaka_sources.py` で大阪府公式ページ・PDFの更新も監視。
   - **ブラウザ内Excel直接取込**：ローカルにダウンロードした近畿厚生局Excel（`*_kikanzentai_osaka_ika.xlsx` / `*_sisetukijun_osaka_ika.xlsx`）をアプリ画面から直接読み込んで即時反映することも可能。

---

## ディレクトリ構成

```text
├── config/
│   ├── osaka_designations.yaml   # 大阪府公式指定マスタ（救急・災害・がん・地域医療支援等）
│   └── department_map.yaml       # 近畿厚生局 診療科略称→正式名称・標準カテゴリ定義
├── pipeline/
│   ├── update_data.py            # 近畿厚生局・医療情報ネット・大阪府指定 自動突合＆ジオコーディング
│   ├── check_osaka_sources.py    # 大阪府公式ページ・PDF更新チェッカー
│   ├── geocode_cache.json        # 検証済み住所→緯度経度キャッシュ
│   └── requirements.txt
├── public/data/
│   ├── sakai_facilities.json     # 全医科医療機関データ
│   ├── sakai_wards.geojson       # 堺市7区行政区境界ポリゴン
│   └── metadata.json             # 基準日・件数サマリー・出典URL
├── src/                          # React + TypeScript + Tailwind CSS + Leaflet + PptxGenJS + jsPDF
└── .github/workflows/
    ├── deploy.yml                # GitHub Pages 自動デプロイ
    └── update-data.yml           # 月次＆手動データ自動更新
```

---

## ローカル実行・データ更新コマンド

### Webアプリの開発・ビルド
```bash
npm install
npm run dev
npm run build
```

### 公式データの最新化（Pythonパイプライン）
```bash
pip install -r pipeline/requirements.txt
python3 pipeline/update_data.py --force-download
python3 pipeline/check_osaka_sources.py
```

---

## 出典・利用データ

- **近畿厚生局**：コード内容別医療機関一覧表（医科・医科併設）、届出受理医療機関名簿（施設基準・医科）
- **厚生労働省**：医療情報ネット（ナビイ）オープンデータ（病院・診療所 施設票／診療科・診療時間票）
- **大阪府**：堺市保健医療協議会 救急告示医療機関リスト、災害医療機関一覧、地域医療支援病院一覧、がん診療拠点病院一覧、紹介受診重点医療機関リスト、地域周産期母子医療センター、小児中核・地域医療センター、認知症疾患医療センター、第8次大阪府医療計画
- **国土地理院**：地理院タイル（淡色地図・標準地図）、住所検索API
