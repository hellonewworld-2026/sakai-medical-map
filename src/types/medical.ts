export type FacilityType = '病院' | '有床診療所' | '診療所';

export type FacilityTier =
  | 'disaster_tertiary'
  | 'emergency_general'
  | 'emergency_psych'
  | 'emergency_primary_center'
  | 'other_hospital'
  | 'dialysis_clinic'
  | 'major_clinic'
  | 'general_clinic';

export type StatusFilter = 'all' | 'active' | 'suspended';
export type PageOrientation = 'landscape' | 'portrait';
export type ExportPreset = 'full' | 'map_only' | 'stats_only' | 'list_only' | 'seven_wards' | 'custom';
export type HazardLayerId = 'flood' | 'tsunami' | 'landslide';
export type ChoroplethMode = 'none' | 'count' | 'per100k';

export interface BedFuncReport {
  year: string;
  total: number;
  highly_acute: number;
  acute: number;
  recovery: number;
  chronic: number;
  inactive: number;
  ambulance: number | null;
  general_anesthesia: number | null;
  deliveries: number | null;
  surgeries: number | null;
}

export interface OutpatientReport {
  year: string;
  first_visits: number | null;
  referrals: number | null;
  reverse_referrals: number | null;
  referral_rate: number | null;
  reverse_referral_rate: number | null;
  ct_count: number;
  mri_count: number;
  ambulance: number | null;
}

export type LegendTierKey = FacilityTier | 'suspended';
export type CommunityLayerId = 'pharmacy' | 'visiting_nurse' | 'dental';
export type RouteMode = 'walk' | 'bicycle' | 'car' | 'transit';

export interface HazardRisk {
  flood: string | null;
  tsunami: string | null;
  landslide: boolean;
}

export interface DpcReport {
  year: string;
  total: number;
  surgery: number;
  neuro: number;
  resp: number;
  cardio: number;
  digest: number;
  ortho: number;
  obgyn_ped: number;
  trauma: number;
  mdc: Record<string, number>;
}

export interface CommunityCareFacility {
  kind: CommunityLayerId;
  code: string;
  name: string;
  ward: string;
  address: string;
  tel: string;
  lat: number;
  lng: number;
  tags: string[];
}

export interface FuturePopulationMeta {
  source: string;
  sourceUrl: string;
  years: number[];
  wards: Record<string, Record<string, PopulationCounts>>;
}

export interface CommunityCareSummary {
  total: {
    pharmacy: number;
    home_pharmacy: number;
    dental: number;
    home_dental: number;
    visiting_nurse: number;
  };
  wards: Record<
    string,
    {
      pharmacy: number;
      home_pharmacy: number;
      dental: number;
      home_dental: number;
      visiting_nurse: number;
    }
  >;
}

export type SchoolDistrictType = 'elementary' | 'junior_high';

export interface SchoolDistrictMeta {
  source: string;
  asOf: string;
  indexUrl: string;
  elementaryUrl: string;
  juniorHighUrl: string;
  elementaryCountTotal: number;
  juniorHighCountTotal: number;
  matchedFacilities: number;
  matchMethods?: Record<string, number>;
  elementaryByWard: Record<string, string[]>;
  juniorHighByWard: Record<string, string[]>;
  elementaryCounts: Record<string, number>;
  juniorHighCounts: Record<string, number>;
  elementaryToJuniorHigh?: Record<string, string[]>;
}

export interface Facility {
  code: string;
  name: string;
  zip: string;
  address: string;
  ward: string;
  tel: string;
  type: FacilityType;
  status: '現存' | '休止' | string;
  beds: string;
  total_beds: number;
  departments: string[];
  dept_groups: string[];
  tags: string[];
  labels: string[];
  dialysis_stds: string[];
  highlight_stds: string[];
  std_ids?: number[];
  start_dates: Record<string, string>;
  website?: string;
  closed_days?: string[];
  hours_flags?: string[];
  hours_summary?: string;
  doctors_ft?: number;
  doctors_pt?: number;
  bed_func?: BedFuncReport;
  outpatient?: OutpatientReport;
  hazard?: HazardRisk;
  dpc?: DpcReport;
  elementary_district?: string;
  junior_high_district?: string;
  tier: FacilityTier;
  lat: number;
  lng: number;
  geo_source?: string;
}

export interface WardSummaryItem {
  total: number;
  hospitals: number;
  clinics_with_beds: number;
  clinics: number;
  emergency_general: number;
  dialysis: number;
  home_support_clinic: number;
}

export interface PopulationCounts {
  total: number;
  age_0_14: number;
  age_15_64: number;
  age_65_plus: number;
  age_75_plus: number;
  aging_rate: number;
  late_elderly_rate: number;
}

export interface PopulationMeta {
  asOf: string;
  sourceUrl: string;
  cityTotal: PopulationCounts;
  wards: Record<string, PopulationCounts>;
}

export interface BfrRegionSummary {
  fiscalYear: string;
  reported?: {
    total: number;
    highly_acute: number;
    acute: number;
    recovery: number;
    chronic: number;
    inactive: number;
  };
  needed2025?: {
    total: number;
    highly_acute: number;
    acute: number;
    recovery: number;
    chronic: number;
  };
  outflowNote?: string;
  inflowNote?: string;
}

export interface HistorySnapshot {
  versionLabel: string;
  updatedAt: string;
  totals: {
    total: number;
    active: number;
    suspended: number;
    hospitals: number;
    clinics: number;
    totalBeds: number;
  };
  diff: {
    added: { code: string; name: string; ward: string; type: string }[];
    removed: { code: string; name: string; ward: string; type: string }[];
    statusChanged: { code: string; name: string; ward: string; from: string; to: string }[];
    moved: { code: string; name: string; ward: string; from: string; to: string }[];
    bedsChanged: { code: string; name: string; ward: string; from: number; to: number }[];
  };
}

export interface HistoryData {
  snapshots: HistorySnapshot[];
}

export interface DatasetMeta {
  versionLabel: string;
  updatedAt: string;
  updatedAtIso?: string;
  sourceNote: string;
  counts?: {
    total: number;
    active: number;
    suspended: number;
    hospitals: number;
    clinicsWithBeds: number;
    clinicsNoBeds: number;
    clinicsTotal: number;
    naviMatched?: number;
    bfrMatched?: number;
    outpatientMatched?: number;
    dpcMatched?: number;
    schoolDistrictMatched?: number;
    hazardFlood?: number;
    hazardTsunami?: number;
    hazardLandslide?: number;
    onlineCare?: number;
    nightCare?: number;
    satPmCare?: number;
    sunHolCare?: number;
    fallbackCentroids?: number;
  };
  wardSummary?: Record<string, WardSummaryItem>;
  deptGroupCounts?: Record<string, number>;
  population?: PopulationMeta;
  futurePopulation?: FuturePopulationMeta;
  bfrSummary?: BfrRegionSummary;
  communityCareSummary?: CommunityCareSummary;
  schoolDistricts?: SchoolDistrictMeta;
  sources?: {
    kinkiListPage?: string;
    kinkiStdPage?: string;
    mhlwNaviPage?: string;
    mhlwVisionPage?: string;
    mhlwOutpatientPage?: string;
    mhlwDpcPage?: string;
    mhlwKaigoPage?: string;
    ipssFuturePopPage?: string;
    sakaiPopPage?: string;
    sakaiSchoolDistrictPage?: string;
    osakaSources?: Record<string, { title: string; as_of: string; urls: string[] }>;
  };
}

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface RadiusFilter {
  lat: number;
  lng: number;
  radiusMeters: number;
  label?: string;
}

export interface FilterState {
  selectedWard: string; // 'all' | ward name
  schoolDistrictType: SchoolDistrictType;
  selectedSchoolDistricts: string[]; // empty = all school districts
  categoryKeys: string[]; // empty = all facilities
  categoryMatchMode: 'AND' | 'OR';
  selectedTiers: LegendTierKey[]; // strict legend multi-select (empty = all)
  selectedDeptGroups: string[];
  deptMatchMode: 'OR' | 'AND';
  searchQuery: string;
  statusFilter: StatusFilter;
  hoursFilters: string[]; // 'night' | 'sat_am' | 'sat_pm' | 'sun_hol' | 'online_care' | 'after_hours'
  selectedStandardId: number | null;
  boundsFilter: MapBounds | null;
  radiusFilter: RadiusFilter | null;
}

export type ActiveTab = 'map' | 'list' | 'analytics';
export type BasemapId = 'gsi_pale' | 'gsi_std' | 'osm_std' | 'opnv_transit' | 'blank';

export type AnalyticsAxisKey =
  | 'ward'
  | 'elementary_district'
  | 'junior_high_district'
  | 'type'
  | 'tier'
  | 'status'
  | 'dept_group'
  | 'category_tag'
  | 'hours_flag'
  | 'hazard'
  | 'bed_func'
  | 'none';

export type AnalyticsMetricKey =
  | 'count'
  | 'total_beds'
  | 'row_pct'
  | 'col_pct'
  | 'per_100k_ward';

export type AnalyticsScope = 'filtered' | 'active_all' | 'all_incl_suspended';
export type AnalyticsMode = 'single' | 'crosstab';
export type AnalyticsChartType = 'bar' | 'donut' | 'stacked' | 'stacked100' | 'grouped';
export type AnalyticsSortOrder = 'default' | 'desc' | 'asc';

export interface CustomAnalyticsFilters {
  wards: string[];
  elementaryDistricts: string[];
  juniorHighDistricts: string[];
  types: string[];
  tiers: string[];
  deptGroups: string[];
  deptMatchMode: 'OR' | 'AND';
  categoryTags: string[];
  hoursFlags: string[];
  hazards: string[];
  bedFuncs: string[];
}

export interface CustomAnalyticsConfig {
  mode: AnalyticsMode;
  scope: AnalyticsScope;
  rowAxis: AnalyticsAxisKey;
  colAxis: AnalyticsAxisKey;
  metric: AnalyticsMetricKey;
  rowLimit: number; // 0 = all
  sortByTotal: boolean;
  sortOrder?: AnalyticsSortOrder;
  sortColumnKey?: string | null; // null = sort by row total; '__unique__' = unique count; '__beds__' = total beds; or a colKey
  selectedRowKeys: string[]; // empty = all items
  selectedColKeys: string[]; // empty = all items (top N)
  filters: CustomAnalyticsFilters;
  chartType: AnalyticsChartType;
  // Legacy optional fields kept for backward compatibility
  localWard?: string;
  localType?: string;
}

export interface CustomAnalyticsTable {
  mode: AnalyticsMode;
  rowAxis: AnalyticsAxisKey;
  colAxis: AnalyticsAxisKey;
  metric: AnalyticsMetricKey;
  chartType?: AnalyticsChartType;
  scopeLabel: string;
  filterSummary?: string;
  isRowMulti: boolean;
  isColMulti: boolean;
  totalFacilities: number;
  totalBeds: number;
  rows: {
    key: string;
    label: string;
    cells: Record<string, number>;
    rawCells: Record<string, number>;
    rowTotal: number;
    rowCellSum: number;
    rowRawCount: number;
    rowBeds: number;
    rowPctOfUnique: number;
    rowPctOfSum: number;
  }[];
  cols: {
    key: string;
    label: string;
    colTotal: number;
    colCellSum: number;
    colRawCount: number;
    colBeds: number;
  }[];
  grandTotal: number;
  grandCellSum: number;
  grandUniqueCount: number;
  maxCell: number;
}

export type ExportPageKind =
  | 'cover'
  | 'map'
  | 'seven_wards'
  | 'custom_analytics'
  | 'ward_summary'
  | 'dept_breakdown'
  | 'bfr'
  | 'crosstab'
  | 'hazard_bcp'
  | 'facility_list';

export interface ExportPageItem {
  id: string;
  kind: ExportPageKind;
  title: string;
  subtitle?: string;
  // Snapshot for 'map' / 'seven_wards' / 'facility_list'
  filterSnapshot?: FilterState;
  facilitiesSnapshot?: Facility[];
  filterDescSnapshot?: string;
  hazardsSnapshot?: HazardLayerId[];
  hazardOpacitySnapshot?: number;
  hazardHighContrastSnapshot?: boolean;
  wardColorFillSnapshot?: boolean;
  basemapSnapshot?: 'gsi_pale' | 'gsi_std' | 'blank';
  showHospitalLabelsSnapshot?: boolean;
  maxListRows?: number;
  // Snapshot for 'custom_analytics'
  analyticsConfig?: CustomAnalyticsConfig;
  analyticsTable?: CustomAnalyticsTable;
}

