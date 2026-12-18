import type { ActiveTab, ChoroplethMode, FilterState, HazardLayerId, StatusFilter } from '../types/medical';

export interface ParsedUrlState {
  filterPatch: Partial<FilterState>;
  tab?: ActiveTab;
  hazards?: HazardLayerId[];
  choropleth?: ChoroplethMode;
}

export function parseStateFromUrl(): ParsedUrlState {
  const params = new URLSearchParams(window.location.search);
  const filterPatch: Partial<FilterState> = {};

  const ward = params.get('ward');
  if (ward) filterPatch.selectedWard = ward;

  const cat = params.get('cat');
  if (cat) filterPatch.categoryKey = cat;

  const depts = params.get('depts');
  if (depts) filterPatch.selectedDeptGroups = depts.split(',').filter(Boolean);

  const dmode = params.get('dmode');
  if (dmode === 'AND' || dmode === 'OR') filterPatch.deptMatchMode = dmode;

  const st = params.get('status');
  if (st === 'all' || st === 'active' || st === 'suspended') filterPatch.statusFilter = st as StatusFilter;

  const hrs = params.get('hours');
  if (hrs) filterPatch.hoursFilters = hrs.split(',').filter(Boolean);

  const std = params.get('std');
  if (std !== null && /^\d+$/.test(std)) filterPatch.selectedStandardId = Number(std);

  const q = params.get('q');
  if (q) filterPatch.searchQuery = q;

  const rad = params.get('rad');
  if (rad) {
    const parts = rad.split(',').map(Number);
    if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
      filterPatch.radiusFilter = { lat: parts[0], lng: parts[1], radiusMeters: parts[2] };
    }
  }

  const tabParam = params.get('tab');
  const tab: ActiveTab | undefined =
    tabParam === 'map' || tabParam === 'list' || tabParam === 'analytics' ? tabParam : undefined;

  const hzParam = params.get('hazards');
  const hazards = hzParam
    ? (hzParam.split(',').filter((x) => x === 'flood' || x === 'tsunami' || x === 'landslide') as HazardLayerId[])
    : undefined;

  const chParam = params.get('choro');
  const choropleth: ChoroplethMode | undefined =
    chParam === 'none' || chParam === 'count' || chParam === 'per100k' ? chParam : undefined;

  return { filterPatch, tab, hazards, choropleth };
}

export function buildShareableUrl(
  filter: FilterState,
  activeTab: ActiveTab,
  hazards: HazardLayerId[],
  choropleth: ChoroplethMode
): string {
  const url = new URL(window.location.href);
  const p = new URLSearchParams();

  if (activeTab !== 'map') p.set('tab', activeTab);
  if (filter.selectedWard !== 'all') p.set('ward', filter.selectedWard);
  if (filter.categoryKey !== 'all') p.set('cat', filter.categoryKey);
  if (filter.selectedDeptGroups.length > 0) p.set('depts', filter.selectedDeptGroups.join(','));
  if (filter.deptMatchMode === 'AND') p.set('dmode', 'AND');
  if (filter.statusFilter !== 'all') p.set('status', filter.statusFilter);
  if (filter.hoursFilters.length > 0) p.set('hours', filter.hoursFilters.join(','));
  if (filter.selectedStandardId !== null) p.set('std', String(filter.selectedStandardId));
  if (filter.searchQuery.trim()) p.set('q', filter.searchQuery.trim());
  if (filter.radiusFilter) {
    const r = filter.radiusFilter;
    p.set('rad', `${r.lat.toFixed(5)},${r.lng.toFixed(5)},${Math.round(r.radiusMeters)}`);
  }
  if (hazards.length > 0) p.set('hazards', hazards.join(','));
  if (choropleth !== 'none') p.set('choro', choropleth);

  const qs = p.toString();
  url.search = qs ? `?${qs}` : '';
  return url.toString();
}
