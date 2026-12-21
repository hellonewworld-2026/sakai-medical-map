import type { ActiveTab, FilterState, HazardLayerId, LegendTierKey, StatusFilter } from '../types/medical';

export interface ParsedUrlState {
  filterPatch: Partial<FilterState>;
  tab?: ActiveTab;
  hazards?: HazardLayerId[];
  wardColorFill?: boolean;
}

const VALID_TIERS = new Set<string>([
  'disaster_tertiary',
  'emergency_general',
  'emergency_psych',
  'emergency_primary_center',
  'other_hospital',
  'dialysis_clinic',
  'major_clinic',
  'general_clinic',
  'suspended',
]);

export function parseStateFromUrl(): ParsedUrlState {
  const params = new URLSearchParams(window.location.search);
  const filterPatch: Partial<FilterState> = {};

  const ward = params.get('ward');
  if (ward) filterPatch.selectedWard = ward;

  const sdtype = params.get('sdtype');
  if (sdtype === 'jh' || sdtype === 'junior_high') {
    filterPatch.schoolDistrictType = 'junior_high';
  } else if (sdtype === 'el' || sdtype === 'elementary') {
    filterPatch.schoolDistrictType = 'elementary';
  }
  const sd = params.get('sd');
  if (sd) {
    const arr = sd.split(',').filter(Boolean);
    if (arr.length > 0) filterPatch.selectedSchoolDistricts = arr;
  }

  const cats = params.get('cats');
  const legacyCat = params.get('cat');
  if (cats) {
    const arr = cats.split(',').filter((x) => x && x !== 'all');
    if (arr.length > 0) filterPatch.categoryKeys = arr;
  } else if (legacyCat && legacyCat !== 'all') {
    filterPatch.categoryKeys = [legacyCat];
  }

  const cmode = params.get('cmode');
  if (cmode === 'AND' || cmode === 'OR') filterPatch.categoryMatchMode = cmode;

  const tiers = params.get('tiers');
  if (tiers) {
    const arr = tiers.split(',').filter((x) => VALID_TIERS.has(x)) as LegendTierKey[];
    if (arr.length > 0) filterPatch.selectedTiers = arr;
  }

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

  const wfillParam = params.get('wfill');
  const wardColorFill = wfillParam === '0' ? false : wfillParam === '1' ? true : undefined;

  return { filterPatch, tab, hazards, wardColorFill };
}

export function buildShareableUrl(
  filter: FilterState,
  activeTab: ActiveTab,
  hazards: HazardLayerId[],
  wardColorFill: boolean
): string {
  const url = new URL(window.location.href);
  const p = new URLSearchParams();

  if (activeTab !== 'map') p.set('tab', activeTab);
  if (filter.selectedWard !== 'all') p.set('ward', filter.selectedWard);
  if (filter.selectedSchoolDistricts && filter.selectedSchoolDistricts.length > 0) {
    if (filter.schoolDistrictType === 'junior_high') p.set('sdtype', 'jh');
    p.set('sd', filter.selectedSchoolDistricts.join(','));
  }
  const activeCats = filter.categoryKeys.filter((k) => k && k !== 'all');
  if (activeCats.length > 0) p.set('cats', activeCats.join(','));
  if (activeCats.length >= 2 && filter.categoryMatchMode === 'OR') p.set('cmode', 'OR');
  if (filter.selectedTiers && filter.selectedTiers.length > 0) p.set('tiers', filter.selectedTiers.join(','));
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
  if (!wardColorFill) p.set('wfill', '0');

  const qs = p.toString();
  url.search = qs ? `?${qs}` : '';
  return url.toString();
}
