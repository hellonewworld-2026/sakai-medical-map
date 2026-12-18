import * as XLSX from 'xlsx';
import type { Facility } from '../types/medical';
import { computeTier, WARD_ORDER } from '../constants/categories';

const ABBR_MAP: Record<string, string> = {
  内: '内科',
  精: '精神科',
  神: '神経科',
  神内: '脳神経内科',
  脳内: '脳神経内科',
  呼: '呼吸器科',
  呼内: '呼吸器内科',
  胃: '胃腸科',
  消: '消化器科',
  消胃: '消化器・胃腸科',
  循: '循環器科',
  小: '小児科',
  外: '外科',
  整外: '整形外科',
  形外: '形成外科',
  美外: '美容外科',
  脳外: '脳神経外科',
  呼外: '呼吸器外科',
  心外: '心臓血管外科',
  小外: '小児外科',
  皮ひ: '皮膚泌尿器科',
  皮: '皮膚科',
  ひ: '泌尿器科',
  性: '性病科',
  こう: '肛門科',
  産婦: '産婦人科',
  産: '産科',
  婦: '婦人科',
  眼: '眼科',
  耳い: '耳鼻いんこう科',
  耳: '耳鼻いんこう科',
  気食: '気管食道科',
  リハ: 'リハビリテーション科',
  放: '放射線科',
  麻: '麻酔科',
  心内: '心療内科',
  リウ: 'リウマチ科',
  アレ: 'アレルギー科',
  病理: '病理診断科',
  臨床: '臨床検査科',
  救命: '救急科',
  歯: '歯科',
  矯歯: '矯正歯科',
  小歯: '小児歯科',
  歯外: '歯科口腔外科',
  透析: '人工透析内科',
  和漢: '漢方内科',
  胸外: '胸部外科',
};

const GROUP_RULES: { key: string; kws: string[]; excludeOnly?: string[] }[] = [
  {
    key: 'naika',
    kws: ['内科', '総合診療', '老年内科', '感染症内科', '血液内科', '腫瘍内科', '睡眠障害内科', '漢方内科'],
    excludeOnly: [
      '心療内科',
      '脳神経内科',
      '神経内科',
      '呼吸器内科',
      '消化器内科',
      '循環器内科',
      '糖尿病',
      '内分泌',
      '代謝',
      '腎臓内科',
      '人工透析内科',
      '緩和ケア内科',
      'ペインクリニック内科',
    ],
  },
  { key: 'shokaki', kws: ['消化器', '胃腸', '内視鏡', '肝臓', '肝胆膵'] },
  { key: 'junkanki', kws: ['循環器', '心臓リハビリ'] },
  { key: 'kokyuki', kws: ['呼吸器', '気管食道'] },
  { key: 'tonyobyo', kws: ['糖尿病', '内分泌', '代謝'] },
  { key: 'jinzo', kws: ['腎臓', '透析'] },
  { key: 'shinkei_naika', kws: ['脳神経内科', '神経内科'] },
  { key: 'shonika', kws: ['小児科', '小児外科', '小児耳鼻', '小児精神', '児童精神'] },
  {
    key: 'geka',
    kws: ['外科'],
    excludeOnly: [
      '整形外科',
      '形成外科',
      '美容外科',
      '脳神経外科',
      '心臓血管外科',
      '呼吸器外科',
      '小児外科',
      '歯科口腔外科',
      '肛門外科',
      '頭頸部外科',
      '頭頚部外科',
      '緩和ケア外科',
    ],
  },
  { key: 'seikei', kws: ['整形外科'] },
  { key: 'noge', kws: ['脳神経外科'] },
  { key: 'keisei', kws: ['形成外科', '美容外科'] },
  { key: 'shinzou_kokyu_geka', kws: ['心臓血管外科', '血管外科', '呼吸器外科', '胸部外科'] },
  { key: 'sanfujinka', kws: ['産婦人科', '産科', '婦人科'] },
  { key: 'ganka', kws: ['眼科'] },
  { key: 'jibika', kws: ['耳鼻いんこう', '耳鼻咽喉', '頭頸部', '頭頚部'] },
  { key: 'hifuka', kws: ['皮膚'] },
  { key: 'hinyoki', kws: ['泌尿器', '性病科'] },
  { key: 'seishin', kws: ['精神科', '心療内科', '神経科'] },
  { key: 'riha', kws: ['リハビリテーション'] },
  { key: 'allergy_rheum', kws: ['アレルギー', 'リウマチ', '膠原病'] },
  { key: 'houshasen', kws: ['放射線'] },
  { key: 'masui', kws: ['麻酔科', 'ペインクリニック'] },
  { key: 'kanwa', kws: ['緩和ケア'] },
  { key: 'kyukyu', kws: ['救急科'] },
  { key: 'koumon', kws: ['肛門'] },
  { key: 'other_dept', kws: ['病理', '臨床検査', '漢方', '歯科'] },
];

const WARD_CENTROIDS: Record<string, [number, number]> = {
  堺区: [34.5733, 135.483],
  北区: [34.5695, 135.512],
  西区: [34.534, 135.459],
  中区: [34.525, 135.495],
  東区: [34.5345, 135.534],
  美原区: [34.544, 135.565],
  南区: [34.488, 135.505],
};

function nfkc(s: string): string {
  return (s || '').normalize('NFKC').trim();
}

function extractWard(addr: string): string {
  const a = nfkc(addr);
  for (const w of WARD_ORDER) {
    if (a.includes(`堺市${w}`) || a.includes(w)) return w;
  }
  return '堺区';
}

export function classifyDeptGroups(departments: string[]): string[] {
  const groups: string[] = [];
  for (const rule of GROUP_RULES) {
    const matched = departments.some((d) => {
      if (rule.excludeOnly?.some((ex) => d.includes(ex))) {
        if (
          rule.key === 'naika' &&
          d !== '内科' &&
          !['総合診療', '老年内科', '感染症内科', '血液内科', '腫瘍内科', '睡眠障害内科', '漢方内科'].some((k) =>
            d.includes(k)
          )
        ) {
          return false;
        }
        if (rule.key === 'geka' && d !== '外科' && !d.includes('乳腺')) {
          return false;
        }
      }
      return rule.kws.some((kw) => d.includes(kw));
    });
    if (matched) groups.push(rule.key);
  }
  return groups;
}

export interface KinkiImportResult {
  kind: 'kikanzentai' | 'sisetukijun';
  asOfLabel: string;
  updatedCount: number;
  addedCount: number;
  facilities: Facility[];
}

/**
 * ブラウザ上で近畿厚生局のExcel (.xlsx) を読み込み、現在の施設データへマージ更新する
 * - コード内容別医療機関一覧表（kikanzentai_osaka_ika.xlsx）
 * - 届出受理医療機関名簿（sisetukijun_osaka_ika.xlsx）
 * の両方を自動判別します。
 */
export async function importKinkiExcelFile(
  file: File,
  existingFacilities: Facility[]
): Promise<KinkiImportResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });

  // Detect file type
  const headerSample = rows.slice(0, 8).map((r) => r.map((c) => String(c ?? '')).join(' ')).join('\n');
  const isSisetukijun = headerSample.includes('受理届出名称') || headerSample.includes('医療機関番号');
  const asOfMatch = headerSample.match(/令和\s*[0-9０-９]+年\s*[0-9０-９]+月\s*[0-9０-９]+日\s*現在/);
  const asOfLabel = asOfMatch ? nfkc(asOfMatch[0]).replace(/\s+/g, '') : '';

  const byCode = new Map<string, Facility>(
    existingFacilities.map((f) => [f.code, { ...f, tags: [...f.tags], labels: [...f.labels], departments: [...f.departments] }])
  );

  if (isSisetukijun) {
    // Parse 施設基準届出状況
    let headerIdx: Record<string, number> | null = null;
    const stdsMap = new Map<string, string[]>();

    for (const row of rows) {
      if (!headerIdx) {
        const strs = row.map((c) => String(c ?? '').trim());
        if (strs.includes('医療機関番号') && strs.includes('受理届出名称')) {
          headerIdx = {};
          strs.forEach((s, i) => {
            headerIdx![s] = i;
          });
        }
        continue;
      }
      const addr = String(row[headerIdx['医療機関所在地（住所）'] ?? 9] ?? '');
      if (!addr.includes('堺市')) continue;
      const code = nfkc(String(row[headerIdx['医療機関番号'] ?? 4] ?? '')).replace(/-/g, '').padStart(7, '0');
      const std = String(row[headerIdx['受理届出名称'] ?? 13] ?? '').trim();
      if (!code || !std) continue;
      const arr = stdsMap.get(code) || [];
      arr.push(std);
      stdsMap.set(code, arr);
    }

    let updatedCount = 0;
    const stdTagsToRefresh = [
      'dialysis',
      'dialysis_intro23',
      'dialysis_home_hd',
      'dialysis_pd',
      'home_back',
      'home_support_hosp',
      'home_support_clinic',
      'kaifukuki',
      'chiiki_care_ward',
      'kanwa',
      'chiiki_houkatsu_clinic',
      'ped_primary_clinic',
    ];

    for (const [code, stds] of stdsMap.entries()) {
      const f = byCode.get(code);
      if (!f) continue;
      updatedCount++;
      const isHospital = f.type === '病院';
      const nextTags = new Set(f.tags.filter((t) => !stdTagsToRefresh.includes(t)));
      const dialysisStds = stds.filter(
        (s) =>
          s.includes('人工腎臓') ||
          s.includes('導入期加算') ||
          s.includes('透析液水質確保') ||
          s.includes('在宅血液透析') ||
          s.includes('在宅自己腹膜灌流')
      );
      if (dialysisStds.some((s) => s.includes('人工腎臓') || s.includes('導入期加算') || s.includes('在宅血液透析') || s.includes('在宅自己腹膜灌流'))) {
        nextTags.add('dialysis');
      }
      if (stds.some((s) => s.includes('在宅療養後方支援病院'))) nextTags.add('home_back');
      if (isHospital && stds.some((s) => s.includes('在宅療養支援病院'))) nextTags.add('home_support_hosp');
      if (!isHospital && stds.some((s) => s.includes('在宅療養支援診療所'))) nextTags.add('home_support_clinic');
      if (stds.some((s) => s.includes('回復期リハビリテーション病棟'))) nextTags.add('kaifukuki');
      if (stds.some((s) => s.includes('地域包括ケア病棟') || s.includes('地域包括ケア入院医療管理料'))) nextTags.add('chiiki_care_ward');
      if (stds.some((s) => s.includes('緩和ケア病棟'))) nextTags.add('kanwa');
      if (!isHospital && stds.some((s) => s.includes('地域包括診療料') || s.includes('地域包括診療加算'))) nextTags.add('chiiki_houkatsu_clinic');
      if (!isHospital && stds.some((s) => s.includes('小児かかりつけ診療料'))) nextTags.add('ped_primary_clinic');

      f.tags = Array.from(nextTags).sort();
      f.dialysis_stds = Array.from(new Set(dialysisStds));
      f.highlight_stds = Array.from(
        new Set(
          stds.filter((s) =>
            ['人工腎臓', '導入期加算', '透析液水質確保', '在宅血液透析', '救命救急入院料', '特定集中治療室', 'ハイケアユニット', '脳卒中ケアユニット', '回復期リハビリテーション病棟', '地域包括ケア病棟', '緩和ケア病棟', '在宅療養後方支援', '在宅療養支援', '地域包括診療', '小児かかりつけ'].some(
              (p) => s.includes(p)
            )
          )
        )
      );
      f.tier = computeTier(f);
    }

    return {
      kind: 'sisetukijun',
      asOfLabel,
      updatedCount,
      addedCount: 0,
      facilities: Array.from(byCode.values()),
    };
  }

  // Parse コード内容別医療機関一覧表 (kikanzentai_osaka_ika.xlsx)
  interface RawRec {
    code: string;
    name: string;
    zip: string;
    address: string;
    ward: string;
    tel: string;
    kindRaw: string;
    beds: string[];
    totalBeds: number;
    pendingBedLabel: string;
    deptTokens: string[];
    status: string;
  }

  const parsed: RawRec[] = [];
  let cur: RawRec | null = null;

  const normalizeBedLabel = (raw: string): string => {
    const tn = nfkc(raw);
    if (tn.includes('感染')) return '感染症';
    for (const base of ['一般', '療養', '精神', '結核']) {
      if (tn.startsWith(base)) return base;
    }
    return tn;
  };

  const consumeCol8 = (rec: RawRec, text: string) => {
    const t = text.trim();
    if (!t) return;
    const tn = nfkc(t);
    const mBed = tn.match(/^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?\s+([\d,]+)$/);
    if (mBed) {
      const cnt = parseInt(mBed[2].replace(/,/g, ''), 10);
      rec.beds.push(`${normalizeBedLabel(tn)} ${cnt}`);
      rec.totalBeds += cnt;
      rec.pendingBedLabel = '';
      return;
    }
    if (/^(一般|療養|精神|結核|感染)(?:[（(][^）)]+[）)])?$/.test(tn)) {
      rec.pendingBedLabel = normalizeBedLabel(tn);
      return;
    }
    if (rec.pendingBedLabel && /^[\d,]+$/.test(tn)) {
      const cnt = parseInt(tn.replace(/,/g, ''), 10);
      rec.beds.push(`${rec.pendingBedLabel} ${cnt}`);
      rec.totalBeds += cnt;
      rec.pendingBedLabel = '';
      return;
    }
    rec.pendingBedLabel = '';
    if (/^(令和|平成|昭和|令|平|昭)\s*\d+/.test(tn)) return;
    for (const tok of t.split(/[\s　、,]+/)) {
      const clean = tok.trim();
      if (!clean || /^[\d,]+$/.test(clean)) continue;
      if (/^(一般|療養|精神|結核|感染)/.test(nfkc(clean))) continue;
      rec.deptTokens.push(clean);
    }
  };

  for (const row of rows) {
    const c0 = String(row[0] ?? '').trim();
    const c1 = String(row[1] ?? '').trim();
    if (/^\d+$/.test(c0) && /^\d{2}-\d{5}/.test(c1)) {
      if (cur) parsed.push(cur);
      const addrRaw = String(row[3] ?? '').trim();
      const zm = addrRaw.match(/^〒\s*([0-9０-９]{3}[-－ー][0-9０-９]{4})\s*(.*)$/);
      const zip = zm ? nfkc(zm[1]).replace(/[−ー]/g, '-') : '';
      const address = zm ? zm[2].trim() : addrRaw;
      cur = {
        code: c1.replace(/-/g, '').trim(),
        name: String(row[2] ?? '').trim().replace(/[\s　]+/g, ' '),
        zip,
        address,
        ward: extractWard(address),
        tel: nfkc(String(row[4] ?? '')),
        kindRaw: String(row[9] ?? '').trim(),
        beds: [],
        totalBeds: 0,
        pendingBedLabel: '',
        deptTokens: [],
        status: '現存',
      };
      consumeCol8(cur, String(row[8] ?? ''));
    } else if (cur) {
      if (c0.includes('コード内容別医療機関一覧表') || c0.startsWith('[令和')) continue;
      const c9 = String(row[9] ?? '').trim();
      if (c9 === '現存' || c9 === '休止') cur.status = c9;
      consumeCol8(cur, String(row[8] ?? ''));
    }
  }
  if (cur) parsed.push(cur);

  const sakaiRecs = parsed.filter((r) => r.address.includes('堺市'));
  let updatedCount = 0;
  let addedCount = 0;

  for (const r of sakaiRecs) {
    const isHosp = ['病院', '地域支援', '特定機能'].includes(r.kindRaw) || r.totalBeds >= 20;
    const fType = isHosp ? '病院' : r.totalBeds > 0 ? '有床診療所' : '診療所';
    const expandedDepts = Array.from(new Set(r.deptTokens.map((t) => ABBR_MAP[nfkc(t)] || nfkc(t))));
    const prev = byCode.get(r.code);

    if (prev) {
      updatedCount++;
      const mergedDepts = expandedDepts.length > 0 ? Array.from(new Set([...prev.departments, ...expandedDepts])) : prev.departments;
      prev.name = r.name;
      prev.zip = r.zip || prev.zip;
      prev.address = r.address;
      prev.ward = r.ward;
      prev.tel = r.tel || prev.tel;
      prev.type = fType;
      prev.status = r.status;
      prev.beds = r.beds.join('／');
      prev.total_beds = r.totalBeds;
      prev.departments = mergedDepts;
      prev.dept_groups = classifyDeptGroups(mergedDepts);
      prev.tier = computeTier(prev);
    } else {
      addedCount++;
      const [lat, lng] = WARD_CENTROIDS[r.ward] || [34.5733, 135.483];
      const baseTags = isHosp ? ['hospital'] : fType === '有床診療所' ? ['clinic', 'clinic_with_beds', 'major_clinic'] : ['clinic', 'general_clinic'];
      const nf: Facility = {
        code: r.code,
        name: r.name,
        zip: r.zip,
        address: r.address,
        ward: r.ward,
        tel: r.tel,
        type: fType,
        status: r.status,
        beds: r.beds.join('／'),
        total_beds: r.totalBeds,
        departments: expandedDepts,
        dept_groups: classifyDeptGroups(expandedDepts),
        tags: baseTags,
        labels: fType === '有床診療所' ? [`有床診療所（${r.beds.join('／')}）`] : [],
        dialysis_stds: [],
        highlight_stds: [],
        start_dates: {},
        tier: 'general_clinic',
        lat,
        lng,
        geo_source: 'browser_excel_import',
      };
      nf.tier = computeTier(nf);
      byCode.set(r.code, nf);
    }
  }

  return {
    kind: 'kikanzentai',
    asOfLabel,
    updatedCount,
    addedCount,
    facilities: Array.from(byCode.values()),
  };
}
