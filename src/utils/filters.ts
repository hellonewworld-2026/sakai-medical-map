import type { Facility, FilterState } from '../types/medical';
import { DEPT_GROUP_MAP, getCategoryDef, WARD_ORDER } from '../constants/categories';

export function matchesWithoutWard(f: Facility, filter: FilterState): boolean {
  if (!filter.includeSuspended && f.status === '休止') {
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

export function describeFilterSummary(filter: FilterState): string {
  const parts: string[] = [];
  parts.push(filter.selectedWard === 'all' ? '堺市全域（全7区）' : `堺市 ${filter.selectedWard}`);
  parts.push(getCategoryDef(filter.categoryKey).label);
  if (filter.selectedDeptGroups.length > 0) {
    const names = filter.selectedDeptGroups.map((k) => DEPT_GROUP_MAP[k]?.shortLabel || k);
    parts.push(`診療科: ${names.join(filter.deptMatchMode === 'AND' ? ' かつ ' : '・')}`);
  }
  if (filter.searchQuery.trim()) {
    parts.push(`検索語「${filter.searchQuery.trim()}」`);
  }
  return parts.join(' ／ ');
}
