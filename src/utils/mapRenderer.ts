import type { ChoroplethMode, Facility, HazardLayerId } from '../types/medical';
import { computeTier, TIER_LEGEND, TIER_STYLE_MAP, WARD_COLORS, WARD_LABEL_POS, WARD_ORDER } from '../constants/categories';

export const HAZARD_LAYERS: {
  id: HazardLayerId;
  label: string;
  shortLabel: string;
  url: string;
  color: string;
  maxNativeZoom: number;
}[] = [
  {
    id: 'flood',
    label: '洪水浸水想定（想定最大規模）',
    shortLabel: '洪水浸水',
    url: 'https://disaportaldata.gsi.go.jp/raster/01_flood_l2_shinsuishin_data/{z}/{x}/{y}.png',
    color: '#0284c7',
    maxNativeZoom: 17,
  },
  {
    id: 'tsunami',
    label: '津波浸水想定',
    shortLabel: '津波浸水',
    url: 'https://disaportaldata.gsi.go.jp/raster/04_tsunami_newlegend_data/{z}/{x}/{y}.png',
    color: '#7c3aed',
    maxNativeZoom: 17,
  },
  {
    id: 'landslide',
    label: '土砂災害警戒区域（土石流）',
    shortLabel: '土砂災害',
    url: 'https://disaportaldata.gsi.go.jp/raster/05_dosekiryukeikaikuiki/{z}/{x}/{y}.png',
    color: '#d97706',
    maxNativeZoom: 17,
  },
];

export function choroplethColor(value: number, maxVal: number): string {
  if (maxVal <= 0 || value <= 0) return '#e2e8f0';
  const r = Math.min(1, value / maxVal);
  if (r >= 0.85) return '#1d4ed8';
  if (r >= 0.65) return '#2563eb';
  if (r >= 0.45) return '#3b82f6';
  if (r >= 0.25) return '#60a5fa';
  return '#bfdbfe';
}

export interface GeoJsonFeature {
  type: 'Feature';
  properties: { code?: string; ward: string };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export interface WardsGeoJson {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface SchoolDistrictGeoFeature {
  type: 'Feature';
  properties: {
    name: string;
    ward: string;
    type: 'elementary' | 'junior_high';
    center?: [number, number];
  };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export interface SchoolDistrictGeoJson {
  type: 'FeatureCollection';
  features: SchoolDistrictGeoFeature[];
}

export interface MapRenderOptions {
  width?: number;
  height?: number;
  selectedWard: string;
  basemap: 'gsi_pale' | 'gsi_std' | 'blank';
  showHospitalLabels: boolean;
  showWardLabels: boolean;
  hazards?: HazardLayerId[];
  hazardOpacity?: number;
  hazardHighContrast?: boolean;
  wardColorFill?: boolean;
  choropleth?: { mode: ChoroplethMode; wardValues: Record<string, number> };
  schoolDistrictGeo?: SchoolDistrictGeoJson | null;
  selectedSchoolDistricts?: string[];
  schoolDistrictType?: 'elementary' | 'junior_high';
  title?: string;
  subtitle?: string;
}

function lngToTileX(lng: number, z: number): number {
  return ((lng + 180) / 360) * Math.pow(2, z);
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function extractBounds(
  geo: WardsGeoJson,
  selectedWard: string,
  selectedSchoolFeats?: SchoolDistrictGeoFeature[]
): { minLat: number; maxLat: number; minLng: number; maxLng: number } {
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;

  const feats: { geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] } }[] =
    selectedSchoolFeats && selectedSchoolFeats.length > 0
      ? selectedSchoolFeats
      : selectedWard === 'all'
      ? geo.features
      : geo.features.filter((f) => f.properties.ward === selectedWard);

  const visitRing = (ring: number[][]) => {
    for (const pt of ring) {
      const [lng, lat] = pt;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  };

  for (const feat of feats) {
    if (feat.geometry.type === 'Polygon') {
      (feat.geometry.coordinates as number[][][]).forEach(visitRing);
    } else {
      (feat.geometry.coordinates as number[][][][]).forEach((poly) => poly.forEach(visitRing));
    }
  }

  // Fallback bounds for Sakai City
  if (minLat > maxLat) {
    return { minLat: 34.44, maxLat: 34.61, minLng: 135.42, maxLng: 135.59 };
  }
  if (selectedSchoolFeats && selectedSchoolFeats.length > 0) {
    const padLat = Math.max((maxLat - minLat) * 0.18, 0.002);
    const padLng = Math.max((maxLng - minLng) * 0.18, 0.0025);
    return { minLat: minLat - padLat, maxLat: maxLat + padLat, minLng: minLng - padLng, maxLng: maxLng + padLng };
  }
  return { minLat, maxLat, minLng, maxLng };
}

/**
 * 印刷・PowerPoint・PDF出力用の高解像度 堺市医療機関マップ画像 (PNG Data URL) を生成する。
 * 国土地理院タイル (CORS対応) + 行政区ポリゴン + 選択通学校区境界 + 全マーカー + 区ラベル + 凡例を精密描画。
 */
export async function renderMapSnapshotDataUrl(
  facilities: Facility[],
  wardsGeo: WardsGeoJson,
  options: MapRenderOptions
): Promise<string> {
  const width = options.width ?? 1600;
  const height = options.height ?? 1020;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Background
  ctx.fillStyle = options.basemap === 'blank' ? '#f8fafc' : '#e2e8f0';
  ctx.fillRect(0, 0, width, height);

  const selectedSchoolFeats =
    options.schoolDistrictGeo && options.selectedSchoolDistricts && options.selectedSchoolDistricts.length > 0
      ? options.schoolDistrictGeo.features.filter((f) => options.selectedSchoolDistricts!.includes(f.properties.name))
      : [];

  const bounds = extractBounds(wardsGeo, options.selectedWard, selectedSchoolFeats);
  const padX = 80;
  const padY = 64;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  // Choose optimal Web Mercator zoom level
  let zoom = 12;
  for (let z = 16; z >= 11; z--) {
    const xSpan = (lngToTileX(bounds.maxLng, z) - lngToTileX(bounds.minLng, z)) * 256;
    const ySpan = (latToTileY(bounds.minLat, z) - latToTileY(bounds.maxLat, z)) * 256;
    if (xSpan <= usableW && ySpan <= usableH) {
      zoom = z;
      break;
    }
  }

  // Compute precise fractional scale so bounds fill the canvas nicely
  const minTx = lngToTileX(bounds.minLng, zoom);
  const maxTx = lngToTileX(bounds.maxLng, zoom);
  const minTy = latToTileY(bounds.maxLat, zoom);
  const maxTy = latToTileY(bounds.minLat, zoom);

  const spanX = Math.max(0.0001, maxTx - minTx);
  const spanY = Math.max(0.0001, maxTy - minTy);
  const tilePx = Math.min(usableW / spanX, usableH / spanY);

  const centerTx = (minTx + maxTx) / 2;
  const centerTy = (minTy + maxTy) / 2;

  const project = (lat: number, lng: number): [number, number] => {
    const tx = lngToTileX(lng, zoom);
    const ty = latToTileY(lat, zoom);
    const x = width / 2 + (tx - centerTx) * tilePx;
    const y = height / 2 + (ty - centerTy) * tilePx;
    return [x, y];
  };

  // 1. Draw GSI Map Tiles (if not blank)
  if (options.basemap !== 'blank') {
    const tileSet = options.basemap === 'gsi_std' ? 'std' : 'pale';
    const xStart = Math.floor(centerTx - width / (2 * tilePx)) - 1;
    const xEnd = Math.ceil(centerTx + width / (2 * tilePx)) + 1;
    const yStart = Math.floor(centerTy - height / (2 * tilePx)) - 1;
    const yEnd = Math.ceil(centerTy + height / (2 * tilePx)) + 1;

    const tasks: Promise<void>[] = [];
    for (let tx = xStart; tx <= xEnd; tx++) {
      for (let ty = yStart; ty <= yEnd; ty++) {
        const url = `https://cyberjapandata.gsi.go.jp/xyz/${tileSet}/${zoom}/${tx}/${ty}.png`;
        tasks.push(
          loadTileImage(url).then((img) => {
            if (!img) return;
            const dx = width / 2 + (tx - centerTx) * tilePx;
            const dy = height / 2 + (ty - centerTy) * tilePx;
            ctx.drawImage(img, dx, dy, tilePx + 0.6, tilePx + 0.6);
          })
        );
      }
    }
    await Promise.all(tasks);

    // Subtle light veil so ward boundaries and markers pop cleanly
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(0, 0, width, height);
  }

  // 1.5 Optional GSI Hazard Map Tiles (CORS-enabled)
  const hasHazards = Boolean(options.hazards && options.hazards.length > 0);
  if (hasHazards) {
    const xStart = Math.floor(centerTx - width / (2 * tilePx)) - 1;
    const xEnd = Math.ceil(centerTx + width / (2 * tilePx)) + 1;
    const yStart = Math.floor(centerTy - height / (2 * tilePx)) - 1;
    const yEnd = Math.ceil(centerTy + height / (2 * tilePx)) + 1;

    for (const hid of options.hazards!) {
      const def = HAZARD_LAYERS.find((h) => h.id === hid);
      if (!def) continue;
      const hz = Math.min(zoom, def.maxNativeZoom);
      const tasks: Promise<{ img: HTMLImageElement | null; tx: number; ty: number }>[] = [];
      for (let tx = xStart; tx <= xEnd; tx++) {
        for (let ty = yStart; ty <= yEnd; ty++) {
          const url = def.url
            .replace('{z}', String(hz))
            .replace('{x}', String(tx))
            .replace('{y}', String(ty));
          tasks.push(loadTileImage(url).then((img) => ({ img, tx, ty })));
        }
      }
      const loaded = await Promise.all(tasks);
      ctx.save();
      ctx.globalAlpha = options.hazardOpacity ?? 0.85;
      if (options.hazardHighContrast) {
        ctx.filter = 'contrast(1.35) saturate(1.5)';
      }
      for (const { img, tx, ty } of loaded) {
        if (!img) continue;
        const dx = width / 2 + (tx - centerTx) * tilePx;
        const dy = height / 2 + (ty - centerTy) * tilePx;
        ctx.drawImage(img, dx, dy, tilePx + 0.6, tilePx + 0.6);
      }
      ctx.restore();
    }
  }

  // 2. Draw Ward Polygons (auto-clear fill when hazard overlay is active or wardColorFill is false)
  const showWardFill = options.wardColorFill !== false && !hasHazards;

  for (const feat of wardsGeo.features) {
    const w = feat.properties.ward;
    const isSel = options.selectedWard === w;
    const isDim = options.selectedWard !== 'all' && !isSel;
    const wardColor = WARD_COLORS[w] || '#3b82f6';

    const drawPoly = (rings: number[][][]) => {
      ctx.beginPath();
      for (const ring of rings) {
        ring.forEach((pt, idx) => {
          const [x, y] = project(pt[1], pt[0]);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
      if (showWardFill) {
        ctx.save();
        ctx.globalAlpha = isSel ? 0.16 : isDim ? 0.02 : 0.08;
        ctx.fillStyle = wardColor;
        ctx.fill('evenodd');
        ctx.restore();
      }

      ctx.strokeStyle = isSel ? '#0f172a' : isDim ? 'rgba(100,116,139,0.45)' : '#1e3a8a';
      ctx.lineWidth = isSel ? 3.5 : 2.2;
      ctx.stroke();
    };

    if (feat.geometry.type === 'Polygon') {
      drawPoly(feat.geometry.coordinates as number[][][]);
    } else {
      (feat.geometry.coordinates as number[][][][]).forEach(drawPoly);
    }
  }

  // 2.5 Draw Selected School District Boundary Lines (white halo + vivid emerald/teal outline + pill label)
  if (selectedSchoolFeats.length > 0) {
    const isJh = options.schoolDistrictType === 'junior_high';
    const strokeCol = isJh ? '#0f766e' : '#059669';
    const fillCol = isJh ? '#14b8a6' : '#10b981';

    for (const feat of selectedSchoolFeats) {
      const drawSchoolPoly = (rings: number[][][]) => {
        ctx.beginPath();
        for (const ring of rings) {
          ring.forEach((pt, idx) => {
            const [x, y] = project(pt[1], pt[0]);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
        }
        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = fillCol;
        ctx.fill('evenodd');
        ctx.restore();

        // Outer white halo for crisp contrast on any basemap/hazard layer
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 8;
        ctx.stroke();
        // Vivid inner boundary line
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      };

      if (feat.geometry.type === 'Polygon') {
        drawSchoolPoly(feat.geometry.coordinates as number[][][]);
      } else {
        (feat.geometry.coordinates as number[][][][]).forEach(drawSchoolPoly);
      }

      // Draw centered district badge
      const c = feat.properties.center;
      if (c && c.length === 2) {
        const [cx, cy] = project(c[0], c[1]);
        const lbl = `${feat.properties.name}区`;
        ctx.save();
        ctx.font = '800 18px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
        const tw = ctx.measureText(lbl).width;
        const bw = tw + 22;
        const bh = 28;
        ctx.fillStyle = strokeCol;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, cx, cy + 1);
        ctx.restore();
      }
    }
  }

  // 3. Draw Facilities (general clinics first, tertiary/disaster hospitals on top)
  const tierPriority: Record<string, number> = {
    general_clinic: 1,
    major_clinic: 2,
    dialysis_clinic: 3,
    other_hospital: 4,
    emergency_psych: 5,
    emergency_general: 6,
    disaster_tertiary: 7,
    emergency_primary_center: 8,
  };
  const sorted = [...facilities].sort(
    (a, b) => (tierPriority[computeTier(a)] || 0) - (tierPriority[computeTier(b)] || 0)
  );

  const hasSuspended = sorted.some((f) => f.status === '休止');

  for (const f of sorted) {
    const tier = computeTier(f);
    const style = TIER_STYLE_MAP[tier];
    const [x, y] = project(f.lat, f.lng);
    if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue;

    const isSusp = f.status === '休止';
    const r = (isSusp ? Math.max(style.radius, 5.2) : style.radius) * 1.35;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isSusp ? '#94a3b8' : style.fill;
    ctx.fill();
    ctx.lineWidth = isSusp ? 2.6 : tier === 'general_clinic' ? 1.5 : 2.2;
    ctx.strokeStyle = isSusp ? '#d97706' : '#ffffff';
    ctx.stroke();
  }

  // 4. Optional Hospital Labels (collision-free placement for key hospitals)
  if (options.showHospitalLabels) {
    const placedBoxes: { x: number; y: number; w: number; h: number }[] = [];
    const labelTargets = sorted
      .filter((f) => {
        const tier = computeTier(f);
        return (
          tier === 'disaster_tertiary' ||
          tier === 'emergency_general' ||
          tier === 'emergency_psych' ||
          tier === 'emergency_primary_center' ||
          facilities.length <= 35
        );
      })
      .reverse();

    ctx.font = '700 15px system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    for (const f of labelTargets) {
      if (placedBoxes.length >= 22) break;
      const [x, y] = project(f.lat, f.lng);
      const shortName = f.name
        .replace(/^(医療法人社団|社会医療法人|医療法人|公益財団法人|独立行政法人労働者健康安全機構|独立行政法人国立病院機構|一般社団法人)[^\s　]*[\s　]+/, '')
        .slice(0, 14);
      const tw = ctx.measureText(shortName).width + 12;
      const th = 22;
      const bx = x + 10;
      const by = y - th / 2;

      if (bx < 16 || bx + tw > width - 290 || by < 70 || by + th > height - 45) continue;
      const collides = placedBoxes.some(
        (b) => !(bx + tw + 4 < b.x || bx > b.x + b.w + 4 || by + th + 3 < b.y || by > b.y + b.h + 3)
      );
      if (collides) continue;

      placedBoxes.push({ x: bx, y: by, w: tw, h: th });
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.textBaseline = 'middle';
      ctx.fillText(shortName, bx + 6, by + th / 2 + 0.5);
    }
  }

  // 5. Draw Ward Labels with counts
  if (options.showWardLabels) {
    const wCounts: Record<string, number> = {};
    for (const w of WARD_ORDER) wCounts[w] = 0;
    for (const f of facilities) {
      if (wCounts[f.ward] !== undefined) wCounts[f.ward]++;
    }

    ctx.font = '800 18px system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
    for (const w of WARD_ORDER) {
      if (options.selectedWard !== 'all' && options.selectedWard !== w) continue;
      const pos = WARD_LABEL_POS[w];
      if (!pos) continue;
      const [x, y] = project(pos[0], pos[1]);
      const text = `${w} (${wCounts[w]})`;
      const tw = ctx.measureText(text).width + 20;
      const th = 30;

      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = 'rgba(30, 58, 138, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, y - th / 2, tw, th, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1e3a8a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 1);
    }
    ctx.textAlign = 'left';
  }

  // 6. Floating Legend Box (bottom-right)
  const legendRowsCount = TIER_LEGEND.length + (hasSuspended ? 1 : 0);
  const legW = 285;
  const legH = 44 + legendRowsCount * 26;
  const legX = width - legW - 20;
  const legY = height - legH - 22;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(legX, legY, legW, legH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 16px system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(`凡例（表示: ${facilities.length}施設）`, legX + 16, legY + 14);

  ctx.font = '600 14px system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  TIER_LEGEND.forEach((item, idx) => {
    const cy = legY + 46 + idx * 26;
    ctx.beginPath();
    ctx.arc(legX + 24, cy + 7, Math.min(8, item.radius), 0, Math.PI * 2);
    ctx.fillStyle = item.fill;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.fillText(item.label, legX + 40, cy);
  });

  if (hasSuspended) {
    const cy = legY + 46 + TIER_LEGEND.length * 26;
    ctx.beginPath();
    ctx.arc(legX + 24, cy + 7, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#94a3b8';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = '#92400e';
    ctx.fillText('休止中医療機関', legX + 40, cy);
  }

  // 7. Attribution bar (bottom-left)
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.beginPath();
  ctx.roundRect(16, height - 34, 420, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.font = '600 12px system-ui, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    options.basemap === 'blank'
      ? '境界データ: 堺市7区行政区GeoJSON ／ 出典: 近畿厚生局・大阪府・厚労省'
      : '背景地図: 国土地理院（地理院地図） ／ 出典: 近畿厚生局・大阪府・厚労省',
    24,
    height - 22
  );

  // Outer crisp border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  return canvas.toDataURL('image/png');
}
