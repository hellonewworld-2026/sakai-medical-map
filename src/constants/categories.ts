import type { Facility, FacilityTier } from '../types/medical';

export const WARD_ORDER = ['堺区', '北区', '西区', '中区', '東区', '美原区', '南区'] as const;

export const WARD_COLORS: Record<string, string> = {
  '堺区': '#2563eb',
  '北区': '#10b981',
  '西区': '#06b6d4',
  '中区': '#8b5cf6',
  '東区': '#f59e0b',
  '美原区': '#ec4899',
  '南区': '#6366f1',
};

export const WARD_LABEL_POS: Record<string, [number, number]> = {
  '堺区': [34.579, 135.456],
  '北区': [34.576, 135.523],
  '西区': [34.533, 135.448],
  '中区': [34.522, 135.492],
  '東区': [34.536, 135.536],
  '美原区': [34.544, 135.571],
  '南区': [34.467, 135.508],
};

export interface DeptGroupDef {
  key: string;
  label: string;
  shortLabel: string;
  color: string;
}

export const DEPT_GROUPS: DeptGroupDef[] = [
  { key: 'naika', label: '内科', shortLabel: '内科', color: '#2563eb' },
  { key: 'shokaki', label: '消化器・胃腸科', shortLabel: '消化器', color: '#0284c7' },
  { key: 'junkanki', label: '循環器科', shortLabel: '循環器', color: '#dc2626' },
  { key: 'kokyuki', label: '呼吸器科', shortLabel: '呼吸器', color: '#0891b2' },
  { key: 'tonyobyo', label: '糖尿病・内分泌・代謝', shortLabel: '糖尿病・内分泌', color: '#d97706' },
  { key: 'jinzo', label: '腎臓・透析', shortLabel: '腎臓・透析', color: '#0d9488' },
  { key: 'shinkei_naika', label: '脳神経内科', shortLabel: '脳神経内科', color: '#4f46e5' },
  { key: 'shonika', label: '小児科', shortLabel: '小児科', color: '#ec4899' },
  { key: 'geka', label: '外科・乳腺・胸部', shortLabel: '外科', color: '#b91c1c' },
  { key: 'seikei', label: '整形外科', shortLabel: '整形外科', color: '#ea580c' },
  { key: 'noge', label: '脳神経外科', shortLabel: '脳神経外科', color: '#7c3aed' },
  { key: 'keisei', label: '形成・美容外科', shortLabel: '形成・美容', color: '#db2777' },
  { key: 'shinzou_kokyu_geka', label: '心臓血管・呼吸器外科', shortLabel: '心外・呼外', color: '#991b1b' },
  { key: 'sanfujinka', label: '産婦人科・産科・婦人科', shortLabel: '産婦人科', color: '#e11d48' },
  { key: 'ganka', label: '眼科', shortLabel: '眼科', color: '#059669' },
  { key: 'jibika', label: '耳鼻いんこう科', shortLabel: '耳鼻咽喉科', color: '#16a34a' },
  { key: 'hifuka', label: '皮膚科', shortLabel: '皮膚科', color: '#ca8a04' },
  { key: 'hinyoki', label: '泌尿器科', shortLabel: '泌尿器科', color: '#0369a1' },
  { key: 'seishin', label: '精神科・心療内科', shortLabel: '精神・心療', color: '#7e22ce' },
  { key: 'riha', label: 'リハビリテーション科', shortLabel: 'リハビリ', color: '#0f766e' },
  { key: 'allergy_rheum', label: 'アレルギー・リウマチ科', shortLabel: 'アレルギー・リウマチ', color: '#65a30d' },
  { key: 'houshasen', label: '放射線科', shortLabel: '放射線', color: '#475569' },
  { key: 'masui', label: '麻酔科・ペイン', shortLabel: '麻酔・ペイン', color: '#64748b' },
  { key: 'kanwa', label: '緩和ケア', shortLabel: '緩和ケア', color: '#9333ea' },
  { key: 'kyukyu', label: '救急科', shortLabel: '救急科', color: '#ef4444' },
  { key: 'koumon', label: '肛門科', shortLabel: '肛門科', color: '#9a3412' },
  { key: 'other_dept', label: '病理・検査・漢方・他', shortLabel: '漢方・その他', color: '#64748b' },
];

export const DEPT_GROUP_MAP: Record<string, DeptGroupDef> = Object.fromEntries(
  DEPT_GROUPS.map((d) => [d.key, d])
);

export const TAG_CATALOG: { tag: string; label: string; group: string }[] = [
  { tag: 'disaster_base', label: '地域災害拠点病院', group: '救急・災害' },
  { tag: 'municipal_disaster', label: '市町村災害医療センター', group: '救急・災害' },
  { tag: 'emergency_3', label: '救命救急センター（三次救急）', group: '救急・災害' },
  { tag: 'emergency_general', label: '救急告示病院（一般）', group: '救急・災害' },
  { tag: 'emergency_psych', label: '精神科救急告示病院', group: '救急・災害' },
  { tag: 'emergency_dialysis', label: '緊急透析対応', group: '救急・災害' },
  { tag: 'disaster_coop', label: '災害医療協力病院', group: '救急・災害' },
  { tag: 'emergency_primary_center', label: '急病診療センター（初期救急）', group: '救急・災害' },
  { tag: 'non_emerg_coop', label: '初期救急協力診療所（非告示）', group: '救急・災害' },
  { tag: 'advanced_treatment', label: '特定機能病院', group: '医療計画・拠点' },
  { tag: 'regional_support', label: '地域医療支援病院', group: '医療計画・拠点' },
  { tag: 'cancer_national', label: '地域がん診療連携拠点病院（国指定）', group: '医療計画・拠点' },
  { tag: 'cancer_pref', label: '大阪府がん診療拠点病院', group: '医療計画・拠点' },
  { tag: 'referral_focused', label: '紹介受診重点医療機関', group: '医療計画・拠点' },
  { tag: 'perinatal', label: '地域周産期母子医療センター', group: '医療計画・拠点' },
  { tag: 'pediatric_core', label: '小児中核病院', group: '医療計画・拠点' },
  { tag: 'pediatric_regional', label: '小児地域医療センター', group: '医療計画・拠点' },
  { tag: 'home_back', label: '在宅療養後方支援病院', group: '医療計画・拠点' },
  { tag: 'dementia', label: '認知症疾患医療センター', group: '医療計画・拠点' },
  { tag: 'infectious', label: '感染症指定医療機関（第二種）', group: '医療計画・拠点' },
  { tag: 'tuberculosis', label: '結核病床を有する病院', group: '医療計画・拠点' },
  { tag: 'home_support_hosp', label: '在宅療養支援病院', group: '病棟・在宅' },
  { tag: 'kaifukuki', label: '回復期リハビリテーション病棟', group: '病棟・在宅' },
  { tag: 'chiiki_care_ward', label: '地域包括ケア病棟', group: '病棟・在宅' },
  { tag: 'kanwa', label: '緩和ケア病棟', group: '病棟・在宅' },
  { tag: 'psych_hospital', label: '精神科病院', group: '病棟・在宅' },
  { tag: 'dialysis', label: '透析実施・管理', group: '透析・かかりつけ' },
  { tag: 'home_support_clinic', label: '在宅療養支援診療所', group: '透析・かかりつけ' },
  { tag: 'chiiki_houkatsu_clinic', label: '地域包括診療届出', group: '透析・かかりつけ' },
  { tag: 'ped_primary_clinic', label: '小児かかりつけ診療所', group: '透析・かかりつけ' },
  { tag: 'online_care', label: 'オンライン診療（情報通信機器）', group: '透析・かかりつけ' },
  { tag: 'after_hours', label: '時間外対応体制加算', group: '透析・かかりつけ' },
  { tag: 'enhanced_primary', label: '機能強化加算（かかりつけ）', group: '透析・かかりつけ' },
  { tag: 'bfr_highly_acute', label: '高度急性期病床（病床機能報告）', group: '病棟・在宅' },
  { tag: 'bfr_acute', label: '急性期病床（病床機能報告）', group: '病棟・在宅' },
  { tag: 'bfr_recovery', label: '回復期病床（病床機能報告）', group: '病棟・在宅' },
  { tag: 'bfr_chronic', label: '慢性期病床（病床機能報告）', group: '病棟・在宅' },
];

export interface CategoryDef {
  key: string;
  label: string;
  group: 'basic' | 'emergency' | 'plan' | 'wards' | 'specialty';
  accent: string;
  match: (f: Facility) => boolean;
}

export const CATEGORY_GROUPS: { key: CategoryDef['group']; title: string; accent: string }[] = [
  { key: 'basic', title: '施設区分（全医科データ）', accent: 'slate' },
  { key: 'emergency', title: '救急・災害医療', accent: 'red' },
  { key: 'plan', title: '医療計画上の指定・拠点', accent: 'indigo' },
  { key: 'wards', title: '病床機能・病棟（病院・有床診）', accent: 'blue' },
  { key: 'specialty', title: '透析・かかりつけ・オンライン', accent: 'teal' },
];

export const ALL_CATEGORIES: CategoryDef[] = [
  // Basic
  { key: 'all', label: '全医科施設', group: 'basic', accent: 'slate', match: () => true },
  { key: 'hospital', label: '全病院', group: 'basic', accent: 'slate', match: (f) => f.type === '病院' },
  { key: 'clinic_with_beds', label: '有床診療所', group: 'basic', accent: 'slate', match: (f) => f.type === '有床診療所' },
  { key: 'major_clinic', label: '主要機能診療所', group: 'basic', accent: 'slate', match: (f) => f.type !== '病院' && f.tags.includes('major_clinic') },
  { key: 'clinic_all', label: '全診療所', group: 'basic', accent: 'slate', match: (f) => f.type !== '病院' },
  { key: 'suspended', label: '休止医療機関', group: 'basic', accent: 'slate', match: (f) => f.status === '休止' },

  // Emergency & Disaster
  { key: 'disaster_base', label: '災害拠点病院', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('disaster_base') },
  { key: 'emergency_3', label: '救命救急センター', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('emergency_3') },
  { key: 'emergency_general', label: '一般救急告示病院', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('emergency_general') },
  { key: 'emergency_all', label: '救急告示(精神含)', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('emergency_general') || f.tags.includes('emergency_psych') },
  { key: 'emergency_primary_center', label: '急病診療センター', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('emergency_primary_center') },
  { key: 'emergency_dialysis', label: '緊急透析対応', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('emergency_dialysis') },
  { key: 'disaster_coop', label: '災害医療協力病院', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('disaster_coop') },
  { key: 'non_emerg_coop', label: '初期救急協力診', group: 'emergency', accent: 'red', match: (f) => f.tags.includes('non_emerg_coop') },

  // Medical Plan
  { key: 'advanced_treatment', label: '特定機能病院', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('advanced_treatment') },
  { key: 'regional_support', label: '地域医療支援病院', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('regional_support') },
  { key: 'cancer', label: 'がん診療拠点病院', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('cancer') || f.tags.includes('cancer_national') || f.tags.includes('cancer_pref') },
  { key: 'referral_focused', label: '紹介受診重点機関', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('referral_focused') },
  { key: 'perinatal_ped', label: '周産期・小児拠点', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('perinatal') || f.tags.includes('pediatric') || f.tags.includes('pediatric_core') || f.tags.includes('pediatric_regional') },
  { key: 'home_back', label: '在宅療養後方支援', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('home_back') },
  { key: 'dementia', label: '認知症疾患センター', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('dementia') },
  { key: 'inf_tb', label: '感染症・結核指定', group: 'plan', accent: 'indigo', match: (f) => f.tags.includes('infectious') || f.tags.includes('tuberculosis') },

  // Wards & Hospital Home Care + BFR
  { key: 'bfr_highly_acute', label: '高度急性期（機能報告）', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('bfr_highly_acute') || (f.bed_func?.highly_acute ?? 0) > 0 },
  { key: 'bfr_acute', label: '急性期（機能報告）', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('bfr_acute') || (f.bed_func?.acute ?? 0) > 0 },
  { key: 'bfr_recovery', label: '回復期（機能報告）', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('bfr_recovery') || (f.bed_func?.recovery ?? 0) > 0 },
  { key: 'bfr_chronic', label: '慢性期（機能報告）', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('bfr_chronic') || (f.bed_func?.chronic ?? 0) > 0 },
  { key: 'home_support_hosp', label: '在宅療養支援病院', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('home_support_hosp') },
  { key: 'kaifukuki', label: '回復期リハ病棟', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('kaifukuki') },
  { key: 'chiiki_care_ward', label: '地域包括ケア病棟', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('chiiki_care_ward') },
  { key: 'kanwa', label: '緩和ケア病棟', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('kanwa') },
  { key: 'psych_hospital', label: '精神科病院', group: 'wards', accent: 'blue', match: (f) => f.tags.includes('psych_hospital') },

  // Specialty & Primary Clinics & Online Care
  { key: 'dialysis', label: '透析実施・管理', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('dialysis') },
  { key: 'online_care', label: 'オンライン診療届出', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('online_care') },
  { key: 'after_hours', label: '時間外対応体制加算', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('after_hours') },
  { key: 'enhanced_primary', label: '機能強化加算', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('enhanced_primary') },
  { key: 'home_support_clinic', label: '在宅療養支援診', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('home_support_clinic') },
  { key: 'chiiki_houkatsu_clinic', label: '地域包括診療届出', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('chiiki_houkatsu_clinic') },
  { key: 'ped_primary_clinic', label: '小児かかりつけ診', group: 'specialty', accent: 'teal', match: (f) => f.tags.includes('ped_primary_clinic') },
];

export function getCategoryDef(key: string): CategoryDef {
  return ALL_CATEGORIES.find((c) => c.key === key) || ALL_CATEGORIES[0];
}

export const TIER_LEGEND: { tier: FacilityTier; label: string; fill: string; radius: number }[] = [
  { tier: 'disaster_tertiary', label: '災害拠点・救命救急センター', fill: '#dc2626', radius: 9.5 },
  { tier: 'emergency_general', label: '一般救急告示病院（二次）', fill: '#1d4ed8', radius: 7.5 },
  { tier: 'emergency_psych', label: '精神科救急告示病院', fill: '#7c3aed', radius: 7.5 },
  { tier: 'emergency_primary_center', label: '急病診療センター（初期救急）', fill: '#ea580c', radius: 6.5 },
  { tier: 'other_hospital', label: 'その他病院', fill: '#475569', radius: 6.5 },
  { tier: 'dialysis_clinic', label: '透析実施クリニック', fill: '#0d9488', radius: 6 },
  { tier: 'major_clinic', label: '有床・主要機能診療所', fill: '#f59e0b', radius: 5 },
  { tier: 'general_clinic', label: '一般医科診療所', fill: '#22c55e', radius: 4.2 },
];

export const TIER_STYLE_MAP: Record<FacilityTier, { fill: string; radius: number; label: string }> =
  Object.fromEntries(TIER_LEGEND.map((t) => [t.tier, { fill: t.fill, radius: t.radius, label: t.label }])) as Record<
    FacilityTier,
    { fill: string; radius: number; label: string }
  >;

export function computeTier(f: Facility): FacilityTier {
  const t = f.tags || [];
  if (t.includes('disaster_base') || t.includes('emergency_3')) return 'disaster_tertiary';
  if (t.includes('emergency_general')) return 'emergency_general';
  if (t.includes('emergency_psych')) return 'emergency_psych';
  if (t.includes('emergency_primary_center')) return 'emergency_primary_center';
  if (f.type === '病院') return 'other_hospital';
  if (t.includes('dialysis')) return 'dialysis_clinic';
  if (f.type === '有床診療所' || t.includes('major_clinic') || t.includes('home_support_clinic') || t.includes('chiiki_houkatsu_clinic') || t.includes('ped_primary_clinic') || t.includes('non_emerg_coop')) {
    return 'major_clinic';
  }
  return 'general_clinic';
}

export function badgeColorClasses(label: string): string {
  if (label.includes('災害拠点') || label.includes('救命救急')) return 'bg-red-100 text-red-800 border-red-200';
  if (label.includes('急病診療センター')) return 'bg-orange-100 text-orange-900 border-orange-300';
  if (label.includes('精神科救急') || label.includes('認知症')) return 'bg-purple-100 text-purple-800 border-purple-200';
  if (label.includes('救急告示') || label.includes('緊急透析')) return 'bg-blue-100 text-blue-800 border-blue-200';
  if (label.includes('地域医療支援') || label.includes('特定機能') || label.includes('がん') || label.includes('紹介受診重点')) {
    return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  }
  if (label.includes('透析')) return 'bg-teal-100 text-teal-800 border-teal-200';
  if (label.includes('周産期') || label.includes('小児')) return 'bg-pink-100 text-pink-800 border-pink-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function labelToCategoryKey(label: string): string {
  if (label.includes('災害拠点')) return 'disaster_base';
  if (label.includes('救命救急')) return 'emergency_3';
  if (label.includes('急病診療センター')) return 'emergency_primary_center';
  if (label.includes('緊急透析')) return 'emergency_dialysis';
  if (label.includes('精神科救急')) return 'emergency_all';
  if (label.includes('救急告示')) return 'emergency_general';
  if (label.includes('初期救急協力')) return 'non_emerg_coop';
  if (label.includes('災害医療協力') || label.includes('市町村災害医療')) return 'disaster_coop';
  if (label.includes('特定機能')) return 'advanced_treatment';
  if (label.includes('地域医療支援')) return 'regional_support';
  if (label.includes('がん')) return 'cancer';
  if (label.includes('紹介受診重点')) return 'referral_focused';
  if (label.includes('周産期') || label.includes('小児中核') || label.includes('小児地域')) return 'perinatal_ped';
  if (label.includes('在宅療養後方支援')) return 'home_back';
  if (label.includes('在宅療養支援病院')) return 'home_support_hosp';
  if (label.includes('認知症')) return 'dementia';
  if (label.includes('感染症') || label.includes('結核')) return 'inf_tb';
  if (label.includes('精神科病院')) return 'psych_hospital';
  if (label.includes('透析')) return 'dialysis';
  if (label.includes('有床診療所')) return 'clinic_with_beds';
  if (label.includes('在宅療養支援診療所')) return 'home_support_clinic';
  if (label.includes('地域包括診療')) return 'chiiki_houkatsu_clinic';
  if (label.includes('小児かかりつけ')) return 'ped_primary_clinic';
  return 'all';
}
