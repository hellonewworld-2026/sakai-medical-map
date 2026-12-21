import type { Facility, FilterState, LegendTierKey, StatusFilter } from '../types/medical';
import { computeTier, DEPT_GROUP_MAP, getCategoryDef, WARD_ORDER } from '../constants/categories';

export const HOURS_FILTER_OPTIONS = [
  { key: 'night', label: '夜間(18時以降)', shortLabel: '夜間' },
  { key: 'sat_am', label: '土曜診療', shortLabel: '土曜' },
  { key: 'sat_pm', label: '土曜午後', shortLabel: '土午後' },
  { key: 'sun_hol', label: '日曜・祝日', shortLabel: '日祝' },
  { key: 'online_care', label: 'オンライン診療', shortLabel: 'オンライン' },
  { key: 'after_hours', label: '時間外対応加算', shortLabel: '時間外加算' },
] as const;

export function getLegendKey(f: Facility): LegendTierKey {
  if (f.status === '休止') return 'suspended';
  return computeTier(f);
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchesStatus(f: Facility, statusFilter: StatusFilter, categoryKeys?: string[]): boolean {
  if (categoryKeys && categoryKeys.includes('suspended')) {
    return f.status === '休止';
  }
  if (statusFilter === 'active') return f.status !== '休止';
  if (statusFilter === 'suspended') return f.status === '休止';
  return true;
}

export function matchesCategories(
  f: Facility,
  categoryKeys: string[],
  mode: 'AND' | 'OR' = 'AND'
): boolean {
  const effective = categoryKeys.filter((k) => k && k !== 'all');
  if (effective.length === 0) return true;
  if (mode === 'OR') {
    return effective.some((k) => getCategoryDef(k).match(f));
  }
  return effective.every((k) => getCategoryDef(k).match(f));
}

export function matchesSpatialFilters(f: Facility, filter: FilterState): boolean {
  if (filter.boundsFilter) {
    const b = filter.boundsFilter;
    if (f.lat < b.south || f.lat > b.north || f.lng < b.west || f.lng > b.east) {
      return false;
    }
  }
  if (filter.radiusFilter) {
    const rf = filter.radiusFilter;
    const dist = haversineMeters(rf.lat, rf.lng, f.lat, f.lng);
    if (dist > rf.radiusMeters) {
      return false;
    }
  }
  return true;
}

export function matchesHoursAndStandard(f: Facility, filter: FilterState): boolean {
  if (filter.hoursFilters && filter.hoursFilters.length > 0) {
    const hFlags = f.hours_flags || [];
    const tags = f.tags || [];
    for (const key of filter.hoursFilters) {
      if (key === 'online_care' || key === 'after_hours') {
        if (!tags.includes(key)) return false;
      } else {
        if (!hFlags.includes(key)) return false;
      }
    }
  }
  if (filter.selectedStandardId !== null && filter.selectedStandardId !== undefined) {
    if (!(f.std_ids || []).includes(filter.selectedStandardId)) {
      return false;
    }
  }
  return true;
}

export function matchesWithoutWard(f: Facility, filter: FilterState, standardsCatalog?: string[]): boolean {
  // Strict legend multi-select: when active, only exact matching legend tiers (incl. 'suspended') pass
  if (filter.selectedTiers && filter.selectedTiers.length > 0) {
    const lk = getLegendKey(f);
    if (!filter.selectedTiers.includes(lk)) {
      return false;
    }
  } else if (!matchesStatus(f, filter.statusFilter, filter.categoryKeys)) {
    return false;
  }
  if (!matchesSpatialFilters(f, filter)) {
    return false;
  }
  if (!matchesHoursAndStandard(f, filter)) {
    return false;
  }

  if (filter.selectedSchoolDistricts && filter.selectedSchoolDistricts.length > 0) {
    const val =
      filter.schoolDistrictType === 'junior_high'
        ? f.junior_high_district || ''
        : f.elementary_district || '';
    if (!filter.selectedSchoolDistricts.includes(val)) {
      return false;
    }
  }

  if (!matchesCategories(f, filter.categoryKeys, filter.categoryMatchMode)) {
    return false;
  }

  if (filter.selectedDeptGroups.length > 0) {
    const groups = f.dept_groups || [];
    if (filter.deptMatchMode === 'AND') {
      if (!filter.selectedDeptGroups.every((g) => groups.includes(g))) {
        return false;
      }
    } else {
      if (!filter.selectedDeptGroups.some((g) => groups.includes(g))) {
        return false;
      }
    }
  }

  const normSearch = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/子ども|子供/g, 'こども');

  const q = normSearch(filter.searchQuery.trim());
  if (q) {
    const terms = q.split(/[\s　]+/).filter(Boolean);
    const stdText =
      standardsCatalog && f.std_ids
        ? f.std_ids.map((id) => standardsCatalog[id] || '').join(' ')
        : (f.highlight_stds || []).join(' ');
    const hay = normSearch(
      [
        f.name,
        f.address,
        f.ward,
        f.elementary_district ? `${f.elementary_district} ${f.elementary_district}区` : '',
        f.junior_high_district ? `${f.junior_high_district} ${f.junior_high_district}区` : '',
        f.tel,
        f.code,
        f.status,
        f.status === '休止' ? '休止中 休止医療機関' : '現存 稼働中',
        f.hours_summary || '',
        ...(f.departments || []),
        ...(f.labels || []),
        stdText,
      ].join(' ')
    );
    for (const term of terms) {
      if (!hay.includes(term)) return false;
    }
  }

  return true;
}

export function matchesAllFilters(f: Facility, filter: FilterState, standardsCatalog?: string[]): boolean {
  if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) {
    return false;
  }
  return matchesWithoutWard(f, filter, standardsCatalog);
}

export function computeWardCounts(
  facilities: Facility[],
  filter: FilterState,
  standardsCatalog?: string[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const w of WARD_ORDER) counts[w] = 0;
  for (const f of facilities) {
    if (matchesWithoutWard(f, filter, standardsCatalog) && counts[f.ward] !== undefined) {
      counts[f.ward]++;
    }
  }
  return counts;
}

export function formatDateJp(isoDate?: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

export function formatDistanceJp(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

export function describeFilterSummary(filter: FilterState, standardsCatalog?: string[]): string {
  const parts: string[] = [];
  parts.push(filter.selectedWard === 'all' ? '堺市全域（全7区）' : `堺市 ${filter.selectedWard}`);
  if (filter.selectedSchoolDistricts && filter.selectedSchoolDistricts.length > 0) {
    const label = filter.schoolDistrictType === 'junior_high' ? '中学校区' : '小学校区';
    parts.push(`${label}: ${filter.selectedSchoolDistricts.join('・')}`);
  }
  const activeCats = filter.categoryKeys.filter((k) => k && k !== 'all');
  if (activeCats.length === 0) {
    parts.push('全医科施設');
  } else {
    const catNames = activeCats.map((k) => getCategoryDef(k).label);
    parts.push(catNames.join(filter.categoryMatchMode === 'OR' ? ' または ' : ' かつ '));
  }
  if (!activeCats.includes('suspended')) {
    if (filter.statusFilter === 'active') parts.push('現存のみ');
    else if (filter.statusFilter === 'suspended') parts.push('休止のみ');
    else parts.push('現存・休止すべて');
  }
  if (filter.selectedDeptGroups.length > 0) {
    const names = filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k);
    parts.push(`診療科: ${names.join(filter.deptMatchMode === 'AND' ? ' かつ ' : ' または ')}`);
  }
  if (filter.hoursFilters && filter.hoursFilters.length > 0) {
    const hNames = filter.hoursFilters.map(
      (k) => HOURS_FILTER_OPTIONS.find((o) => o.key === k)?.shortLabel || k
    );
    parts.push(`診療条件: ${hNames.join('・')}`);
  }
  if (filter.selectedStandardId !== null && standardsCatalog?.[filter.selectedStandardId]) {
    parts.push(`届出基準「${standardsCatalog[filter.selectedStandardId]}」`);
  }
  if (filter.radiusFilter) {
    parts.push(`指定地点から半径${formatDistanceJp(filter.radiusFilter.radiusMeters)}以内`);
  }
  if (filter.boundsFilter) {
    parts.push('地図表示範囲内');
  }
  if (filter.searchQuery.trim()) {
    parts.push(`検索語「${filter.searchQuery.trim()}」`);
  }
  return parts.join(' ／ ');
}
