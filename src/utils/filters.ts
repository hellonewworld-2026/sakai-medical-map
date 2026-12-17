import type { Facility, FilterState, StatusFilter } from '../types/medical';
import { DEPT_GROUP_MAP, getCategoryDef, WARD_ORDER } from '../constants/categories';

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

export function matchesStatus(f: Facility, statusFilter: StatusFilter, categoryKey?: string): boolean {
  if (categoryKey === 'suspended') {
    return f.status === '休止';
  }
  if (statusFilter === 'active') return f.status !== '休止';
  if (statusFilter === 'suspended') return f.status === '休止';
  return true;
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

export function matchesWithoutWard(f: Facility, filter: FilterState): boolean {
  if (!matchesStatus(f, filter.statusFilter, filter.categoryKey)) {
    return false;
  }

  if (!matchesSpatialFilters(f, filter)) {
    return false;
  }

  const cat = getCategoryDef(filter.categoryKey);
  if (cat && !cat.match(f)) {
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

  const q = filter.searchQuery.trim().toLowerCase();
  if (q) {
    const terms = q.split(/[\s　]+/).filter(Boolean);
    const hay = [
      f.name,
      f.address,
      f.ward,
      f.tel,
      f.code,
      f.status,
      f.status === '休止' ? '休止中 休止医療機関' : '現存 稼働中',
      ...(f.departments || []),
      ...(f.labels || []),
      ...(f.highlight_stds || []),
    ]
      .join(' ')
      .toLowerCase();
    for (const term of terms) {
      if (!hay.includes(term)) return false;
    }
  }

  return true;
}

export function matchesAllFilters(f: Facility, filter: FilterState): boolean {
  if (filter.selectedWard !== 'all' && f.ward !== filter.selectedWard) {
    return false;
  }
  return matchesWithoutWard(f, filter);
}

export function computeWardCounts(facilities: Facility[], filter: FilterState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const w of WARD_ORDER) counts[w] = 0;
  for (const f of facilities) {
    if (matchesWithoutWard(f, filter) && counts[f.ward] !== undefined) {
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

export function describeFilterSummary(filter: FilterState): string {
  const parts: string[] = [];
  parts.push(filter.selectedWard === 'all' ? '堺市全域（全7区）' : `堺市 ${filter.selectedWard}`);
  parts.push(getCategoryDef(filter.categoryKey).label);
  if (filter.categoryKey !== 'suspended') {
    if (filter.statusFilter === 'active') parts.push('現存のみ');
    else if (filter.statusFilter === 'suspended') parts.push('休止のみ');
    else parts.push('現存・休止すべて');
  }
  if (filter.selectedDeptGroups.length > 0) {
    const names = filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k);
    parts.push(`診療科: ${names.join(filter.deptMatchMode === 'AND' ? ' かつ ' : '・')}`);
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
