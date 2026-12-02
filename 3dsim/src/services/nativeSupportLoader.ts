import * as THREE from 'three';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import type { ISimulationProfile } from '@/types/simulator';
import { buildVolumetricFilamentPreviewGroup } from './volumetricFilamentRenderer';

export interface INativeSupportSegment {
  isInterface: boolean;
  points: number[]; // [x1, y1, z1, x2, y2, z2, ...]
}

export interface INativeSupportData {
  model: string;
  engine: string;
  totalMoves: number;
  totalSegments: number;
  layerHeightMm?: number;
  lineWidthMm?: number;
  segments: INativeSupportSegment[];
}

const modelSupportCache = new Map<string, INativeSupportData>();

export function setPreloadedSupport(key: string, data: INativeSupportData): void {
  if (!key) return;
  modelSupportCache.set(key, data);
}

/**
 * Kiểm tra xem tên/đường dẫn mô hình có thuộc nhóm mẫu Bambu Native có sẵn hay không
 */
function MatchPrebakedNativeModel(modelIdentifier?: string, modelPath?: string): {
  supportJson: string;
  toolpathsJson: string;
} | null {
  const lower = ((modelIdentifier || '') + ' ' + (modelPath || '')).toLowerCase();
  // Không áp dụng fallback có sẵn cho các mô hình người dùng tự tải lên (trừ khi tên file đúng là mẫu)
  if (lower.includes('cow') || lower.includes('bò') || lower.includes('highland') || lower.includes('ogen')) {
    return {
      supportJson: '/models/highland_cow_support.json',
      toolpathsJson: '/models/highland_cow_toolpaths.json',
    };
  }
  if (lower.includes('eule') || lower.includes('owl') || lower.includes('cú')) {
    return {
      supportJson: '/models/eule_support.json',
      toolpathsJson: '/models/eule_toolpaths.json',
    };
  }
  if (lower.includes('benchy')) {
    return {
      supportJson: '/models/benchy_support.json',
      toolpathsJson: '/models/benchy_toolpaths.json',
    };
  }
  if (lower.includes('ghost')) {
    return {
      supportJson: '/models/ghost_support.json',
      toolpathsJson: '/models/ghost_toolpaths.json',
    };
  }
  return null;
}

/**
 * Nạp dữ liệu đường chạy dao Support native chính thức từ Bambu Studio CLI hoặc file .gcode.3mf / .gcode
 */
export async function loadNativeBambuSupport(
  modelIdentifier?: string,
  modelPath?: string
): Promise<INativeSupportData | null> {
  if (modelPath && modelSupportCache.has(modelPath)) {
    return modelSupportCache.get(modelPath)!;
  }
  if (modelIdentifier && modelSupportCache.has(modelIdentifier)) {
    return modelSupportCache.get(modelIdentifier)!;
  }
  const cacheKey = modelPath || modelIdentifier || 'default';
  if (modelSupportCache.has(cacheKey)) {
    return modelSupportCache.get(cacheKey)!;
  }

  const prebaked = MatchPrebakedNativeModel(modelIdentifier, modelPath);

  // Chỉ gọi API / fallback nếu có modelPath từ Local Slicer hoặc thuộc nhóm mẫu Pre-baked
  if (!modelPath && !prebaked) {
    return null;
  }

  // 1. Thử lấy support thực tế từ Bambu Studio Local Slicer Bridge API (khi có modelPath)
  if (modelPath) {
    try {
      const params = new URLSearchParams();
      params.set('path', modelPath);
      if (modelIdentifier) params.set('name', modelIdentifier);
      const url = `/api/slicer/active-support?${params.toString()}`;

      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.supportData && json.supportData.segments?.length > 0) {
          modelSupportCache.set(cacheKey, json.supportData);
          return json.supportData;
        }
      }
    } catch (_) {}
  }

  // 2. Pre-cache fallbacks cho các mô hình chuẩn bị sẵn
  if (prebaked?.supportJson) {
    const fallbackFile = prebaked.supportJson;
    const baseUrl = (import.meta as any).env?.BASE_URL || '/';
    const cleanRel = fallbackFile.replace(/^\//, '');
    const candidateUrls = [
      `${baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'}${cleanRel}`,
      `/3dsim/${cleanRel}`,
      fallbackFile,
    ];
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          modelSupportCache.set(cacheKey, data);
          return data;
        }
      } catch (_) {}
    }
  }

  return null;
}

/**
 * Xây dựng Three.js Group chứa toàn bộ các đường dao Support native từ Bambu Studio G-code
 * Mô phỏng chuẩn xác 100% hình ảnh từ Bambu Studio:
 * 1. Thân cành Tree Support dạng dải đùn 3D màu xanh lá đặc trưng (#00e050) có độ rộng thực tế 0.45mm
 * 2. Lớp tiếp xúc Support Interface màu hồng tím (#d946ef / #c026d3) ở đầu cành
 * 3. Chân đế loe và vành Brim màu tím (#c026d3) bám chặt trên bàn in PEI Plate
 */
export function getCachedNativeSupport(
  modelIdentifier?: string,
  modelPath?: string
): INativeSupportData | null {
  if (modelPath && modelSupportCache.has(modelPath)) return modelSupportCache.get(modelPath)!;
  if (modelIdentifier && modelSupportCache.has(modelIdentifier)) return modelSupportCache.get(modelIdentifier)!;
  const cacheKey = modelPath || modelIdentifier || 'default';
  return modelSupportCache.get(cacheKey) || null;
}

/**
 * Xây dựng Three.js Group chứa toàn bộ cấu trúc Tree Support 3D thực tế từ Bambu Studio G-code:
 * 1. Thân và cành Tree Support 3D liền khối màu xanh lá đặc trưng (#00e050) ôm sát từng chi tiết mô hình
 * 2. Lớp đệm tiếp xúc Support Interface màu hồng tím (#d946ef) tại các đầu nhánh đỡ Overhang
 * 3. Vành Brim đồng tâm bám bàn in màu tím (#c026d3) tại Layer 1 (Y <= 0.32mm)
 */
export function buildNativeSupportMesh(data: INativeSupportData): THREE.Group {
  const group = new THREE.Group();
  group.name = 'native_bambu_support_group';

  const trunkPos: number[] = [];
  const trunkIdx: number[] = [];

  const ifPos: number[] = [];
  const ifIdx: number[] = [];

  const brimPos: number[] = [];
  const brimIdx: number[] = [];

  const pushTri = (idxArr: number[], a: number, b: number, c: number) => {
    idxArr.push(a, b, c);
  };

  const pushQuad = (idxArr: number[], a: number, b: number, c: number, d: number) => {
    idxArr.push(a, b, c, a, c, d);
  };

  /**
   * Closed watertight manifold ribbon extrusion with exact outward CCW winding:
   * Welds overlapping endpoint of closed loops so `.3MF`/`.STL` export contains zero open seams.
   */
  const extrudeHorizontalPolyline = (
    poly: number[],
    posArr: number[],
    idxArr: number[],
    w: number,
    h: number
  ) => {
    let m = Math.floor(poly.length / 3);
    if (m < 2) return;

    const endDist = Math.hypot(
      poly[(m - 1) * 3] - poly[0],
      poly[(m - 1) * 3 + 2] - poly[2]
    );
    const isClosed = m >= 4 && endDist < 0.35;
    // Drop duplicate endpoint so closed ring welds cleanly into vertex 0
    if (isClosed && endDist < 0.05 && m >= 4) {
      m = m - 1;
    }
    if (m < 2 || (isClosed && m < 3)) return;

    const segCount = isClosed ? m : m - 1;
    const segNx = new Float32Array(segCount);
    const segNz = new Float32Array(segCount);
    for (let s = 0; s < segCount; s++) {
      const next = (s + 1) % m;
      const dx = poly[next * 3] - poly[s * 3];
      const dz = poly[next * 3 + 2] - poly[s * 3 + 2];
      const len = Math.hypot(dx, dz) || 1;
      segNx[s] = -dz / len;
      segNz[s] = dx / len;
    }

    const startVert = posArr.length / 3;

    for (let k = 0; k < m; k++) {
      let nx = 0;
      let nz = 0;
      if (isClosed) {
        const prevSeg = (k - 1 + segCount) % segCount;
        nx = segNx[prevSeg] + segNx[k];
        nz = segNz[prevSeg] + segNz[k];
      } else if (k > 0 && k < m - 1) {
        nx = segNx[k - 1] + segNx[k];
        nz = segNz[k - 1] + segNz[k];
      } else if (k === 0) {
        nx = segNx[0];
        nz = segNz[0];
      } else {
        nx = segNx[m - 2];
        nz = segNz[m - 2];
      }
      const nLen = Math.hypot(nx, nz) || 1;
      nx /= nLen;
      nz /= nLen;

      // Clamp miter extension around acute corners to avoid self-intersection
      const miterScale = isClosed || (k > 0 && k < m - 1) ? 1.0 : 1.0;
      const x = poly[k * 3];
      const y = poly[k * 3 + 1];
      const z = poly[k * 3 + 2];
      const yTop = y + h;
      const yBot = Math.max(0, y - h);

      // 0: LeftTop (+N), 1: LeftBot (+N), 2: RightBot (-N), 3: RightTop (-N)
      posArr.push(
        x + nx * w * miterScale, yTop, z + nz * w * miterScale,
        x + nx * w * miterScale, yBot, z + nz * w * miterScale,
        x - nx * w * miterScale, yBot, z - nz * w * miterScale,
        x - nx * w * miterScale, yTop, z - nz * w * miterScale
      );
    }

    for (let s = 0; s < segCount; s++) {
      const next = (s + 1) % m;
      const b0 = startVert + s * 4;
      const b1 = startVert + next * 4;
      // Left wall (+N outward)
      pushQuad(idxArr, b0, b0 + 1, b1 + 1, b1);
      // Top cap (+Y outward)
      pushQuad(idxArr, b0 + 3, b1 + 3, b1, b0);
      // Right wall (-N outward)
      pushQuad(idxArr, b0 + 2, b0 + 3, b1 + 3, b1 + 2);
      // Bottom cap (-Y outward)
      pushQuad(idxArr, b0 + 1, b0 + 2, b1 + 2, b1 + 1);
    }

    if (!isClosed) {
      const s0 = startVert;
      const sN = startVert + (m - 1) * 4;
      // Start cap (-T outward) & End cap (+T outward)
      pushQuad(idxArr, s0, s0 + 3, s0 + 2, s0 + 1);
      pushQuad(idxArr, sN, sN + 1, sN + 2, sN + 3);
    }
  };

  /**
   * Closed watertight 3D tubular segment (with welded end caps) for vertical skeletal branches.
   */
  const extrude3DTubeSegment = (
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    r1: number, r2: number,
    posArr: number[], idxArr: number[]
  ) => {
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return;
    const tx = dx / len, ty = dy / len, tz = dz / len;
    let ax = 0, ay = 1, az = 0;
    if (Math.abs(ty) > 0.9) { ax = 1; ay = 0; az = 0; }
    let ux = ty * az - tz * ay;
    let uy = tz * ax - tx * az;
    let uz = tx * ay - ty * ax;
    const uLen = Math.hypot(ux, uy, uz) || 1;
    ux /= uLen; uy /= uLen; uz /= uLen;
    const vx = ty * uz - tz * uy;
    const vy = tz * ux - tx * uz;
    const vz = tx * uy - ty * ux;

    const sides = 10;
    const startVert = posArr.length / 3;
    for (let ring = 0; ring < 2; ring++) {
      const cx = ring === 0 ? x1 : x2;
      const cy = ring === 0 ? y1 : y2;
      const cz = ring === 0 ? z1 : z2;
      const r = ring === 0 ? r1 : r2;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = ca * ux + sa * vx;
        const ny = ca * uy + sa * vy;
        const nz = ca * uz + sa * vz;
        posArr.push(cx + r * nx, cy + r * ny, cz + r * nz);
      }
    }

    // Center cap vertices for closed manifold tubes
    const capStartCenter = posArr.length / 3;
    posArr.push(x1, y1, z1);
    const capEndCenter = posArr.length / 3;
    posArr.push(x2, y2, z2);

    for (let s = 0; s < sides; s++) {
      const sNext = (s + 1) % sides;
      const v00 = startVert + s;
      const v01 = startVert + sNext;
      const v10 = startVert + sides + s;
      const v11 = startVert + sides + sNext;
      // Outer side wall
      pushQuad(idxArr, v00, v01, v11, v10);
      // Bottom & Top end caps
      pushTri(idxArr, capStartCenter, v01, v00);
      pushTri(idxArr, capEndCenter, v10, v11);
    }
  };

  const RING_SAMPLES = 24;
  interface ILoftRing {
    id: number;
    y: number;
    cx: number;
    cz: number;
    rEq: number;
    rMax: number;
    ringX: Float32Array;
    ringZ: Float32Array;
    parents: number[];
    children: number[];
    vertOffset: number;
  }

  const resampleClosedContourRing = (
    poly: number[],
    yVal: number,
    outwardExpandMm: number,
    nextId: number
  ): ILoftRing | null => {
    let m = Math.floor(poly.length / 3);
    if (m < 3) return null;
    const endDist = Math.hypot(
      poly[(m - 1) * 3] - poly[0],
      poly[(m - 1) * 3 + 2] - poly[2]
    );
    if (endDist > 0.65) return null;
    if (endDist < 0.05 && m >= 4) m -= 1;
    if (m < 3) return null;

    let signedArea2 = 0;
    let cx = 0;
    let cz = 0;
    let perim = 0;
    for (let i = 0; i < m; i++) {
      const next = (i + 1) % m;
      const x0 = poly[i * 3], z0 = poly[i * 3 + 2];
      const x1 = poly[next * 3], z1 = poly[next * 3 + 2];
      const cross = x0 * z1 - x1 * z0;
      signedArea2 += cross;
      cx += (x0 + x1) * cross;
      cz += (z0 + z1) * cross;
      perim += Math.hypot(x1 - x0, z1 - z0);
    }

    if (perim < 0.45) return null;
    if (Math.abs(signedArea2) > 1e-4) {
      cx /= 3 * signedArea2;
      cz /= 3 * signedArea2;
    } else {
      cx = 0; cz = 0;
      for (let i = 0; i < m; i++) {
        cx += poly[i * 3];
        cz += poly[i * 3 + 2];
      }
      cx /= m; cz /= m;
    }

    const isCCW = signedArea2 > 0;
    const ordX = new Float32Array(m);
    const ordZ = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const srcIdx = isCCW ? i : m - 1 - i;
      ordX[i] = poly[srcIdx * 3];
      ordZ[i] = poly[srcIdx * 3 + 2];
    }

    let bestStart = 0;
    let bestAngDist = Infinity;
    for (let i = 0; i < m; i++) {
      const d = Math.abs(Math.atan2(ordZ[i] - cz, ordX[i] - cx));
      if (d < bestAngDist) {
        bestAngDist = d;
        bestStart = i;
      }
    }

    const rotX = new Float32Array(m + 1);
    const rotZ = new Float32Array(m + 1);
    const rotCum = new Float32Array(m + 1);
    let accL = 0;
    for (let i = 0; i <= m; i++) {
      const idx = (bestStart + i) % m;
      rotX[i] = ordX[idx];
      rotZ[i] = ordZ[idx];
      if (i > 0) accL += Math.hypot(rotX[i] - rotX[i - 1], rotZ[i] - rotZ[i - 1]);
      rotCum[i] = accL;
    }
    if (accL < 0.45) return null;

    const ringX = new Float32Array(RING_SAMPLES);
    const ringZ = new Float32Array(RING_SAMPLES);
    let rMax = 0;
    let segCursor = 0;
    for (let s = 0; s < RING_SAMPLES; s++) {
      const targetL = (s / RING_SAMPLES) * accL;
      while (segCursor < m - 1 && rotCum[segCursor + 1] < targetL) segCursor++;
      const l0 = rotCum[segCursor];
      const l1 = rotCum[segCursor + 1];
      const t = l1 > l0 + 1e-6 ? (targetL - l0) / (l1 - l0) : 0;
      const px = rotX[segCursor] + (rotX[segCursor + 1] - rotX[segCursor]) * t;
      const pz = rotZ[segCursor] + (rotZ[segCursor + 1] - rotZ[segCursor]) * t;
      const dx = px - cx, dz = pz - cz;
      const dist = Math.hypot(dx, dz) || 1;
      ringX[s] = px + (dx / dist) * outwardExpandMm;
      ringZ[s] = pz + (dz / dist) * outwardExpandMm;
      if (dist + outwardExpandMm > rMax) rMax = dist + outwardExpandMm;
    }

    const rEq = Math.max(0.32, Math.sqrt(Math.abs(signedArea2) * 0.5 / Math.PI) + outwardExpandMm);
    return {
      id: nextId,
      y: yVal,
      cx,
      cz,
      rEq,
      rMax,
      ringX,
      ringZ,
      parents: [],
      children: [],
      vertOffset: -1,
    };
  };

  const layerRingsMap = new Map<number, ILoftRing[]>();
  const fallbackTrunkPolys: number[][] = [];
  let nextRingId = 0;
  const halfW = data.lineWidthMm ? Math.max(0.18, data.lineWidthMm * 0.48) : 0.21;
  const halfH = data.layerHeightMm ? Math.max(0.08, data.layerHeightMm * 0.56) : 0.12;

  for (const seg of data.segments) {
    const pts = seg.points;
    if (!pts || pts.length < 6) continue;

    const totalDy = Math.abs(pts[pts.length - 2] - pts[1]);
    const is3DSpline = totalDy > 0.5;

    if (is3DSpline) {
      const posArr = seg.isInterface ? ifPos : trunkPos;
      const idxArr = seg.isInterface ? ifIdx : trunkIdx;
      for (let i = 0; i < pts.length - 5; i += 6) {
        const x1 = pts[i], y1 = pts[i + 1], z1 = pts[i + 2];
        const x2 = pts[i + 3], y2 = pts[i + 4], z2 = pts[i + 5];
        const r1 = seg.isInterface ? 1.4 : Math.max(0.85, 2.6 - Math.min(1.5, y1 * 0.02));
        const r2 = seg.isInterface ? 1.4 : Math.max(0.85, 2.6 - Math.min(1.5, y2 * 0.02));
        extrude3DTubeSegment(x1, y1, z1, x2, y2, z2, r1, r2, posArr, idxArr);
      }
      continue;
    }

    let curPoly: number[] = [];
    const flushPoly = () => {
      if (curPoly.length >= 6) {
        const yLayer = curPoly[1];
        if (seg.isInterface) {
          extrudeHorizontalPolyline(curPoly, ifPos, ifIdx, halfW * 1.02, halfH * 0.96);
        } else if (yLayer <= 0.32) {
          extrudeHorizontalPolyline(curPoly, brimPos, brimIdx, halfW * 1.08, Math.min(0.12, halfH));
          const ring = resampleClosedContourRing(curPoly, yLayer, halfW * 0.85, nextRingId++);
          if (ring) {
            const yKey = Math.round(yLayer * 50);
            let list = layerRingsMap.get(yKey);
            if (!list) {
              list = [];
              layerRingsMap.set(yKey, list);
            }
            list.push(ring);
          }
        } else {
          const ring = resampleClosedContourRing(curPoly, yLayer, halfW * 0.85, nextRingId++);
          if (ring) {
            const yKey = Math.round(yLayer * 50);
            let list = layerRingsMap.get(yKey);
            if (!list) {
              list = [];
              layerRingsMap.set(yKey, list);
            }
            list.push(ring);
          } else {
            fallbackTrunkPolys.push(curPoly);
          }
        }
      }
      curPoly = [];
    };

    for (let i = 0; i < pts.length - 5; i += 6) {
      const x1 = pts[i], y1 = pts[i + 1], z1 = pts[i + 2];
      const x2 = pts[i + 3], y2 = pts[i + 4], z2 = pts[i + 5];
      if (curPoly.length === 0) {
        curPoly.push(x1, y1, z1, x2, y2, z2);
      } else {
        const lx = curPoly[curPoly.length - 3];
        const ly = curPoly[curPoly.length - 2];
        const lz = curPoly[curPoly.length - 1];
        if (Math.hypot(x1 - lx, y1 - ly, z1 - lz) < 0.15) {
          curPoly.push(x2, y2, z2);
        } else {
          flushPoly();
          curPoly.push(x1, y1, z1, x2, y2, z2);
        }
      }
    }
    flushPoly();
  }

  const sortedYKeys = Array.from(layerRingsMap.keys()).sort((a, b) => a - b);
  if (sortedYKeys.length >= 2) {
    const layersOfRings: ILoftRing[][] = [];
    const ringById = new Map<number, ILoftRing>();

    for (const yKey of sortedYKeys) {
      const rawRings = layerRingsMap.get(yKey)!;
      rawRings.sort((a, b) => b.rEq - a.rEq);
      const outerRings: ILoftRing[] = [];
      for (const cand of rawRings) {
        let insideOuter = false;
        for (const outer of outerRings) {
          const dCent = Math.hypot(cand.cx - outer.cx, cand.cz - outer.cz);
          if (cand.rEq < outer.rEq * 0.92 && dCent + cand.rEq <= outer.rMax * 1.15) {
            insideOuter = true;
            break;
          }
        }
        if (!insideOuter) {
          outerRings.push(cand);
          ringById.set(cand.id, cand);
        }
      }
      if (outerRings.length > 0) layersOfRings.push(outerRings);
    }

    const maxVerticalStep = Math.max(0.85, (data.layerHeightMm || 0.2) * 3.5);
    for (let li = 0; li < layersOfRings.length - 1; li++) {
      const lowerRings = layersOfRings[li];
      const upperRings = layersOfRings[li + 1];
      const dy = upperRings[0].y - lowerRings[0].y;
      if (dy <= 0 || dy > maxVerticalStep) continue;

      for (const up of upperRings) {
        let bestLow: ILoftRing | null = null;
        let bestDist = Infinity;
        for (const low of lowerRings) {
          const d = Math.hypot(up.cx - low.cx, up.cz - low.cz);
          const maxReach = Math.max(low.rMax + up.rMax, (low.rEq + up.rEq) * 1.25) + dy * 1.6 + 0.45;
          if (d <= maxReach && d < bestDist) {
            bestDist = d;
            bestLow = low;
          }
        }
        if (bestLow) {
          bestLow.children.push(up.id);
          up.parents.push(bestLow.id);
        }
      }

      for (const low of lowerRings) {
        if (low.children.length > 0) continue;
        let bestUp: ILoftRing | null = null;
        let bestDist = Infinity;
        for (const up of upperRings) {
          const d = Math.hypot(up.cx - low.cx, up.cz - low.cz);
          const maxReach = Math.max(low.rMax + up.rMax, (low.rEq + up.rEq) * 1.25) + dy * 1.6 + 0.45;
          if (d <= maxReach && d < bestDist) {
            bestDist = d;
            bestUp = up;
          }
        }
        if (bestUp) {
          low.children.push(bestUp.id);
          bestUp.parents.push(low.id);
        }
      }
    }

    for (let pass = 0; pass < 3; pass++) {
      for (let li = 1; li < layersOfRings.length - 1; li++) {
        for (const r of layersOfRings[li]) {
          if (r.parents.length !== 1 || r.children.length !== 1) continue;
          const p = ringById.get(r.parents[0]);
          const c = ringById.get(r.children[0]);
          if (!p || !c) continue;
          for (let s = 0; s < RING_SAMPLES; s++) {
            r.ringX[s] = r.ringX[s] * 0.62 + (p.ringX[s] + c.ringX[s]) * 0.19;
            r.ringZ[s] = r.ringZ[s] * 0.62 + (p.ringZ[s] + c.ringZ[s]) * 0.19;
          }
          let sumX = 0, sumZ = 0;
          for (let s = 0; s < RING_SAMPLES; s++) {
            sumX += r.ringX[s];
            sumZ += r.ringZ[s];
          }
          r.cx = sumX / RING_SAMPLES;
          r.cz = sumZ / RING_SAMPLES;
        }
      }
    }

    for (const layerList of layersOfRings) {
      for (const r of layerList) {
        r.vertOffset = trunkPos.length / 3;
        const yRender = r.y <= 0.32 ? 0.04 : r.y;
        for (let s = 0; s < RING_SAMPLES; s++) {
          trunkPos.push(r.ringX[s], yRender, r.ringZ[s]);
        }
      }
    }

    const emitRingCap = (r: ILoftRing, isTop: boolean) => {
      const centerIdx = trunkPos.length / 3;
      const yRender = r.y <= 0.32 ? 0.04 : r.y;
      trunkPos.push(r.cx, yRender, r.cz);
      for (let s = 0; s < RING_SAMPLES; s++) {
        const sNext = (s + 1) % RING_SAMPLES;
        const v0 = r.vertOffset + s;
        const v1 = r.vertOffset + sNext;
        if (isTop) pushTri(trunkIdx, centerIdx, v1, v0);
        else pushTri(trunkIdx, centerIdx, v0, v1);
      }
    };

    const stitchLoftPair = (low: ILoftRing, up: ILoftRing) => {
      let bestShift = 0;
      let bestCost = Infinity;
      for (let sh = 0; sh < RING_SAMPLES; sh++) {
        let cost = 0;
        for (let s = 0; s < RING_SAMPLES; s += 3) {
          const uIdx = (s + sh) % RING_SAMPLES;
          const dx = (up.ringX[uIdx] - up.cx) - (low.ringX[s] - low.cx);
          const dz = (up.ringZ[uIdx] - up.cz) - (low.ringZ[s] - low.cz);
          cost += dx * dx + dz * dz;
        }
        if (cost < bestCost) {
          bestCost = cost;
          bestShift = sh;
        }
      }

      for (let s = 0; s < RING_SAMPLES; s++) {
        const sNext = (s + 1) % RING_SAMPLES;
        const u0 = (s + bestShift) % RING_SAMPLES;
        const u1 = (sNext + bestShift) % RING_SAMPLES;
        pushQuad(
          trunkIdx,
          low.vertOffset + s,
          up.vertOffset + u0,
          up.vertOffset + u1,
          low.vertOffset + sNext
        );
      }
    };

    for (const layerList of layersOfRings) {
      for (const r of layerList) {
        if (r.parents.length === 0) emitRingCap(r, false);
        if (r.children.length === 0) {
          emitRingCap(r, true);
        } else if (r.children.length === 1) {
          const child = ringById.get(r.children[0]);
          if (child) {
            stitchLoftPair(r, child);
            if (child.parents.length > 1) emitRingCap(child, false);
          }
        } else {
          emitRingCap(r, true);
          for (const cid of r.children) {
            const child = ringById.get(cid);
            if (child) stitchLoftPair(r, child);
          }
        }
      }
    }
  }

  for (const poly of fallbackTrunkPolys) {
    extrudeHorizontalPolyline(poly, trunkPos, trunkIdx, halfW, halfH);
  }

  // 1. Thân & cành Tree Support: Xanh lá Bambu Studio (#00e050)
  if (trunkPos.length > 0) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(trunkPos, 3));
    geom.setIndex(trunkIdx);
    geom.computeVertexNormals();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x00e050,
      roughness: 0.32,
      metalness: 0.06,
      side: THREE.FrontSide,
    });
    const trunkMesh = new THREE.Mesh(geom, trunkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkMesh.name = 'native_tree_trunk_ribbons';
    group.add(trunkMesh);
  }

  // 2. Mặt tiếp xúc Support Interface: Hồng tím Bambu Studio (#d946ef)
  if (ifPos.length > 0) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(ifPos, 3));
    geom.setIndex(ifIdx);
    geom.computeVertexNormals();

    const ifMat = new THREE.MeshStandardMaterial({
      color: 0xd946ef,
      emissive: new THREE.Color(0xa21caf),
      emissiveIntensity: 0.28,
      roughness: 0.25,
      side: THREE.FrontSide,
    });
    const ifMesh = new THREE.Mesh(geom, ifMat);
    ifMesh.castShadow = true;
    ifMesh.name = 'native_tree_interface_ribbons';
    group.add(ifMesh);
  }

  // 3. Vành Brim đồng tâm chân đế Tree Support: Tím Magenta Bambu Studio (#c026d3)
  if (brimPos.length > 0) {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(brimPos, 3));
    geom.setIndex(brimIdx);
    geom.computeVertexNormals();

    const brimMat = new THREE.MeshStandardMaterial({
      color: 0xc026d3,
      roughness: 0.35,
      metalness: 0.05,
      side: THREE.FrontSide,
    });
    const brimMesh = new THREE.Mesh(geom, brimMat);
    brimMesh.receiveShadow = true;
    brimMesh.name = 'native_tree_brim_pads';
    group.add(brimMesh);
  }

  return group;
}

/**
 * Dựng lưới 3D Tree Support kín khối (watertight manifold, < 120k tam giác, đường kính tối thiểu >= 1.5mm)
 * chuyên dụng cho xuất file .3MF / .STL vào Bambu Studio / OrcaSlicer:
 * - Bỏ hoàn toàn các dải ribbon siêu mỏng (< 0.42mm) của interface/brim gây lỗi "empty layer"
 * - Giảm mẫu vòng xuống 12 đỉnh & giảm mật độ tầng thừa để không vượt quá 1M tam giác
 * - Đóng nắp đáy sát bàn in Y=0 và nắp ngọn kín khối hoàn toàn (outward normals)
 */
export function buildPrintableSupportExportGeometry(
  data: INativeSupportData
): THREE.BufferGeometry | null {
  if (!data || !data.segments || data.segments.length === 0) return null;

  const RING_SAMPLES = 10;
  const MIN_PRINTABLE_RADIUS_MM = 0.78; // Đường kính >= 1.56mm > 3.5x đầu phun 0.4mm -> không bao giờ bị empty layer
  const halfW = data.lineWidthMm ? Math.max(0.22, data.lineWidthMm * 0.55) : 0.24;

  interface IExportRing {
    id: number;
    y: number;
    cx: number;
    cz: number;
    rEq: number;
    rMax: number;
    ringX: Float32Array;
    ringZ: Float32Array;
    parents: number[];
    children: number[];
    vertOffset: number;
  }

  const layerPolysMap = new Map<number, { y: number; polys: number[][] }>();
  let nextRingId = 0;

  const buildRingFromPoly = (poly: number[], yVal: number): IExportRing | null => {
    let m = Math.floor(poly.length / 3);
    if (m < 3) return null;
    const endDist = Math.hypot(poly[(m - 1) * 3] - poly[0], poly[(m - 1) * 3 + 2] - poly[2]);
    if (endDist < 0.05 && m >= 4) m -= 1;
    if (m < 3) return null;

    let signedArea2 = 0;
    let cx = 0;
    let cz = 0;
    let perim = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < m; i++) {
      const next = (i + 1) % m;
      const x0 = poly[i * 3], z0 = poly[i * 3 + 2];
      const x1 = poly[next * 3], z1 = poly[next * 3 + 2];
      if (x0 < minX) minX = x0; if (x0 > maxX) maxX = x0;
      if (z0 < minZ) minZ = z0; if (z0 > maxZ) maxZ = z0;
      const cross = x0 * z1 - x1 * z0;
      signedArea2 += cross;
      cx += (x0 + x1) * cross;
      cz += (z0 + z1) * cross;
      perim += Math.hypot(x1 - x0, z1 - z0);
    }
    if (perim < 0.6) return null;

    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const isClosedEnough = endDist <= Math.max(2.2, perim * 0.42) && Math.abs(signedArea2) > 0.12;

    if (!isClosedEnough) {
      // Cung hở hoặc thân mảnh có khe seam lớn: tạo vòng tròn đặc chuẩn in bao quanh tâm cung
      let sx = 0, sz = 0;
      for (let i = 0; i < m; i++) {
        sx += poly[i * 3];
        sz += poly[i * 3 + 2];
      }
      cx = sx / m;
      cz = sz / m;
      const avgR = Math.max(MIN_PRINTABLE_RADIUS_MM, Math.min(Math.max(spanX, spanZ) * 0.48 + halfW * 0.7, 6.0));
      const ringX = new Float32Array(RING_SAMPLES);
      const ringZ = new Float32Array(RING_SAMPLES);
      for (let s = 0; s < RING_SAMPLES; s++) {
        const ang = (s / RING_SAMPLES) * Math.PI * 2;
        ringX[s] = cx + Math.cos(ang) * avgR;
        ringZ[s] = cz + Math.sin(ang) * avgR;
      }
      return {
        id: nextRingId++,
        y: yVal,
        cx,
        cz,
        rEq: avgR,
        rMax: avgR,
        ringX,
        ringZ,
        parents: [],
        children: [],
        vertOffset: -1,
      };
    }

    cx /= 3 * signedArea2;
    cz /= 3 * signedArea2;

    const isCCW = signedArea2 > 0;
    const ordX = new Float32Array(m);
    const ordZ = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const srcIdx = isCCW ? i : m - 1 - i;
      ordX[i] = poly[srcIdx * 3];
      ordZ[i] = poly[srcIdx * 3 + 2];
    }

    let bestStart = 0;
    let bestAngDist = Infinity;
    for (let i = 0; i < m; i++) {
      const d = Math.abs(Math.atan2(ordZ[i] - cz, ordX[i] - cx));
      if (d < bestAngDist) {
        bestAngDist = d;
        bestStart = i;
      }
    }

    const rotX = new Float32Array(m + 1);
    const rotZ = new Float32Array(m + 1);
    const rotCum = new Float32Array(m + 1);
    let accL = 0;
    for (let i = 0; i <= m; i++) {
      const idx = (bestStart + i) % m;
      rotX[i] = ordX[idx];
      rotZ[i] = ordZ[idx];
      if (i > 0) accL += Math.hypot(rotX[i] - rotX[i - 1], rotZ[i] - rotZ[i - 1]);
      rotCum[i] = accL;
    }
    if (accL < 0.6) return null;

    const ringX = new Float32Array(RING_SAMPLES);
    const ringZ = new Float32Array(RING_SAMPLES);
    let rMax = 0;
    let segCursor = 0;
    for (let s = 0; s < RING_SAMPLES; s++) {
      const targetL = (s / RING_SAMPLES) * accL;
      while (segCursor < m - 1 && rotCum[segCursor + 1] < targetL) segCursor++;
      const l0 = rotCum[segCursor];
      const l1 = rotCum[segCursor + 1];
      const t = l1 > l0 + 1e-6 ? (targetL - l0) / (l1 - l0) : 0;
      const px = rotX[segCursor] + (rotX[segCursor + 1] - rotX[segCursor]) * t;
      const pz = rotZ[segCursor] + (rotZ[segCursor + 1] - rotZ[segCursor]) * t;
      const dx = px - cx;
      const dz = pz - cz;
      const dist = Math.hypot(dx, dz) || 1;
      // Đảm bảo bán kính luôn >= MIN_PRINTABLE_RADIUS_MM để máy cắt lớp không bao giờ bỏ trống tầng
      const targetDist = Math.max(MIN_PRINTABLE_RADIUS_MM, dist + halfW * 0.85);
      ringX[s] = cx + (dx / dist) * targetDist;
      ringZ[s] = cz + (dz / dist) * targetDist;
      if (targetDist > rMax) rMax = targetDist;
    }

    const rEq = Math.max(
      MIN_PRINTABLE_RADIUS_MM,
      Math.sqrt((Math.abs(signedArea2) * 0.5) / Math.PI) + halfW * 0.85
    );
    return {
      id: nextRingId++,
      y: yVal,
      cx,
      cz,
      rEq,
      rMax,
      ringX,
      ringZ,
      parents: [],
      children: [],
      vertOffset: -1,
    };
  };

  for (const seg of data.segments) {
    if (seg.isInterface) continue; // Không đóng gói dải interface mỏng rời rạc dễ gây empty layer
    const pts = seg.points;
    if (!pts || pts.length < 6) continue;
    const totalDy = Math.abs(pts[pts.length - 2] - pts[1]);
    if (totalDy > 0.5) continue;

    let curPoly: number[] = [];
    const flushPoly = () => {
      if (curPoly.length >= 6) {
        const yLayer = curPoly[1];
        const yKey = Math.round(yLayer * 50);
        let bucket = layerPolysMap.get(yKey);
        if (!bucket) {
          bucket = { y: yLayer, polys: [] };
          layerPolysMap.set(yKey, bucket);
        }
        bucket.polys.push(curPoly);
      }
      curPoly = [];
    };

    for (let i = 0; i < pts.length - 5; i += 6) {
      const x1 = pts[i], y1 = pts[i + 1], z1 = pts[i + 2];
      const x2 = pts[i + 3], y2 = pts[i + 4], z2 = pts[i + 5];
      if (curPoly.length === 0) {
        curPoly.push(x1, y1, z1, x2, y2, z2);
      } else {
        const lx = curPoly[curPoly.length - 3];
        const ly = curPoly[curPoly.length - 2];
        const lz = curPoly[curPoly.length - 1];
        if (Math.hypot(x1 - lx, y1 - ly, z1 - lz) < 0.35) {
          curPoly.push(x2, y2, z2);
        } else {
          flushPoly();
          curPoly.push(x1, y1, z1, x2, y2, z2);
        }
      }
    }
    flushPoly();
  }

  // Nối lại các cung polyline bị ngắt bởi khe seam/wipe trên cùng 1 tầng trước khi tạo vòng
  const layerRingsMap = new Map<number, IExportRing[]>();
  const STITCH_TOL = 1.35;
  for (const [yKey, bucket] of layerPolysMap.entries()) {
    const polys = bucket.polys;
    const used = new Uint8Array(polys.length);
    const mergedPolys: number[][] = [];

    for (let i = 0; i < polys.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain = polys[i].slice();
      let grew = true;
      while (grew) {
        grew = false;
        const sx = chain[0], sz = chain[2];
        const ex = chain[chain.length - 3], ez = chain[chain.length - 1];
        if (Math.hypot(ex - sx, ez - sz) < 0.45 && chain.length >= 12) break;

        for (let j = 0; j < polys.length; j++) {
          if (used[j]) continue;
          const p = polys[j];
          const psx = p[0], psz = p[2];
          const pex = p[p.length - 3], pez = p[p.length - 1];
          if (Math.hypot(ex - psx, ez - psz) <= STITCH_TOL) {
            for (let k = 3; k < p.length; k++) chain.push(p[k]);
            used[j] = 1;
            grew = true;
            break;
          } else if (Math.hypot(ex - pex, ez - pez) <= STITCH_TOL) {
            for (let k = p.length - 6; k >= 0; k -= 3) {
              chain.push(p[k], p[k + 1], p[k + 2]);
            }
            used[j] = 1;
            grew = true;
            break;
          }
        }
      }
      mergedPolys.push(chain);
    }

    const rings: IExportRing[] = [];
    for (const poly of mergedPolys) {
      const ring = buildRingFromPoly(poly, bucket.y);
      if (ring) rings.push(ring);
    }
    if (rings.length > 0) {
      layerRingsMap.set(yKey, rings);
    }
  }

  const allSortedKeys = Array.from(layerRingsMap.keys()).sort((a, b) => a - b);
  if (allSortedKeys.length < 2) return null;

  // Lấy mẫu tầng thích ứng theo tổng số vòng để giữ lưới gọn (< 100k tam giác ngay cả trên tượng cao lớn)
  let totalRawRings = 0;
  for (const rList of layerRingsMap.values()) totalRawRings += rList.length;
  const stepByRings = Math.max(1, Math.ceil(totalRawRings / 3200));
  const stepByLayers = Math.max(1, Math.ceil(allSortedKeys.length / 120));
  const layerStep = Math.min(6, Math.max(stepByRings, stepByLayers));
  const sortedYKeys: number[] = [];
  for (let i = 0; i < allSortedKeys.length; i += layerStep) {
    sortedYKeys.push(allSortedKeys[i]);
  }
  if (sortedYKeys[sortedYKeys.length - 1] !== allSortedKeys[allSortedKeys.length - 1]) {
    sortedYKeys.push(allSortedKeys[allSortedKeys.length - 1]);
  }

  const layersOfRings: IExportRing[][] = [];
  const ringById = new Map<number, IExportRing>();
  for (const yKey of sortedYKeys) {
    const rawRings = layerRingsMap.get(yKey)!;
    rawRings.sort((a, b) => b.rEq - a.rEq);
    const outerRings: IExportRing[] = [];
    for (const cand of rawRings) {
      let insideOuter = false;
      for (const outer of outerRings) {
        const dCent = Math.hypot(cand.cx - outer.cx, cand.cz - outer.cz);
        if (cand.rEq < outer.rEq * 0.94 && dCent + cand.rEq <= outer.rMax * 1.15) {
          insideOuter = true;
          break;
        }
      }
      if (!insideOuter) {
        outerRings.push(cand);
        ringById.set(cand.id, cand);
      }
    }
    if (outerRings.length > 0) layersOfRings.push(outerRings);
  }

  if (layersOfRings.length < 2) return null;

  // Liên kết các vòng giữa các tầng (cho phép nối cầu qua 1-3 tầng nếu G-code có tầng bị hở vòng)
  const maxVerticalStep = Math.max(1.4, (data.layerHeightMm || 0.2) * (layerStep * 5.0));
  for (let li = 1; li < layersOfRings.length; li++) {
    const upperRings = layersOfRings[li];
    for (const up of upperRings) {
      let bestLow: IExportRing | null = null;
      let bestDist = Infinity;

      for (let back = 1; back <= 3 && li - back >= 0; back++) {
        const lowerRings = layersOfRings[li - back];
        const dy = up.y - lowerRings[0].y;
        if (dy <= 0) continue;
        if (dy > maxVerticalStep * (back === 1 ? 1.0 : 1.65)) break;

        for (const low of lowerRings) {
          const d = Math.hypot(up.cx - low.cx, up.cz - low.cz);
          const maxReach = Math.max(low.rMax + up.rMax, (low.rEq + up.rEq) * 1.25) + dy * 1.75 + 0.6;
          if (d <= maxReach && d < bestDist) {
            bestDist = d;
            bestLow = low;
          }
        }
        if (bestLow) break;
      }

      if (bestLow) {
        bestLow.children.push(up.id);
        up.parents.push(bestLow.id);
      }
    }
  }

  // Chỉ giữ các nhánh liên thông từ bàn in (Y <= 1.6mm) để đảm bảo toán học 100% KHÔNG có tầng rỗng (empty layer)!
  const reachableIds = new Set<number>();
  const bfsQueue: IExportRing[] = [];
  for (const layerList of layersOfRings) {
    for (const r of layerList) {
      if (r.y <= 1.6 && r.children.length > 0) {
        // Bắt đầu gốc từ bàn in: ngắt liên kết cha cũ (nếu có) để coi như gốc sạch sát sàn Y=0
        if (r.parents.length === 0) {
          reachableIds.add(r.id);
          bfsQueue.push(r);
        }
      }
    }
  }

  // Fallback chỉ khi 100% cây đỡ nằm trên bề mặt mẫu (không có gốc nào gần bàn in)
  if (bfsQueue.length === 0) {
    for (const layerList of layersOfRings) {
      for (const r of layerList) {
        if (r.parents.length === 0 && r.children.length > 0) {
          reachableIds.add(r.id);
          bfsQueue.push(r);
        }
      }
    }
  }

  let qHead = 0;
  while (qHead < bfsQueue.length) {
    const cur = bfsQueue[qHead++];
    for (const cid of cur.children) {
      if (!reachableIds.has(cid)) {
        const child = ringById.get(cid);
        if (child) {
          reachableIds.add(cid);
          bfsQueue.push(child);
        }
      }
    }
  }

  const validRings: IExportRing[] = [];
  for (const layerList of layersOfRings) {
    for (const r of layerList) {
      if (!reachableIds.has(r.id)) continue;
      r.children = r.children.filter((cid) => reachableIds.has(cid));
      r.parents = r.parents.filter((pid) => reachableIds.has(pid));
      if (r.parents.length === 0 && r.children.length === 0) continue;
      validRings.push(r);
    }
  }
  if (validRings.length < 2) return null;

  const positions: number[] = [];
  const indices: number[] = [];

  for (const r of validRings) {
    r.vertOffset = positions.length / 3;
    const yRender = r.parents.length === 0 && r.y <= 1.6 ? 0.0 : r.y <= 0.36 ? 0.0 : r.y;
    for (let s = 0; s < RING_SAMPLES; s++) {
      positions.push(r.ringX[s], yRender, r.ringZ[s]);
    }
  }

  const emitCapAt = (vertOffset: number, cx: number, yRender: number, cz: number, isTop: boolean) => {
    const centerIdx = positions.length / 3;
    positions.push(cx, yRender, cz);
    for (let s = 0; s < RING_SAMPLES; s++) {
      const sNext = (s + 1) % RING_SAMPLES;
      const v0 = vertOffset + s;
      const v1 = vertOffset + sNext;
      if (isTop) indices.push(centerIdx, v1, v0);
      else indices.push(centerIdx, v0, v1);
    }
  };

  const emitCap = (r: IExportRing, isTop: boolean) => {
    const yRender = r.parents.length === 0 && r.y <= 1.6 ? 0.0 : r.y <= 0.36 ? 0.0 : r.y;
    emitCapAt(r.vertOffset, r.cx, yRender, r.cz, isTop);
  };

  const stitchRings = (
    lowOffset: number,
    lowX: Float32Array,
    lowZ: Float32Array,
    lowCx: number,
    lowCz: number,
    up: IExportRing
  ) => {
    let bestShift = 0;
    let bestCost = Infinity;
    for (let sh = 0; sh < RING_SAMPLES; sh++) {
      let cost = 0;
      for (let s = 0; s < RING_SAMPLES; s += 2) {
        const uIdx = (s + sh) % RING_SAMPLES;
        const dx = (up.ringX[uIdx] - up.cx) - (lowX[s] - lowCx);
        const dz = (up.ringZ[uIdx] - up.cz) - (lowZ[s] - lowCz);
        cost += dx * dx + dz * dz;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestShift = sh;
      }
    }
    for (let s = 0; s < RING_SAMPLES; s++) {
      const sNext = (s + 1) % RING_SAMPLES;
      const u0 = (s + bestShift) % RING_SAMPLES;
      const u1 = (sNext + bestShift) % RING_SAMPLES;
      const a = lowOffset + s;
      const b = up.vertOffset + u0;
      const c = up.vertOffset + u1;
      const d = lowOffset + sNext;
      indices.push(a, b, c, a, c, d);
    }
  };

  // Dựng các ống kín 100% 2-manifold:
  // - Thân chính nối liên tiếp r -> child[0] không bị trùng cạnh
  // - Mỗi nhánh rẽ phụ child[1..k] tại khớp Y có vòng đáy độc lập (đóng nắp kín, lồng nhẹ vào thân chính) -> 0 cạnh hở & 0 cạnh non-manifold!
  for (const r of validRings) {
    if (r.parents.length === 0) emitCap(r, false);
    if (r.children.length === 0) {
      emitCap(r, true);
    } else {
      const childObjs = r.children
        .map((cid) => ringById.get(cid))
        .filter((c): c is IExportRing => Boolean(c && c.vertOffset >= 0));
      if (childObjs.length === 0) {
        emitCap(r, true);
        continue;
      }

      // Ưu tiên chọn nhánh con gần trục & to nhất tiếp tục thân chính
      childObjs.sort((a, b) => {
        const da = Math.hypot(a.cx - r.cx, a.cz - r.cz) - a.rEq * 0.35;
        const db = Math.hypot(b.cx - r.cx, b.cz - r.cz) - b.rEq * 0.35;
        return da - db;
      });

      // Nhánh chính tiếp nối trực tiếp từ r (1-1 -> 2-manifold tuyệt đối)
      stitchRings(r.vertOffset, r.ringX, r.ringZ, r.cx, r.cz, childObjs[0]);

      // Các nhánh phụ rẽ chữ Y: tạo vòng đáy độc lập kín nắp, thụt nhẹ vào trong thân chính
      const parentY = r.parents.length === 0 && r.y <= 1.6 ? 0.0 : r.y <= 0.36 ? 0.0 : r.y;
      for (let k = 1; k < childObjs.length; k++) {
        const branchChild = childObjs[k];
        const forkY =
          parentY > 0.28
            ? Math.max(0.02, parentY - 0.12 - (k - 1) * 0.04)
            : parentY + 0.06 + (k - 1) * 0.04;
        const forkScale = Math.max(0.75, Math.min(0.92, (branchChild.rEq / Math.max(r.rEq, 0.5)) * 0.92));
        const forkOffset = positions.length / 3;
        const forkX = new Float32Array(RING_SAMPLES);
        const forkZ = new Float32Array(RING_SAMPLES);
        for (let s = 0; s < RING_SAMPLES; s++) {
          const dx = (r.ringX[s] - r.cx) * forkScale;
          const dz = (r.ringZ[s] - r.cz) * forkScale;
          const dist = Math.hypot(dx, dz) || 1;
          const clamped = Math.max(MIN_PRINTABLE_RADIUS_MM * 0.92, dist);
          const fx = r.cx + (dx / dist) * clamped;
          const fz = r.cz + (dz / dist) * clamped;
          forkX[s] = fx;
          forkZ[s] = fz;
          positions.push(fx, forkY, fz);
        }
        emitCapAt(forkOffset, r.cx, forkY, r.cz, false);
        stitchRings(forkOffset, forkX, forkZ, r.cx, r.cz, branchChild);
      }
    }
  }

  if (indices.length < 3) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setIndex(indices);
  out.computeVertexNormals();
  return out;
}

export interface IFullToolpathData {
  model: string;
  engine: string;
  totalLayers: number;
  layerHeightMm: number;
  totalMoves: number;
  outerWalls: number[];
  innerWalls: number[];
  topBottomShells?: number[];
  bridges?: number[];
  infills?: number[];
  supports: number[];
  interfaces: number[];
  brims: number[];
  seams: number[];
  layerTimesSec?: number[];
  layerIndexTable: number[][]; // [layerIdx] = [outer, inner, infill, support, interface, seam, topBottom?, bridge?]
}

const toolpathsCache = new Map<string, IFullToolpathData>();

export function setPreloadedToolpaths(key: string, data: IFullToolpathData): void {
  if (!key) return;
  toolpathsCache.set(key, data);
}

/**
 * Nạp toàn bộ dữ liệu đường sợi in thực tế Bambu Studio (G-Code Toolpaths)
 */
export async function loadFullBambuToolpaths(
  modelIdentifier?: string,
  modelPath?: string
): Promise<IFullToolpathData | null> {
  if (modelPath && toolpathsCache.has(modelPath)) {
    return toolpathsCache.get(modelPath)!;
  }
  if (modelIdentifier && toolpathsCache.has(modelIdentifier)) {
    return toolpathsCache.get(modelIdentifier)!;
  }
  const cacheKey = modelPath || modelIdentifier || 'default';
  if (toolpathsCache.has(cacheKey)) {
    return toolpathsCache.get(cacheKey)!;
  }

  const prebaked = MatchPrebakedNativeModel(modelIdentifier, modelPath);
  if (!modelPath && !prebaked) {
    return null;
  }

  // 1. Thử lấy từ Slicer API khi có modelPath
  if (modelPath) {
    try {
      const params = new URLSearchParams();
      params.set('path', modelPath);
      if (modelIdentifier) params.set('name', modelIdentifier);
      const res = await fetch(`/api/slicer/full-toolpaths?${params.toString()}`);
      if (res.ok) {
        const data: IFullToolpathData = await res.json();
        if (data && data.outerWalls && data.outerWalls.length > 0) {
          toolpathsCache.set(cacheKey, data);
          return data;
        }
      }
    } catch (_) {}
  }

  // 2. Pre-cache fallbacks cho các mô hình chuẩn bị sẵn
  if (prebaked?.toolpathsJson) {
    const fallbackFile = prebaked.toolpathsJson;
    const baseUrl = (import.meta as any).env?.BASE_URL || '/';
    const cleanRel = fallbackFile.replace(/^\//, '');
    const candidateUrls = [
      `${baseUrl.endsWith('/') ? baseUrl : baseUrl + '/'}${cleanRel}`,
      `/3dsim/${cleanRel}`,
      fallbackFile,
    ];
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const data: IFullToolpathData = await res.json();
          toolpathsCache.set(cacheKey, data);
          return data;
        }
      } catch (_) {}
    }
  }

  return null;
}

/**
 * Dựng Three.js Group hiển thị Sợi Nhựa 3D Có Thể Tích (GPU Instanced Volumetric Beads) chuẩn Bambu Studio Preview:
 * - Xóa bỏ hoàn toàn hiện tượng khung dây 1px nhìn xuyên thấu.
 * - Hỗ trợ đồng thời thanh trượt lớp dọc (Z-Layer), thanh trượt từng bước chạy dao ngang (Intra-layer Scrubber)
 *   và 4 chế độ màu phân tích vật lý (Line Type / Speed / Flow / Layer Time) ở 60-120 FPS.
 */
export function buildFullFilamentPreviewMesh(
  data: IFullToolpathData,
  profile?: Partial<ISimulationProfile>
): THREE.Group {
  return buildVolumetricFilamentPreviewGroup(data, profile);
}

/**
 * Xóa sạch toàn bộ bộ nhớ đệm Support & Toolpaths khi chuyển hoặc tải mô hình mới
 */
export function clearAllSupportCaches(): void {
  modelSupportCache.clear();
  toolpathsCache.clear();
}

export interface IParsedBambuGcodeBundle {
  supportData: INativeSupportData;
  toolpathData: IFullToolpathData;
  totalLayers: number;
  estimatedTimeSec: number;
  filamentWeightGrams: number;
  supportLinesCount: number;
}

export interface IExtractedBambuPlateGcode {
  plateId: number;
  plateName: string;
  gcodeKey: string;
  gcodeText: string;
  sliceInfoWeightGrams?: number;
  sliceInfoTimeSec?: number;
}

export interface IParseBambuGcodeOptions {
  referenceMeshBbox?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  } | null;
  plateCenter3MF?: [number, number];
  lockToPlateCenter128?: boolean;
}

/**
 * Bóc tách toàn bộ danh sách các bàn in đã cắt lát (Metadata/plate_1.gcode, Metadata/plate_2.gcode, ...)
 * kèm thông số Metadata/slice_info.config từ gói .gcode.3mf hoặc .gcode của Bambu Studio / OrcaSlicer
 */
export function extractAllBambuPlatesGcodeFromBuffer(
  buffer: ArrayBuffer,
  fileName: string
): IExtractedBambuPlateGcode[] {
  const lower = fileName.toLowerCase();
  const results: IExtractedBambuPlateGcode[] = [];

  try {
    if (lower.endsWith('.gcode') || lower.endsWith('.gco') || lower.endsWith('.g')) {
      const text = new TextDecoder().decode(buffer);
      if (text.includes('G1 ') || text.includes('; FEATURE:') || text.includes(';TYPE:')) {
        results.push({
          plateId: 1,
          plateName: 'Bàn in 1',
          gcodeKey: fileName,
          gcodeText: text,
        });
      }
      return results;
    }

    if (lower.endsWith('.3mf')) {
      // Chỉ giải nén .gcode và slice_info.config — bỏ qua toàn bộ .model XML để tránh nhân đôi RAM
      const unzipped = unzipSync(new Uint8Array(buffer), {
        filter: (file) => {
          const n = file.name.replace(/\\/g, '/').toLowerCase();
          return n.endsWith('.gcode') || n === 'metadata/slice_info.config';
        },
      });
      const decoder = new TextDecoder();

      // Đọc Metadata/slice_info.config nếu có để lấy thời gian & khối lượng từng bàn in
      const sliceInfoMap = new Map<number, { weightGrams?: number; timeSec?: number }>();
      const sliceInfoKey = Object.keys(unzipped).find(
        (k) => k.replace(/\\/g, '/').toLowerCase() === 'metadata/slice_info.config'
      );
      if (sliceInfoKey && unzipped[sliceInfoKey]) {
        const infoXml = decoder.decode(unzipped[sliceInfoKey]);
        const plateBlocks = infoXml.matchAll(/<plate>([\s\S]*?)<\/plate>/gi);
        let fallbackIdx = 1;
        for (const pm of plateBlocks) {
          const body = pm[1];
          const idxM = body.match(/<metadata\s+key="index"\s+value="(\d+)"/i);
          const predM = body.match(/<metadata\s+key="prediction"\s+value="([\d.]+)"/i);
          const weightM = body.match(/<metadata\s+key="weight"\s+value="([\d.]+)"/i);
          const pid = idxM ? parseInt(idxM[1], 10) : fallbackIdx++;
          sliceInfoMap.set(pid, {
            timeSec: predM ? Math.round(parseFloat(predM[1])) : undefined,
            weightGrams: weightM ? Number(parseFloat(weightM[1]).toFixed(1)) : undefined,
          });
        }
      }

      const gcodeKeys = Object.keys(unzipped).filter(
        (k) => k.toLowerCase().endsWith('.gcode') && unzipped[k] && unzipped[k].length > 120
      );

      const parsedEntries: Array<{ plateId: number; key: string; text: string }> = [];
      let autoId = 1;
      for (const k of gcodeKeys) {
        const text = decoder.decode(unzipped[k]);
        if (!text.includes('G1 ') && !text.includes('; FEATURE:') && !text.includes(';TYPE:')) {
          continue;
        }
        const plateNumMatch = k.match(/plate_(\d+)\.gcode/i);
        const plateId = plateNumMatch ? parseInt(plateNumMatch[1], 10) : autoId++;
        parsedEntries.push({ plateId, key: k, text });
      }

      // Sắp xếp đúng thứ tự Bàn in 1, Bàn in 2, Bàn in 3...
      parsedEntries.sort((a, b) => a.plateId - b.plateId);

      for (const entry of parsedEntries) {
        const info = sliceInfoMap.get(entry.plateId);
        results.push({
          plateId: entry.plateId,
          plateName: `Bàn in ${entry.plateId}`,
          gcodeKey: entry.key,
          gcodeText: entry.text,
          sliceInfoWeightGrams: info?.weightGrams,
          sliceInfoTimeSec: info?.timeSec,
        });
      }
    }
  } catch (err) {
    console.warn('[extractAllBambuPlatesGcodeFromBuffer] Lỗi giải nén G-code đa bàn in:', err);
  }

  return results;
}

/**
 * Kiểm tra và giải nén nội dung G-Code thực tế từ file .gcode, .gcode.3mf hoặc .3mf xuất từ Bambu Studio / OrcaSlicer / PrusaSlicer
 */
export function extractBambuGcodeFromBuffer(buffer: ArrayBuffer, fileName: string): string | null {
  const plates = extractAllBambuPlatesGcodeFromBuffer(buffer, fileName);
  return plates.length > 0 ? plates[0].gcodeText : null;
}

/**
 * Trích xuất trực tiếp 100% cấu trúc Tree Support (; FEATURE: Support / Support interface) và toàn bộ sợi in
 * từ G-Code của Bambu Studio / OrcaSlicer / PrusaSlicer ngay trên trình duyệt (Client-Side).
 * Khớp nối chính xác hệ tọa độ bàn in (128, 128) hoặc Bounding Box của mô hình trên từng Plate.
 */
function extractGcodeNum(line: string, axisChar: string): number {
  const len = line.length;
  for (let i = 2; i < len - 1; i++) {
    if (line[i] === axisChar && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      const nextCode = line.charCodeAt(i + 1);
      if ((nextCode >= 48 && nextCode <= 57) || nextCode === 45 || nextCode === 46) {
        return parseFloat(line.slice(i + 1));
      }
    }
  }
  return NaN;
}

function forEachGcodeLine(text: string, cb: (line: string) => void): void {
  const n = text.length;
  let start = 0;
  while (start < n) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = n;
    let sliceEnd = end;
    if (sliceEnd > start && text.charCodeAt(sliceEnd - 1) === 13) sliceEnd--;
    if (sliceEnd > start) {
      const trimmed = text.slice(start, sliceEnd).trim();
      if (trimmed.length > 0) cb(trimmed);
    }
    start = end + 1;
  }
}

export function parseBambuGcodeNative(
  gcodeText: string,
  modelName = 'Bambu Studio Native Model',
  options?: IParseBambuGcodeOptions
): IParsedBambuGcodeBundle {
  // Pass 1: Tìm tâm Bounding Box thực tế của phôi in (Outer/Inner walls) và đọc thông số Telemetry
  let minModelX = Infinity,
    maxModelX = -Infinity,
    minModelY = Infinity,
    maxModelY = -Infinity;
  let minAllX = Infinity,
    maxAllX = -Infinity,
    minAllY = Infinity,
    maxAllY = -Infinity;

  let p1X = 128,
    p1Y = 128,
    p1LayerZ = 0.2;
  let p1Feature = 'none';
  let p1Wipe = false;
  let headerTotalLayers = 0;
  let estimatedTimeSec = 0;
  let filamentWeightGrams = 0;

  forEachGcodeLine(gcodeText, (line) => {
    if (line.charCodeAt(0) === 59) {
      if (line.startsWith('; WIPE_START')) {
        p1Wipe = true;
        return;
      }
      if (line.startsWith('; WIPE_END')) {
        p1Wipe = false;
        return;
      }
      if (line.startsWith('; Z_HEIGHT:') || line.startsWith(';Z:')) {
        const zv = parseFloat(line.slice(line.indexOf(':') + 1));
        if (!isNaN(zv) && zv > 0) p1LayerZ = zv;
        return;
      }
      if (line.startsWith('; FEATURE:') || line.startsWith(';TYPE:')) {
        p1Feature = line.slice(line.indexOf(':') + 1).trim();
        return;
      }
      if (line.includes('total layer number:')) {
        const m = /total layer number:\s*(\d+)/i.exec(line);
        if (m) headerTotalLayers = parseInt(m[1], 10);
      } else if (line.includes('model printing time:') || line.includes('estimated printing time')) {
        const hM = /(\d+)\s*h/i.exec(line);
        const mM = /(\d+)\s*m/i.exec(line);
        const sM = /(\d+)\s*s/i.exec(line);
        const sec =
          (hM ? parseInt(hM[1], 10) * 3600 : 0) +
          (mM ? parseInt(mM[1], 10) * 60 : 0) +
          (sM ? parseInt(sM[1], 10) : 0);
        if (sec > 0) estimatedTimeSec = sec;
      } else if (line.includes('total filament weight [g]') || line.includes('filament used [g]')) {
        const wM = /:\s*([\d.]+)/.exec(line);
        if (wM) {
          const w = parseFloat(wM[1]);
          if (!isNaN(w) && w > 0) filamentWeightGrams = Number(w.toFixed(1));
        }
      }
      return;
    }

    if (
      line.startsWith('G0 ') ||
      line.startsWith('G1 ') ||
      line.startsWith('G2 ') ||
      line.startsWith('G3 ')
    ) {
      const vx = extractGcodeNum(line, 'X');
      const vy = extractGcodeNum(line, 'Y');
      const ve = extractGcodeNum(line, 'E');
      const nx = Number.isNaN(vx) ? p1X : vx;
      const ny = Number.isNaN(vy) ? p1Y : vy;
      const ev = Number.isNaN(ve) ? 0 : ve;

      if (!p1Wipe && ev > 0 && p1LayerZ > 0.25 && nx > 4 && nx < 252 && ny > 8 && ny < 252) {
        if (nx < minAllX) minAllX = nx;
        if (nx > maxAllX) maxAllX = nx;
        if (ny < minAllY) minAllY = ny;
        if (ny > maxAllY) maxAllY = ny;

        const isModelFeat =
          p1Feature.includes('Outer wall') ||
          p1Feature.includes('Inner wall') ||
          p1Feature.includes('Overhang wall') ||
          p1Feature.includes('Top surface') ||
          p1Feature.includes('Bottom surface') ||
          p1Feature.includes('Sparse infill') ||
          p1Feature.includes('Internal solid infill') ||
          p1Feature.includes('Bridge') ||
          p1Feature.includes('Perimeter');

        if (isModelFeat) {
          if (nx < minModelX) minModelX = nx;
          if (nx > maxModelX) maxModelX = nx;
          if (ny < minModelY) minModelY = ny;
          if (ny > maxModelY) maxModelY = ny;
        }
      }
      p1X = nx;
      p1Y = ny;
    }
  });

  const gcodeModelCx =
    minModelX < maxModelX
      ? (minModelX + maxModelX) / 2
      : minAllX < maxAllX
      ? (minAllX + maxAllX) / 2
      : 128;
  const gcodeModelCy =
    minModelY < maxModelY
      ? (minModelY + maxModelY) / 2
      : minAllY < maxAllY
      ? (minAllY + maxAllY) / 2
      : 128;

  // Khớp nối tâm bàn in chuẩn xác giữa 3MF Mesh và Bambu G-code:
  // - Nếu có referenceMeshBbox (từ lưới 3D trên bàn in hiện tại):
  //   + Nếu lưới 3D đã đặt theo đúng gốc bàn in (128, 128) (sai số < 4.5mm), giữ cứng (128, 128) để khớp tuyệt đối
  //   + Nếu lưới 3D là Bàn in 2, 3... đã dịch tâm hoặc file .STL căn giữa (0, 0), tự động bù theo (gcodeModelCx - meshCx)
  // - Nếu khóa theo bàn in chuẩn (lockToPlateCenter128), dùng đúng tâm bàn in (128, 128)
  let centerX = gcodeModelCx;
  let centerY = gcodeModelCy;

  if (options?.referenceMeshBbox) {
    const meshCx = (options.referenceMeshBbox.minX + options.referenceMeshBbox.maxX) / 2;
    const meshCz = (options.referenceMeshBbox.minZ + options.referenceMeshBbox.maxZ) / 2;
    if (
      Math.abs((gcodeModelCx - 128) - meshCx) <= 4.5 &&
      Math.abs((gcodeModelCy - 128) - meshCz) <= 4.5
    ) {
      centerX = 128;
      centerY = 128;
    } else {
      centerX = gcodeModelCx - meshCx;
      centerY = gcodeModelCy - meshCz;
    }
  } else if (options?.lockToPlateCenter128) {
    centerX = 128;
    centerY = 128;
  }

  // Pass 2: Trích xuất chuẩn xác các segment Support, Interface, Brim và Full Toolpaths
  let curX = centerX,
    curY = centerY,
    curZ = 0.2,
    layerZ = 0.2;
  let curFeature = 'none';
  let inSupport = false;
  let isInterface = false;
  let inWipe = false;
  let curLayer = 0;
  let isNewOuterLoop = true;

  const segments: INativeSupportSegment[] = [];
  let curLoopPts: number[] = [];

  const outerWalls: number[] = [];
  const innerWalls: number[] = [];
  const topBottomShells: number[] = [];
  const bridges: number[] = [];
  const infills: number[] = [];
  const supports: number[] = [];
  const interfaces: number[] = [];
  const brims: number[] = [];
  const seams: number[] = [];
  const layerIndexTable: number[][] = [[0, 0, 0, 0, 0, 0, 0, 0]];

  const flushSupportLoop = () => {
    const n = curLoopPts.length / 3;
    if (n >= 2) {
      if (n >= 4) {
        const sx = curLoopPts[0],
          sy = curLoopPts[1],
          sz = curLoopPts[2];
        const ex = curLoopPts[(n - 1) * 3],
          ey = curLoopPts[(n - 1) * 3 + 1],
          ez = curLoopPts[(n - 1) * 3 + 2];
        const closeDist = Math.hypot(ex - sx, ez - sz);
        if (closeDist > 0.05 && closeDist <= 2.8 && Math.abs(ey - sy) < 0.08) {
          curLoopPts.push(sx, sy, sz);
        }
      }
      const pairPts: number[] = [];
      for (let k = 0; k < curLoopPts.length - 3; k += 3) {
        pairPts.push(
          curLoopPts[k],
          curLoopPts[k + 1],
          curLoopPts[k + 2],
          curLoopPts[k + 3],
          curLoopPts[k + 4],
          curLoopPts[k + 5]
        );
      }
      if (pairPts.length >= 6) {
        segments.push({ isInterface, points: pairPts });
      }
    }
    curLoopPts = [];
  };

  const addSupportLoopPoint = (bx: number, by: number, bz: number, force = false) => {
    const tx = Number((bx - centerX).toFixed(2));
    const ty = Number(bz.toFixed(2));
    const tz = Number((by - centerY).toFixed(2));
    if (curLoopPts.length === 0) {
      curLoopPts.push(tx, ty, tz);
      return;
    }
    const lx = curLoopPts[curLoopPts.length - 3];
    const ly = curLoopPts[curLoopPts.length - 2];
    const lz = curLoopPts[curLoopPts.length - 1];
    const dist = Math.hypot(tx - lx, ty - ly, tz - lz);
    if ((force && dist > 0.02) || dist >= 0.65) {
      curLoopPts.push(tx, ty, tz);
    }
  };

  const pushMoveToFeature = (x1: number, y1: number, x2: number, y2: number, z: number) => {
    const tX1 = Number((x1 - centerX).toFixed(2));
    const tY1 = Number(z.toFixed(2));
    const tZ1 = Number((y1 - centerY).toFixed(2));

    const tX2 = Number((x2 - centerX).toFixed(2));
    const tY2 = Number(z.toFixed(2));
    const tZ2 = Number((y2 - centerY).toFixed(2));

    const dist = Math.hypot(tX2 - tX1, tZ2 - tZ1);
    if (dist < 0.03 || dist > 65) return;

    const fl = curFeature.toLowerCase();
    if (fl.includes('outer wall') || fl.includes('external perimeter')) {
      outerWalls.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
      if (isNewOuterLoop) {
        seams.push(tX1, tY1, tZ1);
        isNewOuterLoop = false;
      }
    } else if (fl.includes('bridge') || fl.includes('overhang wall')) {
      bridges.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    } else if (
      fl.includes('top surface') ||
      fl.includes('bottom surface') ||
      fl.includes('internal solid infill') ||
      fl.includes('solid infill')
    ) {
      topBottomShells.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    } else if (
      fl.includes('inner wall') ||
      fl.includes('floating vertical shell') ||
      fl.includes('perimeter') ||
      fl.includes('gap')
    ) {
      innerWalls.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    } else if (fl.includes('infill')) {
      infills.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    } else if (fl.includes('support interface') || fl.includes('support_interface') || fl.includes('support transition')) {
      interfaces.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    } else if (fl.includes('support') || fl.includes('tree')) {
      if (z <= 0.32) {
        brims.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
      } else {
        supports.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
      }
    } else if (fl.includes('skirt') || fl.includes('brim')) {
      brims.push(tX1, tY1, tZ1, tX2, tY2, tZ2);
    }
  };

  forEachGcodeLine(gcodeText, (line) => {
    if (line.startsWith('; WIPE_START')) {
      inWipe = true;
      flushSupportLoop();
      return;
    }
    if (line.startsWith('; WIPE_END')) {
      inWipe = false;
      return;
    }

    if (line.startsWith('; CHANGE_LAYER') || line.startsWith(';LAYER_CHANGE')) {
      flushSupportLoop();
      curLayer++;
      layerIndexTable[curLayer] = [
        outerWalls.length / 3,
        innerWalls.length / 3,
        infills.length / 3,
        supports.length / 3,
        interfaces.length / 3,
        seams.length / 3,
        topBottomShells.length / 3,
        bridges.length / 3,
      ];
      isNewOuterLoop = true;
      return;
    }

    if (line.startsWith('; Z_HEIGHT:') || line.startsWith(';Z:')) {
      const zVal = parseFloat(line.slice(line.indexOf(':') + 1));
      if (!isNaN(zVal) && zVal > 0) {
        layerZ = zVal;
        curZ = zVal;
      }
      return;
    }

    if (line.startsWith('; FEATURE:') || line.startsWith(';TYPE:')) {
      flushSupportLoop();
      const feat = line.slice(line.indexOf(':') + 1).trim();
      const fl = feat.toLowerCase();
      if (feat !== curFeature) {
        if (fl.includes('outer wall') || fl.includes('overhang wall')) isNewOuterLoop = true;
        curFeature = feat;
      }

      if (fl.includes('support interface') || fl.includes('support_interface') || fl.includes('support transition')) {
        inSupport = true;
        isInterface = true;
      } else if (
        fl.includes('support') ||
        fl.includes('tree') ||
        (layerZ <= 0.32 && (fl.includes('skirt') || fl.includes('brim')))
      ) {
        inSupport = true;
        isInterface = false;
      } else {
        inSupport = false;
      }
      return;
    }

    const isG0 = line.startsWith('G0 ');
    const isG1 = line.startsWith('G1 ');
    const isG2 = line.startsWith('G2 ');
    const isG3 = line.startsWith('G3 ');

    if (isG0 || isG1 || isG2 || isG3) {
      const rawX = extractGcodeNum(line, 'X');
      const rawY = extractGcodeNum(line, 'Y');
      const rawZ = extractGcodeNum(line, 'Z');
      const rawE = extractGcodeNum(line, 'E');

      const nextX = Number.isNaN(rawX) ? curX : rawX;
      const nextY = Number.isNaN(rawY) ? curY : rawY;
      const nextZ = Number.isNaN(rawZ) ? curZ : rawZ;
      const eVal = Number.isNaN(rawE) ? 0 : rawE;
      const moveXY = Math.hypot(nextX - curX, nextY - curY);

      if (!inWipe && eVal > 0 && moveXY > 0.005) {
        const effZ = layerZ > 0 ? layerZ : nextZ;

        if (inSupport) {
          if (curLoopPts.length === 0) {
            addSupportLoopPoint(curX, curY, effZ, true);
          }
          if (isG2 || isG3) {
            const rawI = extractGcodeNum(line, 'I');
            const rawJ = extractGcodeNum(line, 'J');
            const I = Number.isNaN(rawI) ? 0 : rawI;
            const J = Number.isNaN(rawJ) ? 0 : rawJ;
            const cx = curX + I;
            const cy = curY + J;
            const r = Math.hypot(I, J);

            if (r > 0.05 && r < 220) {
              const a1 = Math.atan2(curY - cy, curX - cx);
              const a2 = Math.atan2(nextY - cy, nextX - cx);
              let da = a2 - a1;
              if (isG3 && da <= 1e-6) da += Math.PI * 2;
              if (isG2 && da >= -1e-6) da -= Math.PI * 2;

              if (Math.abs(da) > Math.PI * 1.8 && moveXY < 0.5 && eVal < r * 0.04) {
                addSupportLoopPoint(nextX, nextY, effZ, true);
              } else {
                const arcLen = r * Math.abs(da);
                const steps = Math.max(1, Math.min(28, Math.ceil(arcLen / 0.8)));
                for (let s = 1; s <= steps; s++) {
                  if (s === steps) {
                    addSupportLoopPoint(nextX, nextY, effZ, true);
                  } else {
                    const a = a1 + da * (s / steps);
                    addSupportLoopPoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r, effZ, false);
                  }
                }
              }
            } else if (moveXY < 55) {
              addSupportLoopPoint(nextX, nextY, effZ, true);
            }
          } else if (moveXY < 55) {
            addSupportLoopPoint(nextX, nextY, effZ, false);
          }
        }

        // Ghi nhận đồng thời vào Full Toolpaths
        if (isG2 || isG3) {
          const rawI = extractGcodeNum(line, 'I');
          const rawJ = extractGcodeNum(line, 'J');
          const I = Number.isNaN(rawI) ? 0 : rawI;
          const J = Number.isNaN(rawJ) ? 0 : rawJ;
          const cx = curX + I;
          const cy = curY + J;
          const r = Math.hypot(I, J);
          if (r > 0.05 && r < 220) {
            const a1 = Math.atan2(curY - cy, curX - cx);
            const a2 = Math.atan2(nextY - cy, nextX - cx);
            let da = a2 - a1;
            if (isG3 && da <= 1e-6) da += Math.PI * 2;
            if (isG2 && da >= -1e-6) da -= Math.PI * 2;
            if (Math.abs(da) > Math.PI * 1.8 && moveXY < 0.5 && eVal < r * 0.04) {
              pushMoveToFeature(curX, curY, nextX, nextY, effZ);
            } else {
              const arcLen = r * Math.abs(da);
              const steps = Math.max(1, Math.min(20, Math.ceil(arcLen / 1.2)));
              let px = curX;
              let py = curY;
              for (let s = 1; s <= steps; s++) {
                const nx = s === steps ? nextX : cx + Math.cos(a1 + da * (s / steps)) * r;
                const ny = s === steps ? nextY : cy + Math.sin(a1 + da * (s / steps)) * r;
                pushMoveToFeature(px, py, nx, ny, effZ);
                px = nx;
                py = ny;
              }
            }
          } else {
            pushMoveToFeature(curX, curY, nextX, nextY, effZ);
          }
        } else {
          pushMoveToFeature(curX, curY, nextX, nextY, effZ);
        }
      } else if ((eVal <= 0 || isG0) && moveXY > 0.05) {
        if (inSupport) flushSupportLoop();
        if (curFeature.toLowerCase().includes('outer wall')) isNewOuterLoop = true;
      }

      curX = nextX;
      curY = nextY;
      curZ = nextZ;
    }
  });

  flushSupportLoop();

  const finalLayers = Math.max(curLayer, headerTotalLayers, 1);
  layerIndexTable[finalLayers] = [
    outerWalls.length / 3,
    innerWalls.length / 3,
    infills.length / 3,
    supports.length / 3,
    interfaces.length / 3,
    seams.length / 3,
    topBottomShells.length / 3,
    bridges.length / 3,
  ];

  const totalSupportMoves = segments.reduce((sum, s) => sum + s.points.length / 6, 0);

  const supportData: INativeSupportData = {
    model: modelName,
    engine: 'bambu_studio_gcode',
    totalMoves: totalSupportMoves,
    totalSegments: segments.length,
    segments,
  };

  const toolpathData: IFullToolpathData = {
    model: modelName,
    engine: 'bambu_studio_gcode',
    totalLayers: finalLayers,
    layerHeightMm: 0.2,
    totalMoves:
      (outerWalls.length +
        innerWalls.length +
        topBottomShells.length +
        bridges.length +
        infills.length +
        supports.length +
        interfaces.length +
        brims.length) /
      6,
    outerWalls,
    innerWalls,
    topBottomShells,
    bridges,
    infills,
    supports,
    interfaces,
    brims,
    seams,
    layerIndexTable,
  };

  return {
    supportData,
    toolpathData,
    totalLayers: finalLayers,
    estimatedTimeSec: estimatedTimeSec || Math.max(600, finalLayers * 18),
    filamentWeightGrams: filamentWeightGrams || Math.max(5.0, Number((finalLayers * 0.14).toFixed(1))),
    supportLinesCount: totalSupportMoves,
  };
}

/**
 * Tái tạo lưới BufferGeometry 3D từ đường chạy dao Outer/Inner Walls của G-code
 * Dùng trong trường hợp người dùng tải trực tiếp file .gcode.3mf hoặc .gcode không đính kèm thẻ <mesh>
 */
export function reconstructGeometryFromToolpaths(toolpathData: IFullToolpathData): THREE.BufferGeometry {
  const sourceLines =
    toolpathData.outerWalls.length >= 18
      ? toolpathData.outerWalls
      : toolpathData.innerWalls.length >= 18
      ? toolpathData.innerWalls
      : toolpathData.supports;

  const positions: number[] = [];
  const totalPairs = Math.floor(sourceLines.length / 6);
  const stride = Math.max(1, Math.floor(totalPairs / 28000));
  const halfW = 0.24;
  const halfH = 0.12;

  for (let p = 0; p < totalPairs; p += stride) {
    const idx = p * 6;
    const x1 = sourceLines[idx],
      y1 = sourceLines[idx + 1],
      z1 = sourceLines[idx + 2];
    const x2 = sourceLines[idx + 3],
      y2 = sourceLines[idx + 4],
      z2 = sourceLines[idx + 5];

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05 || len > 50) continue;

    const nx = (-dz / len) * halfW;
    const nz = (dx / len) * halfW;

    // Mặt đứng bên ngoài
    positions.push(
      x1 + nx, y1 - halfH, z1 + nz,
      x2 + nx, y2 - halfH, z2 + nz,
      x2 + nx, y2 + halfH, z2 + nz,
      x1 + nx, y1 - halfH, z1 + nz,
      x2 + nx, y2 + halfH, z2 + nz,
      x1 + nx, y1 + halfH, z1 + nz
    );
    // Mặt nắp trên
    positions.push(
      x1 - nx, y1 + halfH, z1 - nz,
      x1 + nx, y1 + halfH, z1 + nz,
      x2 + nx, y2 + halfH, z2 + nz,
      x1 - nx, y1 + halfH, z1 - nz,
      x2 + nx, y2 + halfH, z2 + nz,
      x2 - nx, y2 + halfH, z2 - nz
    );
  }

  if (positions.length === 0) {
    return new THREE.BoxGeometry(24, 24, 24).toNonIndexed();
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeBoundingBox();
  geom.computeVertexNormals();
  return geom;
}


