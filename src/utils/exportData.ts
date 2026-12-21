import * as XLSX from 'xlsx';
import type { DatasetMeta, Facility, FilterState, HistoryData } from '../types/medical';
import { DEPT_GROUPS, WARD_ORDER } from '../constants/categories';
import { describeFilterSummary, formatDateJp, matchesStatus } from './filters';

function downloadTextBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

export function buildWardSummaryRows(
  allFacilities: Facility[],
  filteredFacilities: Facility[],
  meta: DatasetMeta,
  filter: FilterState
): (string | number)[][] {
  const base = allFacilities.filter((f) => matchesStatus(f, filter.statusFilter));
  const popWards = meta.population?.wards || {};
  const cityPop = meta.population?.cityTotal;

  const header = [
    '行政区',
    '総人口',
    '高齢化率(%)',
    '全医科計',
    '人口10万対医科数',
    '病院',
    '一般救急',
    '災害拠点',
    '災害協力',
    '透析実施',
    '有床診',
    '在宅支援診',
    'オンライン診療',
    '夜間診療',
    '総病床数',
    '人口10万対病床数',
    '現在抽出件数',
  ];

  const rows: (string | number)[][] = [header];
  for (const w of WARD_ORDER) {
    const wf = base.filter((f) => f.ward === w);
    const ff = filteredFacilities.filter((f) => f.ward === w);
    const pop = popWards[w]?.total || 0;
    const beds = wf.reduce((s, f) => s + (f.total_beds || 0), 0);
    rows.push([
      w,
      pop,
      popWards[w]?.aging_rate ?? 0,
      wf.length,
      pop ? Number(((wf.length / pop) * 100000).toFixed(1)) : 0,
      wf.filter((f) => f.type === '病院').length,
      wf.filter((f) => f.tags.includes('emergency_general')).length,
      wf.filter((f) => f.tags.includes('disaster_base')).length,
      wf.filter((f) => f.tags.includes('disaster_coop')).length,
      wf.filter((f) => f.tags.includes('dialysis')).length,
      wf.filter((f) => f.type === '有床診療所').length,
      wf.filter((f) => f.tags.includes('home_support_clinic')).length,
      wf.filter((f) => f.tags.includes('online_care')).length,
      wf.filter((f) => (f.hours_flags || []).includes('night')).length,
      beds,
      pop ? Number(((beds / pop) * 100000).toFixed(1)) : 0,
      ff.length,
    ]);
  }

  const totalBeds = base.reduce((s, f) => s + (f.total_beds || 0), 0);
  const cPop = cityPop?.total || 0;
  rows.push([
    '堺市合計',
    cPop,
    cityPop?.aging_rate ?? 0,
    base.length,
    cPop ? Number(((base.length / cPop) * 100000).toFixed(1)) : 0,
    base.filter((f) => f.type === '病院').length,
    base.filter((f) => f.tags.includes('emergency_general')).length,
    base.filter((f) => f.tags.includes('disaster_base')).length,
    base.filter((f) => f.tags.includes('disaster_coop')).length,
    base.filter((f) => f.tags.includes('dialysis')).length,
    base.filter((f) => f.type === '有床診療所').length,
    base.filter((f) => f.tags.includes('home_support_clinic')).length,
    base.filter((f) => f.tags.includes('online_care')).length,
    base.filter((f) => (f.hours_flags || []).includes('night')).length,
    totalBeds,
    cPop ? Number(((totalBeds / cPop) * 100000).toFixed(1)) : 0,
    filteredFacilities.length,
  ]);
  return rows;
}

export function buildWardDeptCrossRows(facilities: Facility[], meta: DatasetMeta): (string | number)[][] {
  const header = ['診療科カテゴリ', ...WARD_ORDER, '堺市合計', '人口10万対(全市)'];
  const cPop = meta.population?.cityTotal?.total || 0;
  const rows: (string | number)[][] = [header];
  for (const g of DEPT_GROUPS) {
    const counts = WARD_ORDER.map((w) =>
      facilities.filter((f) => f.ward === w && (f.dept_groups || []).includes(g.key)).length
    );
    const total = counts.reduce((a, b) => a + b, 0);
    if (total === 0) continue;
    rows.push([g.label, ...counts, total, cPop ? Number(((total / cPop) * 100000).toFixed(1)) : 0]);
  }
  return rows;
}

export function exportMultiSheetExcel(
  filteredFacilities: Facility[],
  allFacilities: Facility[],
  meta: DatasetMeta,
  filter: FilterState,
  history: HistoryData | null,
  standardsCatalog?: string[]
): void {
  const wb = XLSX.utils.book_new();
  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  // Sheet 1: 行政区別集計（人口10万対比）
  const wardRows = buildWardSummaryRows(allFacilities, filteredFacilities, meta, filter);
  const wsWard = XLSX.utils.aoa_to_sheet(wardRows);
  wsWard['!cols'] = [
    { wch: 12 }, { wch: 10 }, { wch: 11 }, { wch: 10 }, { wch: 15 }, { wch: 8 }, { wch: 10 },
    { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 11 }, { wch: 12 }, { wch: 10 },
    { wch: 11 }, { wch: 15 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsWard, '行政区別集計');

  // Sheet 2: 行政区×診療科クロス集計
  const crossRows = buildWardDeptCrossRows(filteredFacilities, meta);
  const wsCross = XLSX.utils.aoa_to_sheet(crossRows);
  wsCross['!cols'] = [{ wch: 24 }, ...WARD_ORDER.map(() => ({ wch: 9 })), { wch: 11 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, wsCross, '区×診療科クロス');

  // Sheet 3: 病床機能報告・外来機能報告
  const bfrFacs = allFacilities.filter((f) => f.bed_func || f.outpatient);
  const bfrRows: (string | number | null)[][] = [
    [
      '医療機関コード', '区', '医療機関名', '区分', '許可総病床',
      '高度急性期', '急性期', '回復期', '慢性期', '休棟中等',
      '救急車受入(年)', '全身麻酔手術', '分娩件数', '手術総数',
      '初診患者数', '紹介率(%)', '逆紹介率(%)', 'CT台数', 'MRI台数',
    ],
    ...bfrFacs.map((f) => [
      f.code, f.ward, f.name, f.type, f.total_beds,
      f.bed_func?.highly_acute ?? '', f.bed_func?.acute ?? '', f.bed_func?.recovery ?? '',
      f.bed_func?.chronic ?? '', f.bed_func?.inactive ?? '',
      f.bed_func?.ambulance ?? f.outpatient?.ambulance ?? '',
      f.bed_func?.general_anesthesia ?? '', f.bed_func?.deliveries ?? '', f.bed_func?.surgeries ?? '',
      f.outpatient?.first_visits ?? '', f.outpatient?.referral_rate ?? '', f.outpatient?.reverse_referral_rate ?? '',
      f.outpatient?.ct_count ?? '', f.outpatient?.mri_count ?? '',
    ]),
  ];
  const wsBfr = XLSX.utils.aoa_to_sheet(bfrRows);
  wsBfr['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 30 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 13 }, { wch: 12 }, { wch: 9 }, { wch: 9 }, { wch: 11 }, { wch: 10 }, { wch: 11 }, { wch: 8 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, wsBfr, '病床・外来機能報告');

  // Sheet 4: 抽出医療機関一覧
  const listRows: (string | number)[][] = [
    [
      '医療機関コード', '行政区', '小学校区', '中学校区', '医療機関名', '区分', '稼働状況', '総病床数', '病床内訳',
      '標榜診療科', '指定区分・機能', '診療時間概要', '休診日', '郵便番号', '所在地', '電話番号', '公式HP', '緯度', '経度',
    ],
    ...filteredFacilities.map((f) => [
      f.code, f.ward, f.elementary_district || '', f.junior_high_district || '', f.name, f.type, f.status, f.total_beds, f.beds,
      (f.departments || []).join('・'), (f.labels || []).join('／'),
      f.hours_summary || '', (f.closed_days || []).join('・'),
      f.zip, f.address, f.tel, f.website || '', f.lat, f.lng,
    ]),
  ];
  const wsList = XLSX.utils.aoa_to_sheet(listRows);
  wsList['!cols'] = [
    { wch: 12 }, { wch: 8 }, { wch: 16 }, { wch: 16 }, { wch: 30 }, { wch: 10 }, { wch: 8 }, { wch: 9 }, { wch: 18 },
    { wch: 32 }, { wch: 30 }, { wch: 28 }, { wch: 12 }, { wch: 10 }, { wch: 32 }, { wch: 15 }, { wch: 24 }, { wch: 11 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsList, '抽出医療機関一覧');

  // Sheet 5: メタ情報・月次推移
  const metaRows: (string | number)[][] = [
    ['項目', '内容'],
    ['データ基準日', meta.versionLabel],
    ['最終更新日', formatDateJp(meta.updatedAt)],
    ['抽出条件', describeFilterSummary(filter, standardsCatalog)],
    ['抽出件数', filteredFacilities.length],
    ['出典', meta.sourceNote],
    [],
    ['月次推移（基準日）', '更新日', '全医科', '現存', '休止', '病院', '診療所', '総病床数'],
    ...(history?.snapshots || []).map((s) => [
      s.versionLabel, s.updatedAt, s.totals.total, s.totals.active, s.totals.suspended,
      s.totals.hospitals, s.totals.clinics, s.totals.totalBeds,
    ]),
  ];
  const wsMeta = XLSX.utils.aoa_to_sheet(metaRows);
  wsMeta['!cols'] = [{ wch: 24 }, { wch: 64 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsMeta, '出典・月次推移');

  XLSX.writeFile(wb, `sakai_medical_analytics_${ds}.xlsx`);
}

export function exportWardSummaryCsv(
  allFacilities: Facility[],
  filteredFacilities: Facility[],
  meta: DatasetMeta,
  filter: FilterState
): void {
  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rows = buildWardSummaryRows(allFacilities, filteredFacilities, meta, filter);
  downloadTextBlob(`sakai_ward_summary_${ds}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

export function exportCrossTabCsv(filteredFacilities: Facility[], meta: DatasetMeta): void {
  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rows = buildWardDeptCrossRows(filteredFacilities, meta);
  downloadTextBlob(`sakai_ward_dept_crosstab_${ds}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

export function exportHistoryDiffCsv(history: HistoryData): void {
  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rows: (string | number)[][] = [['基準日', '更新日', '変更種別', '医療機関コード', '区', '医療機関名', '変更前', '変更後']];
  for (const s of history.snapshots) {
    for (const a of s.diff.added) rows.push([s.versionLabel, s.updatedAt, '新規開業', a.code, a.ward, a.name, '', a.type]);
    for (const r of s.diff.removed) rows.push([s.versionLabel, s.updatedAt, '廃止・削除', r.code, r.ward, r.name, r.type, '']);
    for (const c of s.diff.statusChanged) rows.push([s.versionLabel, s.updatedAt, '稼働/休止変更', c.code, c.ward, c.name, c.from, c.to]);
    for (const m of s.diff.moved) rows.push([s.versionLabel, s.updatedAt, '所在地変更', m.code, m.ward, m.name, m.from, m.to]);
    for (const b of s.diff.bedsChanged) rows.push([s.versionLabel, s.updatedAt, '病床数変更', b.code, b.ward, b.name, `${b.from}床`, `${b.to}床`]);
  }
  downloadTextBlob(`sakai_monthly_diff_history_${ds}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
}

export function exportGeoJson(filteredFacilities: Facility[], filter: FilterState, standardsCatalog?: string[]): void {
  const ds = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const fc = {
    type: 'FeatureCollection',
    name: 'sakai_medical_facilities',
    properties: {
      exportedAt: new Date().toISOString(),
      filterSummary: describeFilterSummary(filter, standardsCatalog),
      count: filteredFacilities.length,
    },
    features: filteredFacilities.map((f) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [f.lng, f.lat],
      },
      properties: {
        code: f.code,
        name: f.name,
        ward: f.ward,
        elementary_district: f.elementary_district || '',
        junior_high_district: f.junior_high_district || '',
        type: f.type,
        status: f.status,
        total_beds: f.total_beds,
        beds: f.beds,
        departments: (f.departments || []).join('・'),
        labels: (f.labels || []).join('／'),
        hours_summary: f.hours_summary || '',
        address: f.address,
        tel: f.tel,
        website: f.website || '',
        bfr_highly_acute: f.bed_func?.highly_acute ?? null,
        bfr_acute: f.bed_func?.acute ?? null,
        bfr_recovery: f.bed_func?.recovery ?? null,
        bfr_chronic: f.bed_func?.chronic ?? null,
        referral_rate: f.outpatient?.referral_rate ?? null,
      },
    })),
  };
  downloadTextBlob(
    `sakai_medical_facilities_${ds}.geojson`,
    JSON.stringify(fc, null, 2),
    'application/geo+json;charset=utf-8'
  );
}
