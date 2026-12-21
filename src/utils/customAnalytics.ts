import type {
  AnalyticsAxisKey,
  AnalyticsMetricKey,
  CustomAnalyticsConfig,
  CustomAnalyticsTable,
  DatasetMeta,
  Facility,
} from '../types/medical';
import { DEPT_GROUPS, TIER_STYLE_MAP, WARD_ORDER } from '../constants/categories';
import { getLegendKey, HOURS_FILTER_OPTIONS } from './filters';

export const ANALYTICS_AXIS_OPTIONS: { key: AnalyticsAxisKey; label: string; shortLabel: string }[] = [
  { key: 'ward', label: '行政区（7区）', shortLabel: '行政区' },
  { key: 'elementary_district', label: '小学校区（92区）', shortLabel: '小学校区' },
  { key: 'junior_high_district', label: '中学校区（43区）', shortLabel: '中学校区' },
  { key: 'type', label: '施設種別（病院・有床診・診療所）', shortLabel: '施設種別' },
  { key: 'tier', label: '救急・機能区分（凡例区分）', shortLabel: '機能区分' },
  { key: 'dept_group', label: '診療科グループ', shortLabel: '診療科' },
  { key: 'category_tag', label: '医療機能・体制タグ', shortLabel: '機能タグ' },
  { key: 'hours_flag', label: '診療時間帯・オンライン診療', shortLabel: '診療時間等' },
  { key: 'hazard', label: 'ハザード該当（洪水・津波・土砂）', shortLabel: 'ハザード' },
  { key: 'bed_func', label: '病床機能（病床機能報告）', shortLabel: '病床機能' },
  { key: 'status', label: '稼働状況（現存・休止）', shortLabel: '稼働状況' },
  { key: 'none', label: '（単一集計・列分割なし）', shortLabel: '合計のみ' },
];

export const ANALYTICS_METRIC_OPTIONS: { key: AnalyticsMetricKey; label: string; unit: string }[] = [
  { key: 'count', label: '施設数（件）', unit: '件' },
  { key: 'total_beds', label: '総病床数（床）', unit: '床' },
  { key: 'row_pct', label: '行内構成比（%）', unit: '%' },
  { key: 'col_pct', label: '列内構成比（%）', unit: '%' },
  { key: 'per_100k_ward', label: '人口10万人対（施設数）', unit: '/10万人' },
];

const FEATURE_TAG_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
  { key: 'disaster_base', label: '災害拠点病院', match: (f) => f.tags.includes('disaster_base') },
  { key: 'emergency_all', label: '救急告示病院', match: (f) => f.tags.includes('emergency_general') || f.tags.includes('emergency_psych') },
  { key: 'regional_support', label: '地域医療支援・紹介重点', match: (f) => f.tags.includes('regional_support') || f.tags.includes('referral_focused') },
  { key: 'home_support', label: '在宅療養支援(病・診)', match: (f) => f.tags.includes('home_support_hosp') || f.tags.includes('home_support_clinic') },
  { key: 'dialysis', label: '透析実施', match: (f) => f.tags.includes('dialysis') },
  { key: 'online_care', label: 'オンライン診療', match: (f) => f.tags.includes('online_care') },
  { key: 'after_hours', label: '時間外対応加算', match: (f) => f.tags.includes('after_hours') },
  { key: 'enhanced_primary', label: '機能強化加算', match: (f) => f.tags.includes('enhanced_primary') },
  { key: 'ped_primary_clinic', label: '小児かかりつけ', match: (f) => f.tags.includes('ped_primary_clinic') },
  { key: 'chiiki_houkatsu_clinic', label: '地域包括診療', match: (f) => f.tags.includes('chiiki_houkatsu_clinic') },
  { key: 'kaifukuki', label: '回復期リハ病棟', match: (f) => f.tags.includes('kaifukuki') },
  { key: 'chiiki_care_ward', label: '地域包括ケア病棟', match: (f) => f.tags.includes('chiiki_care_ward') },
];

const HAZARD_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
  { key: 'flood', label: '洪水浸水想定', match: (f) => Boolean(f.hazard?.flood) },
  { key: 'tsunami', label: '津波浸水想定', match: (f) => Boolean(f.hazard?.tsunami) },
  { key: 'landslide', label: '土砂災害警戒', match: (f) => Boolean(f.hazard?.landslide) },
  {
    key: 'none',
    label: 'ハザード該当なし',
    match: (f) => !f.hazard?.flood && !f.hazard?.tsunami && !f.hazard?.landslide,
  },
];

const BED_FUNC_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
  { key: 'highly_acute', label: '高度急性期', match: (f) => (f.bed_func?.highly_acute ?? 0) > 0 },
  { key: 'acute', label: '急性期', match: (f) => (f.bed_func?.acute ?? 0) > 0 },
  { key: 'recovery', label: '回復期', match: (f) => (f.bed_func?.recovery ?? 0) > 0 },
  { key: 'chronic', label: '慢性期', match: (f) => (f.bed_func?.chronic ?? 0) > 0 },
  { key: 'no_bfr', label: '病床機能報告なし', match: (f) => !f.bed_func },
];

const TIER_ORDER: string[] = [
  'disaster_tertiary',
  'emergency_general',
  'emergency_psych',
  'emergency_primary_center',
  'other_hospital',
  'dialysis_clinic',
  'major_clinic',
  'general_clinic',
  'suspended',
];

function extractAxisBuckets(f: Facility, axis: AnalyticsAxisKey): { key: string; label: string }[] {
  switch (axis) {
    case 'none':
      return [{ key: 'all', label: '合計' }];
    case 'ward':
      return [{ key: f.ward || '不明', label: f.ward || '不明' }];
    case 'elementary_district':
      return [{ key: f.elementary_district || '未判定', label: f.elementary_district ? `${f.elementary_district}区` : '未判定' }];
    case 'junior_high_district':
      return [{ key: f.junior_high_district || '未判定', label: f.junior_high_district ? `${f.junior_high_district}区` : '未判定' }];
    case 'type':
      return [{ key: f.type, label: f.type }];
    case 'status':
      return [{ key: f.status === '休止' ? '休止' : '現存', label: f.status === '休止' ? '休止中' : '現存' }];
    case 'tier': {
      const k = getLegendKey(f);
      const label = k === 'suspended' ? '休止中医療機関' : TIER_STYLE_MAP[k]?.label || k;
      return [{ key: k, label }];
    }
    case 'dept_group': {
      const groups = f.dept_groups || [];
      if (groups.length === 0) return [{ key: 'none_dept', label: '診療科情報なし' }];
      return groups.map((gKey) => {
        const def = DEPT_GROUPS.find((d) => d.key === gKey);
        return { key: gKey, label: def?.shortLabel || gKey };
      });
    }
    case 'category_tag': {
      const hits = FEATURE_TAG_BUCKETS.filter((b) => b.match(f)).map((b) => ({ key: b.key, label: b.label }));
      return hits.length > 0 ? hits : [{ key: 'other_plain', label: '一般（特記機能なし）' }];
    }
    case 'hours_flag': {
      const hFlags = f.hours_flags || [];
      const tags = f.tags || [];
      const hits: { key: string; label: string }[] = [];
      for (const opt of HOURS_FILTER_OPTIONS) {
        if (opt.key === 'online_care' || opt.key === 'after_hours') {
          if (tags.includes(opt.key)) hits.push({ key: opt.key, label: opt.shortLabel });
        } else if (hFlags.includes(opt.key)) {
          hits.push({ key: opt.key, label: opt.shortLabel });
        }
      }
      return hits.length > 0 ? hits : [{ key: 'daytime_only', label: '日中・標準時間' }];
    }
    case 'hazard': {
      return HAZARD_BUCKETS.filter((b) => b.match(f)).map((b) => ({ key: b.key, label: b.label }));
    }
    case 'bed_func': {
      return BED_FUNC_BUCKETS.filter((b) => b.match(f)).map((b) => ({ key: b.key, label: b.label }));
    }
    default:
      return [{ key: 'all', label: '合計' }];
  }
}

function getFixedOrder(axis: AnalyticsAxisKey): string[] | null {
  switch (axis) {
    case 'ward':
      return [...WARD_ORDER];
    case 'type':
      return ['病院', '有床診療所', '診療所'];
    case 'status':
      return ['現存', '休止'];
    case 'tier':
      return TIER_ORDER;
    case 'dept_group':
      return [...DEPT_GROUPS.map((d) => d.key), 'none_dept'];
    case 'category_tag':
      return [...FEATURE_TAG_BUCKETS.map((b) => b.key), 'other_plain'];
    case 'hours_flag':
      return [...HOURS_FILTER_OPTIONS.map((o) => o.key), 'daytime_only'];
    case 'hazard':
      return HAZARD_BUCKETS.map((b) => b.key);
    case 'bed_func':
      return BED_FUNC_BUCKETS.map((b) => b.key);
    default:
      return null;
  }
}

export function getAxisLabel(axis: AnalyticsAxisKey): string {
  return ANALYTICS_AXIS_OPTIONS.find((a) => a.key === axis)?.shortLabel || axis;
}

export function getMetricLabel(metric: AnalyticsMetricKey): string {
  return ANALYTICS_METRIC_OPTIONS.find((m) => m.key === metric)?.label || metric;
}

export function buildCustomAnalyticsTable(
  baseFacilities: Facility[],
  meta: DatasetMeta,
  config: CustomAnalyticsConfig,
  scopeLabel: string
): CustomAnalyticsTable {
  const facilities = baseFacilities.filter((f) => {
    if (config.localWard && config.localWard !== 'all' && f.ward !== config.localWard) return false;
    if (config.localType && config.localType !== 'all' && f.type !== config.localType) return false;
    return true;
  });

  const rowLabels = new Map<string, string>();
  const colLabels = new Map<string, string>();
  const cellCounts = new Map<string, Map<string, number>>();
  const cellBeds = new Map<string, Map<string, number>>();
  const rowFacilitySets = new Map<string, Set<string>>();
  const rowBedsMap = new Map<string, number>();
  const colFacilitySets = new Map<string, Set<string>>();
  const colBedsMap = new Map<string, number>();

  for (const f of facilities) {
    const rBuckets = extractAxisBuckets(f, config.rowAxis);
    const cBuckets = extractAxisBuckets(f, config.colAxis);
    const beds = f.total_beds || 0;

    for (const rb of rBuckets) {
      rowLabels.set(rb.key, rb.label);
      if (!rowFacilitySets.has(rb.key)) rowFacilitySets.set(rb.key, new Set());
      const rSet = rowFacilitySets.get(rb.key)!;
      if (!rSet.has(f.code)) {
        rSet.add(f.code);
        rowBedsMap.set(rb.key, (rowBedsMap.get(rb.key) || 0) + beds);
      }
      if (!cellCounts.has(rb.key)) cellCounts.set(rb.key, new Map());
      if (!cellBeds.has(rb.key)) cellBeds.set(rb.key, new Map());

      for (const cb of cBuckets) {
        colLabels.set(cb.key, cb.label);
        const cMap = cellCounts.get(rb.key)!;
        const bMap = cellBeds.get(rb.key)!;
        cMap.set(cb.key, (cMap.get(cb.key) || 0) + 1);
        bMap.set(cb.key, (bMap.get(cb.key) || 0) + beds);
      }
    }

    for (const cb of cBuckets) {
      colLabels.set(cb.key, cb.label);
      if (!colFacilitySets.has(cb.key)) colFacilitySets.set(cb.key, new Set());
      const cSet = colFacilitySets.get(cb.key)!;
      if (!cSet.has(f.code)) {
        cSet.add(f.code);
        colBedsMap.set(cb.key, (colBedsMap.get(cb.key) || 0) + beds);
      }
    }
  }

  // Sort columns
  const fixedColOrder = getFixedOrder(config.colAxis);
  let colKeys = Array.from(colLabels.keys());
  if (fixedColOrder) {
    colKeys.sort((a, b) => {
      const ia = fixedColOrder.indexOf(a);
      const ib = fixedColOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b, 'ja');
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  } else {
    colKeys.sort((a, b) => (colFacilitySets.get(b)?.size || 0) - (colFacilitySets.get(a)?.size || 0));
  }
  if (colKeys.length > 14) {
    colKeys = colKeys.slice(0, 14);
  }

  // Sort rows
  const fixedRowOrder = getFixedOrder(config.rowAxis);
  let rowKeys = Array.from(rowLabels.keys());
  if (config.sortByTotal || !fixedRowOrder) {
    rowKeys.sort((a, b) => {
      const va = config.metric === 'total_beds' ? rowBedsMap.get(a) || 0 : rowFacilitySets.get(a)?.size || 0;
      const vb = config.metric === 'total_beds' ? rowBedsMap.get(b) || 0 : rowFacilitySets.get(b)?.size || 0;
      return vb - va || (rowLabels.get(a) || '').localeCompare(rowLabels.get(b) || '', 'ja');
    });
  } else {
    rowKeys.sort((a, b) => {
      const ia = fixedRowOrder.indexOf(a);
      const ib = fixedRowOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b, 'ja');
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }
  if (config.rowLimit > 0 && rowKeys.length > config.rowLimit) {
    rowKeys = rowKeys.slice(0, config.rowLimit);
  }

  const wardPop = meta.population?.wards || {};
  const cityPop = meta.population?.cityTotal?.total || 805741;
  const totalUniqueCount = facilities.length;
  const totalUniqueBeds = facilities.reduce((s, f) => s + (f.total_beds || 0), 0);

  let maxCell = 0;
  const rows = rowKeys.map((rk) => {
    const rawRowCount = rowFacilitySets.get(rk)?.size || 0;
    const rawRowBeds = rowBedsMap.get(rk) || 0;
    const cMap = cellCounts.get(rk) || new Map();
    const bMap = cellBeds.get(rk) || new Map();

    const cells: Record<string, number> = {};
    let rowSumForColPct = 0;
    for (const ck of colKeys) {
      const cnt = cMap.get(ck) || 0;
      const beds = bMap.get(ck) || 0;
      let val = cnt;
      if (config.metric === 'total_beds') {
        val = beds;
      } else if (config.metric === 'row_pct') {
        const denom = rawRowCount || 1;
        val = Math.round((cnt / denom) * 1000) / 10;
      } else if (config.metric === 'col_pct') {
        const denom = colFacilitySets.get(ck)?.size || 1;
        val = Math.round((cnt / denom) * 1000) / 10;
      } else if (config.metric === 'per_100k_ward') {
        const pop =
          config.rowAxis === 'ward'
            ? wardPop[rk]?.total || cityPop
            : config.colAxis === 'ward'
              ? wardPop[ck]?.total || cityPop
              : cityPop;
        val = pop > 0 ? Math.round((cnt / pop) * 1000000) / 10 : 0;
      }
      cells[ck] = val;
      if (val > maxCell) maxCell = val;
      rowSumForColPct += cnt;
    }

    let rowTotal = rawRowCount;
    if (config.metric === 'total_beds') rowTotal = rawRowBeds;
    else if (config.metric === 'row_pct') rowTotal = 100;
    else if (config.metric === 'col_pct') rowTotal = totalUniqueCount > 0 ? Math.round((rawRowCount / totalUniqueCount) * 1000) / 10 : 0;
    else if (config.metric === 'per_100k_ward') {
      const pop = config.rowAxis === 'ward' ? wardPop[rk]?.total || cityPop : cityPop;
      rowTotal = pop > 0 ? Math.round((rawRowCount / pop) * 1000000) / 10 : 0;
    }

    void rowSumForColPct;

    return {
      key: rk,
      label: rowLabels.get(rk) || rk,
      cells,
      rowTotal,
      rowRawCount: rawRowCount,
      rowBeds: rawRowBeds,
    };
  });

  const cols = colKeys.map((ck) => {
    const rawColCount = colFacilitySets.get(ck)?.size || 0;
    const rawColBeds = colBedsMap.get(ck) || 0;
    let colTotal = rawColCount;
    if (config.metric === 'total_beds') colTotal = rawColBeds;
    else if (config.metric === 'col_pct') colTotal = 100;
    else if (config.metric === 'row_pct') colTotal = totalUniqueCount > 0 ? Math.round((rawColCount / totalUniqueCount) * 1000) / 10 : 0;
    else if (config.metric === 'per_100k_ward') {
      const pop = config.colAxis === 'ward' ? wardPop[ck]?.total || cityPop : cityPop;
      colTotal = pop > 0 ? Math.round((rawColCount / pop) * 1000000) / 10 : 0;
    }
    return {
      key: ck,
      label: colLabels.get(ck) || ck,
      colTotal,
      colRawCount: rawColCount,
    };
  });

  let grandTotal = totalUniqueCount;
  if (config.metric === 'total_beds') grandTotal = totalUniqueBeds;
  else if (config.metric === 'row_pct' || config.metric === 'col_pct') grandTotal = 100;
  else if (config.metric === 'per_100k_ward') grandTotal = cityPop > 0 ? Math.round((totalUniqueCount / cityPop) * 1000000) / 10 : 0;

  return {
    rowAxis: config.rowAxis,
    colAxis: config.colAxis,
    metric: config.metric,
    scopeLabel,
    totalFacilities: totalUniqueCount,
    rows,
    cols,
    grandTotal,
    maxCell: Math.max(1, maxCell),
  };
}

export function exportCustomAnalyticsCsv(table: CustomAnalyticsTable): void {
  const rowAxisLabel = getAxisLabel(table.rowAxis);
  const colAxisLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);

  const header = [
    `${rowAxisLabel}＼${colAxisLabel} (${metricLabel})`,
    ...table.cols.map((c) => c.label),
    '行合計',
  ];
  const lines = [header.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(',')];
  for (const r of table.rows) {
    const vals = [
      r.label,
      ...table.cols.map((c) => String(r.cells[c.key] ?? 0)),
      String(r.rowTotal),
    ];
    lines.push(vals.map((v) => `"${v.replace(/"/g, '""')}"`).join(','));
  }
  const totalRow = [
    '列合計',
    ...table.cols.map((c) => String(c.colTotal)),
    String(table.grandTotal),
  ];
  lines.push(totalRow.map((v) => `"${v.replace(/"/g, '""')}"`).join(','));

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sakai_custom_analytics_${table.rowAxis}_x_${table.colAxis}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
