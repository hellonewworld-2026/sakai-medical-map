export type FacilityType = '病院' | '有床診療所' | '診療所';

export type FacilityTier =
  | 'disaster_tertiary'
  | 'emergency_general'
  | 'emergency_psych'
  | 'other_hospital'
  | 'dialysis_clinic'
  | 'major_clinic'
  | 'general_clinic';

export type StatusFilter = 'all' | 'active' | 'suspended';
export type PageOrientation = 'landscape' | 'portrait';
export type ExportPreset = 'full' | 'map_only' | 'stats_only' | 'list_only' | 'custom';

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
  start_dates: Record<string, string>;
  website?: string;
  closed_days?: string[];
  doctors_ft?: number;
  doctors_pt?: number;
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
    fallbackCentroids?: number;
  };
  wardSummary?: Record<string, WardSummaryItem>;
  deptGroupCounts?: Record<string, number>;
  sources?: {
    kinkiListPage?: string;
    kinkiStdPage?: string;
    mhlwNaviPage?: string;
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
  categoryKey: string;
  selectedDeptGroups: string[];
  deptMatchMode: 'OR' | 'AND';
  searchQuery: string;
  statusFilter: StatusFilter;
  boundsFilter: MapBounds | null;
  radiusFilter: RadiusFilter | null;
}

export type ActiveTab = 'map' | 'list' | 'analytics';
export type BasemapId = 'gsi_pale' | 'gsi_std' | 'esri_street' | 'blank';
