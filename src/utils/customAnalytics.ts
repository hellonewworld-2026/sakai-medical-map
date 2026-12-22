import type {
  AnalyticsAxisKey,
  AnalyticsMetricKey,
  CustomAnalyticsConfig,
  CustomAnalyticsFilters,
  CustomAnalyticsTable,
  DatasetMeta,
  Facility,
} from '../types/medical';
import { DEPT_GROUPS, TIER_STYLE_MAP, WARD_ORDER } from '../constants/categories';
import { getLegendKey, HOURS_FILTER_OPTIONS } from './filters';

export const ANALYTICS_AXIS_OPTIONS: {
  key: AnalyticsAxisKey;
  label: string;
  shortLabel: string;
  multiValue: boolean;
  group: 'area' | 'type' | 'medical' | 'policy';
}[] = [
  { key: 'ward', label: '行政区（7区）', shortLabel: '行政区', multiValue: false, group: 'area' },
  { key: 'elementary_district', label: '小学校区（92区）', shortLabel: '小学校区', multiValue: false, group: 'area' },
  { key: 'junior_high_district', label: '中学校区（43区）', shortLabel: '中学校区', multiValue: false, group: 'area' },
  { key: 'type', label: '施設種別（病院・有床診・診療所）', shortLabel: '施設種別', multiValue: false, group: 'type' },
  { key: 'tier', label: '救急・機能区分（凡例区分）', shortLabel: '機能区分', multiValue: false, group: 'type' },
  { key: 'status', label: '稼働状況（現存・休止）', shortLabel: '稼働状況', multiValue: false, group: 'type' },
  { key: 'dept_group', label: '診療科グループ（複数標榜）', shortLabel: '診療科', multiValue: true, group: 'medical' },
  { key: 'category_tag', label: '医療機能・体制タグ（複数該当）', shortLabel: '機能タグ', multiValue: true, group: 'medical' },
  { key: 'hours_flag', label: '診療時間帯・オンライン（複数該当）', shortLabel: '診療時間等', multiValue: true, group: 'medical' },
  { key: 'hazard', label: 'ハザード該当（複数該当）', shortLabel: 'ハザード', multiValue: true, group: 'policy' },
  { key: 'bed_func', label: '病床機能（複数該当）', shortLabel: '病床機能', multiValue: true, group: 'policy' },
];

export const ANALYTICS_METRIC_OPTIONS: { key: AnalyticsMetricKey; label: string; shortLabel: string; unit: string }[] = [
  { key: 'count', label: '施設数・該当件数（件）', shortLabel: '件数', unit: '件' },
  { key: 'total_beds', label: '総病床数（床）', shortLabel: '病床数', unit: '床' },
  { key: 'row_pct', label: '行内構成比（%）', shortLabel: '行%', unit: '%' },
  { key: 'col_pct', label: '列内構成比（%）', shortLabel: '列%', unit: '%' },
  { key: 'per_100k_ward', label: '人口10万人対（件/10万人）', shortLabel: '10万対', unit: '/10万人' },
];

export const DEFAULT_CUSTOM_FILTERS: CustomAnalyticsFilters = {
  wards: [],
  elementaryDistricts: [],
  juniorHighDistricts: [],
  types: [],
  tiers: [],
  deptGroups: [],
  deptMatchMode: 'OR',
  categoryTags: [],
  hoursFlags: [],
  hazards: [],
  bedFuncs: [],
};

export const CHART_PALETTE = [
  '#2563eb', // blue-600
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#8b5cf6', // violet-500
  '#ec4899', // pink-500
  '#06b6d4', // cyan-500
  '#ef4444', // red-500
  '#14b8a6', // teal-500
  '#f97316', // orange-500
  '#6366f1', // indigo-500
  '#84cc16', // lime-500
  '#a855f7', // purple-500
  '#0284c7', // sky-600
  '#64748b', // slate-500
];

export const FEATURE_TAG_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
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

export const HAZARD_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
  { key: 'flood', label: '洪水浸水想定', match: (f) => Boolean(f.hazard?.flood) },
  { key: 'tsunami', label: '津波浸水想定', match: (f) => Boolean(f.hazard?.tsunami) },
  { key: 'landslide', label: '土砂災害警戒', match: (f) => Boolean(f.hazard?.landslide) },
  {
    key: 'none',
    label: 'ハザード該当なし',
    match: (f) => !f.hazard?.flood && !f.hazard?.tsunami && !f.hazard?.landslide,
  },
];

export const BED_FUNC_BUCKETS: { key: string; label: string; match: (f: Facility) => boolean }[] = [
  { key: 'highly_acute', label: '高度急性期', match: (f) => (f.bed_func?.highly_acute ?? 0) > 0 },
  { key: 'acute', label: '急性期', match: (f) => (f.bed_func?.acute ?? 0) > 0 },
  { key: 'recovery', label: '回復期', match: (f) => (f.bed_func?.recovery ?? 0) > 0 },
  { key: 'chronic', label: '慢性期', match: (f) => (f.bed_func?.chronic ?? 0) > 0 },
  { key: 'no_bfr', label: '病床機能報告なし', match: (f) => !f.bed_func },
];

export const TIER_ORDER: string[] = [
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

export interface CustomAnalyticsPreset {
  id: string;
  label: string;
  desc: string;
  patch: Partial<CustomAnalyticsConfig>;
}

export const CUSTOM_ANALYTICS_PRESETS: CustomAnalyticsPreset[] = [
  {
    id: 'dept_ranking',
    label: '診療科別の標榜内訳',
    desc: '1軸・延べ＆保有率',
    patch: {
      mode: 'single',
      rowAxis: 'dept_group',
      colAxis: 'none',
      metric: 'count',
      sortByTotal: true,
      sortOrder: 'desc',
      sortColumnKey: null,
      rowLimit: 0,
      selectedRowKeys: [],
      selectedColKeys: [],
      chartType: 'bar',
    },
  },
  {
    id: 'ward_x_major_depts',
    label: '行政区 × 主要診療科',
    desc: '内科・小児科・整形・皮膚・眼科等',
    patch: {
      mode: 'crosstab',
      rowAxis: 'ward',
      colAxis: 'dept_group',
      metric: 'count',
      sortByTotal: false,
      sortOrder: 'default',
      sortColumnKey: null,
      rowLimit: 0,
      selectedRowKeys: [],
      selectedColKeys: ['naika', 'shonika', 'seikei', 'hifuka', 'ganka', 'jibika', 'seishin'],
      chartType: 'grouped',
    },
  },
  {
    id: 'ward_x_type',
    label: '行政区 × 施設種別',
    desc: '積み上げ構成比',
    patch: {
      mode: 'crosstab',
      rowAxis: 'ward',
      colAxis: 'type',
      metric: 'count',
      sortByTotal: false,
      sortOrder: 'default',
      sortColumnKey: null,
      rowLimit: 0,
      selectedRowKeys: [],
      selectedColKeys: [],
      chartType: 'stacked',
    },
  },
  {
    id: 'school_x_hours',
    label: '小学校区 × 夜間・休日',
    desc: '上位15校区の対応状況',
    patch: {
      mode: 'crosstab',
      rowAxis: 'elementary_district',
      colAxis: 'hours_flag',
      metric: 'count',
      sortByTotal: true,
      sortOrder: 'desc',
      sortColumnKey: null,
      rowLimit: 15,
      selectedRowKeys: [],
      selectedColKeys: ['night', 'sat_am', 'sat_pm', 'sun_hol', 'online_care'],
      chartType: 'stacked',
    },
  },
  {
    id: 'ward_x_tags',
    label: '行政区 × 医療機能タグ',
    desc: '在宅・オンライン・透析等',
    patch: {
      mode: 'crosstab',
      rowAxis: 'ward',
      colAxis: 'category_tag',
      metric: 'count',
      sortByTotal: false,
      sortOrder: 'default',
      sortColumnKey: null,
      rowLimit: 0,
      selectedRowKeys: [],
      selectedColKeys: ['emergency_all', 'home_support', 'dialysis', 'online_care', 'after_hours', 'ped_primary_clinic'],
      chartType: 'grouped',
    },
  },
  {
    id: 'hazard_x_type',
    label: 'ハザード × 施設種別',
    desc: 'BCP・浸水リスク分析',
    patch: {
      mode: 'crosstab',
      rowAxis: 'hazard',
      colAxis: 'type',
      metric: 'count',
      sortByTotal: false,
      sortOrder: 'default',
      sortColumnKey: null,
      rowLimit: 0,
      selectedRowKeys: [],
      selectedColKeys: [],
      chartType: 'stacked',
    },
  },
];

export function isMultiValueAxis(axis: AnalyticsAxisKey): boolean {
  return ANALYTICS_AXIS_OPTIONS.find((a) => a.key === axis)?.multiValue ?? false;
}

export function extractAxisBuckets(f: Facility, axis: AnalyticsAxisKey): { key: string; label: string }[] {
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
  if (axis === 'none') return '内訳';
  return ANALYTICS_AXIS_OPTIONS.find((a) => a.key === axis)?.shortLabel || axis;
}

export function getMetricLabel(metric: AnalyticsMetricKey): string {
  return ANALYTICS_METRIC_OPTIONS.find((m) => m.key === metric)?.label || metric;
}

export function getMetricShortLabel(metric: AnalyticsMetricKey): string {
  return ANALYTICS_METRIC_OPTIONS.find((m) => m.key === metric)?.shortLabel || metric;
}

export function countActiveCustomFilters(filters?: CustomAnalyticsFilters): number {
  if (!filters) return 0;
  return (
    filters.wards.length +
    filters.elementaryDistricts.length +
    filters.juniorHighDistricts.length +
    filters.types.length +
    filters.tiers.length +
    filters.deptGroups.length +
    filters.categoryTags.length +
    filters.hoursFlags.length +
    filters.hazards.length +
    filters.bedFuncs.length
  );
}

export function describeCustomFilters(filters?: CustomAnalyticsFilters): string {
  if (!filters) return '';
  const parts: string[] = [];
  if (filters.wards.length > 0) parts.push(`区:${filters.wards.join('・')}`);
  if (filters.elementaryDistricts.length > 0) {
    parts.push(
      `小学校区:${filters.elementaryDistricts.slice(0, 2).join('・')}${filters.elementaryDistricts.length > 2 ? ` 他${filters.elementaryDistricts.length - 2}` : ''}`
    );
  }
  if (filters.juniorHighDistricts.length > 0) {
    parts.push(
      `中学校区:${filters.juniorHighDistricts.slice(0, 2).join('・')}${filters.juniorHighDistricts.length > 2 ? ` 他${filters.juniorHighDistricts.length - 2}` : ''}`
    );
  }
  if (filters.types.length > 0) parts.push(`種別:${filters.types.join('・')}`);
  if (filters.tiers.length > 0) {
    parts.push(
      `区分:${filters.tiers.map((k) => (k === 'suspended' ? '休止' : TIER_STYLE_MAP[k as keyof typeof TIER_STYLE_MAP]?.label || k)).slice(0, 2).join('・')}${filters.tiers.length > 2 ? '他' : ''}`
    );
  }
  if (filters.deptGroups.length > 0) {
    const names = filters.deptGroups.map((k) => DEPT_GROUPS.find((d) => d.key === k)?.shortLabel || k);
    parts.push(`診療科(${filters.deptMatchMode}):${names.slice(0, 3).join('・')}${names.length > 3 ? ` 他${names.length - 3}` : ''}`);
  }
  if (filters.categoryTags.length > 0) {
    const names = filters.categoryTags.map((k) => FEATURE_TAG_BUCKETS.find((b) => b.key === k)?.label || k);
    parts.push(`機能:${names.slice(0, 2).join('・')}${names.length > 2 ? ` 他${names.length - 2}` : ''}`);
  }
  if (filters.hoursFlags.length > 0) {
    const names = filters.hoursFlags.map((k) => HOURS_FILTER_OPTIONS.find((h) => h.key === k)?.shortLabel || k);
    parts.push(`時間:${names.join('・')}`);
  }
  if (filters.hazards.length > 0) {
    const names = filters.hazards.map((k) => HAZARD_BUCKETS.find((h) => h.key === k)?.label || k);
    parts.push(`ハザード:${names.join('・')}`);
  }
  if (filters.bedFuncs.length > 0) {
    const names = filters.bedFuncs.map((k) => BED_FUNC_BUCKETS.find((b) => b.key === k)?.label || k);
    parts.push(`病床機能:${names.join('・')}`);
  }
  return parts.join(' ／ ');
}

export function applyCustomFilters(facilities: Facility[], config: CustomAnalyticsConfig): Facility[] {
  const fl = config.filters || DEFAULT_CUSTOM_FILTERS;
  return facilities.filter((f) => {
    // Legacy compatibility
    if (config.localWard && config.localWard !== 'all' && f.ward !== config.localWard) return false;
    if (config.localType && config.localType !== 'all' && f.type !== config.localType) return false;

    if (fl.wards.length > 0 && !fl.wards.includes(f.ward)) return false;
    if (fl.elementaryDistricts.length > 0 && !fl.elementaryDistricts.includes(f.elementary_district || '')) return false;
    if (fl.juniorHighDistricts.length > 0 && !fl.juniorHighDistricts.includes(f.junior_high_district || '')) return false;
    if (fl.types.length > 0 && !fl.types.includes(f.type)) return false;
    if (fl.tiers.length > 0 && !fl.tiers.includes(getLegendKey(f))) return false;
    if (fl.deptGroups.length > 0) {
      const dgs = f.dept_groups || [];
      const ok =
        fl.deptMatchMode === 'AND'
          ? fl.deptGroups.every((k) => dgs.includes(k))
          : fl.deptGroups.some((k) => dgs.includes(k));
      if (!ok) return false;
    }
    if (fl.categoryTags.length > 0) {
      const ok = fl.categoryTags.some((k) => {
        const b = FEATURE_TAG_BUCKETS.find((x) => x.key === k);
        return b ? b.match(f) : false;
      });
      if (!ok) return false;
    }
    if (fl.hoursFlags.length > 0) {
      const hFlags = f.hours_flags || [];
      const tags = f.tags || [];
      const ok = fl.hoursFlags.some((k) =>
        k === 'online_care' || k === 'after_hours' ? tags.includes(k) : hFlags.includes(k)
      );
      if (!ok) return false;
    }
    if (fl.hazards.length > 0) {
      const ok = fl.hazards.some((k) => {
        const b = HAZARD_BUCKETS.find((x) => x.key === k);
        return b ? b.match(f) : false;
      });
      if (!ok) return false;
    }
    if (fl.bedFuncs.length > 0) {
      const ok = fl.bedFuncs.some((k) => {
        const b = BED_FUNC_BUCKETS.find((x) => x.key === k);
        return b ? b.match(f) : false;
      });
      if (!ok) return false;
    }
    return true;
  });
}

export function getAxisItemsForPicker(
  axis: AnalyticsAxisKey,
  facilities: Facility[]
): { key: string; label: string; count: number }[] {
  if (axis === 'none') return [];
  const labelMap = new Map<string, string>();
  const countMap = new Map<string, Set<string>>();

  for (const f of facilities) {
    for (const b of extractAxisBuckets(f, axis)) {
      labelMap.set(b.key, b.label);
      if (!countMap.has(b.key)) countMap.set(b.key, new Set());
      countMap.get(b.key)!.add(f.code);
    }
  }

  const fixed = getFixedOrder(axis);
  const items = Array.from(labelMap.entries()).map(([key, label]) => ({
    key,
    label,
    count: countMap.get(key)?.size || 0,
  }));

  if (fixed) {
    items.sort((a, b) => {
      const ia = fixed.indexOf(a.key);
      const ib = fixed.indexOf(b.key);
      if (ia === -1 && ib === -1) return b.count - a.count;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  } else {
    items.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ja'));
  }
  return items;
}

export function buildCustomAnalyticsTable(
  baseFacilities: Facility[],
  meta: DatasetMeta,
  config: CustomAnalyticsConfig,
  scopeLabel: string
): CustomAnalyticsTable {
  const facilities = applyCustomFilters(baseFacilities, config);
  const effectiveMode = config.mode === 'single' || config.colAxis === 'none' ? 'single' : 'crosstab';
  const effectiveColAxis: AnalyticsAxisKey = effectiveMode === 'single' ? 'none' : config.colAxis;
  const isRowMulti = isMultiValueAxis(config.rowAxis);
  const isColMulti = effectiveMode === 'crosstab' && isMultiValueAxis(effectiveColAxis);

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
    const cBuckets = extractAxisBuckets(f, effectiveColAxis);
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

  // Filter & sort columns
  const fixedColOrder = getFixedOrder(effectiveColAxis);
  let colKeys = Array.from(colLabels.keys());
  if (effectiveMode === 'crosstab' && config.selectedColKeys && config.selectedColKeys.length > 0) {
    const selSet = new Set(config.selectedColKeys);
    colKeys = colKeys.filter((k) => selSet.has(k));
  }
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
  if (effectiveMode === 'crosstab' && (!config.selectedColKeys || config.selectedColKeys.length === 0) && colKeys.length > 12) {
    colKeys = colKeys.slice(0, 12);
  }

  // Filter & sort rows
  const wardPop = meta.population?.wards || {};
  const cityPop = meta.population?.cityTotal?.total || 805741;

  const fixedRowOrder = getFixedOrder(config.rowAxis);
  let rowKeys = Array.from(rowLabels.keys());
  if (config.selectedRowKeys && config.selectedRowKeys.length > 0) {
    const selSet = new Set(config.selectedRowKeys);
    rowKeys = rowKeys.filter((k) => selSet.has(k));
  }

  const effectiveSortOrder = config.sortOrder ?? (config.sortByTotal ? 'desc' : 'default');
  const sortColKey = config.sortColumnKey ?? null;

  const getRowSortMetric = (rk: string): number => {
    const cMap = cellCounts.get(rk) || new Map();
    const bMap = cellBeds.get(rk) || new Map();
    if (sortColKey === '__unique__') {
      return rowFacilitySets.get(rk)?.size || 0;
    }
    if (sortColKey === '__beds__') {
      return rowBedsMap.get(rk) || 0;
    }
    if (sortColKey && colKeys.includes(sortColKey)) {
      const cnt = cMap.get(sortColKey) || 0;
      if (config.metric === 'total_beds') return bMap.get(sortColKey) || 0;
      if (config.metric === 'per_100k_ward') {
        const pop =
          config.rowAxis === 'ward'
            ? wardPop[rk]?.total || cityPop
            : effectiveColAxis === 'ward'
              ? wardPop[sortColKey]?.total || cityPop
              : cityPop;
        return pop > 0 ? (cnt / pop) * 100000 : 0;
      }
      if (config.metric === 'row_pct') {
        let rSum = 0;
        for (const ck of colKeys) rSum += cMap.get(ck) || 0;
        const denom = isColMulti ? rSum || 1 : rowFacilitySets.get(rk)?.size || 1;
        return (cnt / denom) * 100;
      }
      return cnt;
    }
    // Default row total metric
    if (effectiveMode === 'single') {
      if (config.metric === 'total_beds') return rowBedsMap.get(rk) || 0;
      if (config.metric === 'per_100k_ward') {
        const pop = config.rowAxis === 'ward' ? wardPop[rk]?.total || cityPop : cityPop;
        const cnt = rowFacilitySets.get(rk)?.size || 0;
        return pop > 0 ? (cnt / pop) * 100000 : 0;
      }
      return rowFacilitySets.get(rk)?.size || 0;
    }
    if (config.metric === 'per_100k_ward') {
      const pop = config.rowAxis === 'ward' ? wardPop[rk]?.total || cityPop : cityPop;
      const cnt = rowFacilitySets.get(rk)?.size || 0;
      return pop > 0 ? (cnt / pop) * 100000 : 0;
    }
    let sum = 0;
    for (const ck of colKeys) {
      sum += config.metric === 'total_beds' ? bMap.get(ck) || 0 : cMap.get(ck) || 0;
    }
    return sum;
  };

  if (effectiveSortOrder === 'desc' || effectiveSortOrder === 'asc') {
    const dir = effectiveSortOrder === 'desc' ? -1 : 1;
    rowKeys.sort((a, b) => {
      const diff = getRowSortMetric(a) - getRowSortMetric(b);
      if (diff !== 0) return diff * dir;
      return (rowLabels.get(a) || '').localeCompare(rowLabels.get(b) || '', 'ja');
    });
  } else if (fixedRowOrder) {
    rowKeys.sort((a, b) => {
      const ia = fixedRowOrder.indexOf(a);
      const ib = fixedRowOrder.indexOf(b);
      if (ia === -1 && ib === -1) return (rowLabels.get(a) || '').localeCompare(rowLabels.get(b) || '', 'ja');
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  } else {
    rowKeys.sort((a, b) => (rowLabels.get(a) || '').localeCompare(rowLabels.get(b) || '', 'ja'));
  }

  if (config.rowLimit > 0 && rowKeys.length > config.rowLimit) {
    rowKeys = rowKeys.slice(0, config.rowLimit);
  }

  const totalUniqueCount = facilities.length;
  const totalUniqueBeds = facilities.reduce((s, f) => s + (f.total_beds || 0), 0);

  // Compute exact cell sums over displayed rows & cols so arithmetic ALWAYS matches visually!
  const displayedRowCellSums = new Map<string, number>();
  const displayedColCellSums = new Map<string, number>();
  let grandCellSum = 0;

  for (const rk of rowKeys) {
    const cMap = cellCounts.get(rk) || new Map();
    const bMap = cellBeds.get(rk) || new Map();
    let rSum = 0;
    for (const ck of colKeys) {
      const baseVal = config.metric === 'total_beds' ? bMap.get(ck) || 0 : cMap.get(ck) || 0;
      rSum += baseVal;
      displayedColCellSums.set(ck, (displayedColCellSums.get(ck) || 0) + baseVal);
    }
    displayedRowCellSums.set(rk, rSum);
    grandCellSum += rSum;
  }

  let maxCell = 0;
  const rows = rowKeys.map((rk) => {
    const rawRowCount = rowFacilitySets.get(rk)?.size || 0;
    const rawRowBeds = rowBedsMap.get(rk) || 0;
    const rowCellSum = displayedRowCellSums.get(rk) || 0;
    const cMap = cellCounts.get(rk) || new Map();
    const bMap = cellBeds.get(rk) || new Map();

    const cells: Record<string, number> = {};
    const rawCells: Record<string, number> = {};
    for (const ck of colKeys) {
      const cnt = cMap.get(ck) || 0;
      const beds = bMap.get(ck) || 0;
      const rawVal = config.metric === 'total_beds' ? beds : cnt;
      rawCells[ck] = rawVal;

      let val = cnt;
      if (config.metric === 'total_beds') {
        val = beds;
      } else if (config.metric === 'row_pct') {
        const denom = isColMulti ? rowCellSum || 1 : rawRowCount || 1;
        val = Math.round((cnt / denom) * 1000) / 10;
      } else if (config.metric === 'col_pct') {
        const denom = isRowMulti ? displayedColCellSums.get(ck) || 1 : colFacilitySets.get(ck)?.size || 1;
        val = Math.round((cnt / denom) * 1000) / 10;
      } else if (config.metric === 'per_100k_ward') {
        const pop =
          config.rowAxis === 'ward'
            ? wardPop[rk]?.total || cityPop
            : effectiveColAxis === 'ward'
              ? wardPop[ck]?.total || cityPop
              : cityPop;
        val = pop > 0 ? Math.round((cnt / pop) * 1000000) / 10 : 0;
      }
      cells[ck] = val;
      if (val > maxCell) maxCell = val;
    }

    let rowTotal = effectiveMode === 'single' ? (config.metric === 'total_beds' ? rawRowBeds : rawRowCount) : rowCellSum;
    if (config.metric === 'row_pct') {
      rowTotal = rowCellSum > 0 ? 100 : 0;
    } else if (config.metric === 'col_pct') {
      rowTotal = grandCellSum > 0 ? Math.round((rowCellSum / grandCellSum) * 1000) / 10 : 0;
    } else if (config.metric === 'per_100k_ward') {
      const pop = config.rowAxis === 'ward' ? wardPop[rk]?.total || cityPop : cityPop;
      rowTotal = pop > 0 ? Math.round((rawRowCount / pop) * 1000000) / 10 : 0;
    }

    const rowPctOfUnique =
      config.metric === 'total_beds'
        ? totalUniqueBeds > 0
          ? Math.round((rawRowBeds / totalUniqueBeds) * 1000) / 10
          : 0
        : totalUniqueCount > 0
          ? Math.round((rawRowCount / totalUniqueCount) * 1000) / 10
          : 0;
    const rowPctOfSum = grandCellSum > 0 ? Math.round((rowCellSum / grandCellSum) * 1000) / 10 : 0;

    return {
      key: rk,
      label: rowLabels.get(rk) || rk,
      cells,
      rawCells,
      rowTotal,
      rowCellSum,
      rowRawCount: rawRowCount,
      rowBeds: rawRowBeds,
      rowPctOfUnique,
      rowPctOfSum,
    };
  });

  const cols = colKeys.map((ck) => {
    const rawColCount = colFacilitySets.get(ck)?.size || 0;
    const rawColBeds = colBedsMap.get(ck) || 0;
    const colCellSum = displayedColCellSums.get(ck) || 0;
    let colTotal = colCellSum;
    if (config.metric === 'col_pct') {
      colTotal = colCellSum > 0 ? 100 : 0;
    } else if (config.metric === 'row_pct') {
      colTotal = grandCellSum > 0 ? Math.round((colCellSum / grandCellSum) * 1000) / 10 : 0;
    } else if (config.metric === 'per_100k_ward') {
      const pop = effectiveColAxis === 'ward' ? wardPop[ck]?.total || cityPop : cityPop;
      colTotal = pop > 0 ? Math.round((rawColCount / pop) * 1000000) / 10 : 0;
    }
    return {
      key: ck,
      label: colLabels.get(ck) || ck,
      colTotal,
      colCellSum,
      colRawCount: rawColCount,
      colBeds: rawColBeds,
    };
  });

  let grandTotal = grandCellSum;
  if (config.metric === 'row_pct' || config.metric === 'col_pct') {
    grandTotal = grandCellSum > 0 ? 100 : 0;
  } else if (config.metric === 'per_100k_ward') {
    grandTotal = cityPop > 0 ? Math.round((totalUniqueCount / cityPop) * 1000000) / 10 : 0;
  }

  return {
    mode: effectiveMode,
    rowAxis: config.rowAxis,
    colAxis: effectiveColAxis,
    metric: config.metric,
    chartType: config.chartType,
    scopeLabel,
    filterSummary: describeCustomFilters(config.filters),
    isRowMulti,
    isColMulti,
    totalFacilities: totalUniqueCount,
    totalBeds: totalUniqueBeds,
    rows,
    cols,
    grandTotal,
    grandCellSum,
    grandUniqueCount: totalUniqueCount,
    maxCell: Math.max(1, maxCell),
  };
}

export function exportCustomAnalyticsCsv(table: CustomAnalyticsTable): void {
  const rowAxisLabel = getAxisLabel(table.rowAxis);
  const colAxisLabel = getAxisLabel(table.colAxis);
  const metricLabel = getMetricLabel(table.metric);
  const lines: string[] = [];

  if (table.mode === 'single') {
    const header = [
      rowAxisLabel,
      metricLabel,
      table.isRowMulti ? '実施設保有率(%)' : '構成比(%)',
      ...(table.isRowMulti ? ['延べ構成比(%)'] : []),
      '総病床数(床)',
    ];
    lines.push(header.map((h) => `"${h}"`).join(','));
    for (const r of table.rows) {
      const vals = [
        r.label,
        String(r.rowTotal),
        `${r.rowPctOfUnique}%`,
        ...(table.isRowMulti ? [`${r.rowPctOfSum}%`] : []),
        String(r.rowBeds),
      ];
      lines.push(vals.map((v) => `"${v.replace(/"/g, '""')}"`).join(','));
    }
    if (table.isRowMulti) {
      lines.push(
        [`延べ合計（合算）`, String(table.grandCellSum), '—', '100%', '—']
          .map((v) => `"${v}"`)
          .join(',')
      );
      lines.push(
        [`実施設数（重複除く）`, String(table.grandUniqueCount), '100%', '—', String(table.totalBeds)]
          .map((v) => `"${v}"`)
          .join(',')
      );
    } else {
      lines.push(
        [`合計`, String(table.grandTotal), '100%', String(table.totalBeds)]
          .map((v) => `"${v}"`)
          .join(',')
      );
    }
  } else {
    const header = [
      `${rowAxisLabel}＼${colAxisLabel} (${metricLabel})`,
      ...table.cols.map((c) => c.label),
      table.isColMulti ? '行延べ計' : '行合計',
      ...(table.isColMulti ? ['行実施設数(重複除)'] : []),
    ];
    lines.push(header.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','));
    for (const r of table.rows) {
      const vals = [
        r.label,
        ...table.cols.map((c) => String(r.cells[c.key] ?? 0)),
        String(r.rowTotal),
        ...(table.isColMulti ? [String(r.rowRawCount)] : []),
      ];
      lines.push(vals.map((v) => `"${v.replace(/"/g, '""')}"`).join(','));
    }
    lines.push(
      [
        table.isRowMulti ? '列延べ計（合算）' : '列合計',
        ...table.cols.map((c) => String(c.colTotal)),
        String(table.grandTotal),
        ...(table.isColMulti ? [String(table.grandUniqueCount)] : []),
      ]
        .map((v) => `"${v}"`)
        .join(',')
    );
    if (table.isRowMulti || table.isColMulti) {
      lines.push(
        [
          '実施設数（重複除く）',
          ...table.cols.map((c) => String(c.colRawCount)),
          String(table.grandUniqueCount),
          ...(table.isColMulti ? [String(table.grandUniqueCount)] : []),
        ]
          .map((v) => `"${v}"`)
          .join(',')
      );
    }
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sakai_custom_analytics_${table.rowAxis}${table.mode === 'crosstab' ? `_x_${table.colAxis}` : ''}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
