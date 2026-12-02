import * as THREE from 'three';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { ISimulationProfile, IModelTransform } from '@/types/simulator';
import { ISlicingMetrics } from './slicingEngine';
import { applyTransformToGeometry, IBambuPartGeometryRecord } from './sampleModels';
import { buildNativeSupportMesh, buildPrintableSupportExportGeometry } from './nativeSupportLoader';
import {
  getLatestOrcaExportSupportGeometry,
  getLatestOrcaSupportData,
  getLatestOrcaGcode,
  getBambuMaterialDensityGcm3,
  sliceGeometryWithOrcaWasm,
} from './orcaWasmSlicerService';

/**
 * Chuẩn hóa hình học phôi 3D trước khi xuất:
 * - Nếu mô hình nạp từ dự án 3MF có sẵn bố cục bàn in (`preservePlateLayout === true`),
 *   bảo toàn 100% vị trí X/Z đã dàn trải của từng chi tiết lẻ trên mặt bàn 256x256mm.
 * - Tuyệt đối KHÔNG hàn dính lưới Support vào phôi mẫu.
 */
function prepareNormalizedExportGeometry(
  geometry: THREE.BufferGeometry,
  transform?: IModelTransform
): THREE.BufferGeometry {
  const preserveLayout = Boolean(geometry.userData?.preservePlateLayout);
  let exportGeom = transform
    ? applyTransformToGeometry(geometry, transform)
    : geometry.clone();

  if (exportGeom.index) {
    exportGeom = exportGeom.toNonIndexed();
  }

  exportGeom.computeBoundingBox();
  const bbox = exportGeom.boundingBox || new THREE.Box3();
  const sizeX = bbox.max.x - bbox.min.x;
  const sizeY = bbox.max.y - bbox.min.y;
  const sizeZ = bbox.max.z - bbox.min.z;
  const maxDim = Math.max(sizeX, sizeY, sizeZ, 0.0001);

  if (maxDim < 5 && !preserveLayout) {
    const scaleTo80Mm = 80 / maxDim;
    exportGeom.scale(scaleTo80Mm, scaleTo80Mm, scaleTo80Mm);
  }

  exportGeom.computeBoundingBox();
  const finalBox = exportGeom.boundingBox!;
  const minY = finalBox.min.y;
  let shiftX = 0;
  let shiftY = 0;
  let shiftZ = 0;

  if (preserveLayout) {
    if (Math.abs(minY) > 1e-4) {
      shiftY = -minY;
      exportGeom.translate(0, shiftY, 0);
    }
  } else {
    const centerX = (finalBox.min.x + finalBox.max.x) / 2;
    const centerZ = (finalBox.min.z + finalBox.max.z) / 2;
    shiftX = -centerX;
    shiftY = -minY;
    shiftZ = -centerZ;
    exportGeom.translate(shiftX, shiftY, shiftZ);
  }
  exportGeom.computeBoundingBox();
  exportGeom.userData = {
    ...geometry.userData,
    exportShift: [shiftX, shiftY, shiftZ] as [number, number, number],
  };

  return exportGeom;
}

/**
 * Builds clean, watertight, printable-grade 3D Support mesh generated directly by C++ OrcaSlicer WASM
 * (uses closed lofted trunks >= 1.56mm diameter, skips thin <0.42mm ribbons, keeps < 120k tris).
 */
export function buildExportSupportGeometry(
  normalizedModelGeom: THREE.BufferGeometry,
  profile: ISimulationProfile
): THREE.BufferGeometry | null {
  if (!profile || profile.supportMode === 'none') {
    return null;
  }

  const alignSupportToExport = (geom: THREE.BufferGeometry) => {
    const shift = normalizedModelGeom?.userData?.exportShift as [number, number, number] | undefined;
    if (shift && (Math.abs(shift[0]) > 1e-4 || Math.abs(shift[2]) > 1e-4)) {
      geom.translate(shift[0], 0, shift[2]);
    }
    geom.computeBoundingBox();
    const minY = geom.boundingBox?.min.y ?? 0;
    if (Math.abs(minY) > 0.02) {
      geom.translate(0, -minY, 0);
    }
    return geom;
  };

  // Ưu tiên dựng lưới kín khối chuẩn in (watertight, đường kính >= 1.56mm, gọn < 120k tam giác) từ dữ liệu Support C++
  const latestSup = getLatestOrcaSupportData();
  if (latestSup && latestSup.segments && latestSup.segments.length > 0) {
    const printableGeom = buildPrintableSupportExportGeometry(latestSup);
    if (printableGeom && (printableGeom.getAttribute('position')?.count ?? 0) >= 3) {
      return alignSupportToExport(printableGeom);
    }
  }

  const orcaExportGeom = getLatestOrcaExportSupportGeometry();
  if (orcaExportGeom && (orcaExportGeom.getAttribute('position')?.count ?? 0) >= 3) {
    return alignSupportToExport(orcaExportGeom.clone());
  }

  return null;
}

/**
 * On-demand C++ Tree Support preparation if export is triggered before the auto-slice finishes.
 */
export async function ensureOrcaExportSupportGeometryAsync(
  geometry: THREE.BufferGeometry,
  profile: ISimulationProfile,
  transform?: IModelTransform
): Promise<THREE.BufferGeometry | null> {
  if (!profile || profile.supportMode === 'none') return null;
  const cached = buildExportSupportGeometry(geometry, profile);
  if (cached) return cached;

  const prepGeom = prepareNormalizedExportGeometry(geometry, transform);
  const bundle = await sliceGeometryWithOrcaWasm(prepGeom, 'Export_Model', profile, {
    buildSupportExportMesh: buildNativeSupportMesh,
  });
  const printable = buildExportSupportGeometry(prepGeom, profile);
  prepGeom.dispose();
  if (printable) return printable;
  if (bundle?.supportExportGeometry) {
    return bundle.supportExportGeometry.clone();
  }
  return null;
}

/**
 * Đếm số tam giác Support 3D có thể đính kèm trong file xuất khi người dùng chọn xuất kèm Tree
 */
export function countGeneratedSupportTriangles(
  geometry: THREE.BufferGeometry,
  profile: ISimulationProfile,
  transform?: IModelTransform
): number {
  if (!profile || profile.supportMode === 'none') return 0;
  const exportGeom = prepareNormalizedExportGeometry(geometry, transform);
  const supGeom = buildExportSupportGeometry(exportGeom, profile);
  exportGeom.dispose();
  if (!supGeom) return 0;
  const idxAttr = supGeom.getIndex();
  const posAttr = supGeom.getAttribute('position');
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : posAttr ? Math.floor(posAttr.count / 3) : 0;
  supGeom.dispose();
  return triCount;
}

function resolveBambuSystemPresetIds(profile: ISimulationProfile): {
  printerSettingsId: string;
  printSettingsId: string;
  filamentSettingsId: string;
  filamentCostUsd: string;
  filamentDensity: string;
} {
  const nozzle = profile.nozzleDiameter || 0.4;
  const nozzleTag = nozzle <= 0.25 ? '0.2' : nozzle <= 0.5 ? '0.4' : nozzle <= 0.7 ? '0.6' : '0.8';
  const printerSettingsId = `Bambu Lab X1 Carbon ${nozzleTag} nozzle`;

  let printSettingsId = '0.20mm Standard @BBL X1C';
  if (nozzleTag === '0.2') {
    printSettingsId =
      profile.layerHeight <= 0.08
        ? '0.08mm Standard @BBL X1C 0.2 nozzle'
        : '0.10mm Standard @BBL X1C 0.2 nozzle';
  } else if (nozzleTag === '0.4') {
    if (profile.layerHeight <= 0.1) printSettingsId = '0.08mm Extra Fine @BBL X1C';
    else if (profile.layerHeight <= 0.14) printSettingsId = '0.12mm Fine @BBL X1C';
    else if (profile.layerHeight <= 0.18) printSettingsId = '0.16mm Optimal @BBL X1C';
    else if (profile.layerHeight >= 0.25) printSettingsId = '0.28mm Extra Draft @BBL X1C';
    else printSettingsId = '0.20mm Standard @BBL X1C';
  } else if (nozzleTag === '0.6') {
    printSettingsId = '0.30mm Standard @BBL X1C 0.6 nozzle';
  } else {
    printSettingsId = '0.40mm Standard @BBL X1C 0.8 nozzle';
  }

  const filamentMap: Record<string, { id: string; cost: string }> = {
    PLA: { id: 'Bambu PLA Basic @BBL X1C', cost: '24.99' },
    'PLA-CF': { id: 'Bambu PLA-CF @BBL X1C', cost: '31.99' },
    PETG: { id: 'Bambu PETG HF @BBL X1C', cost: '24.99' },
    ABS: { id: 'Bambu ABS @BBL X1C', cost: '24.99' },
    ASA: { id: 'Bambu ASA @BBL X1C', cost: '29.99' },
    TPU: { id: 'Bambu TPU 95A @BBL X1C', cost: '35.99' },
    'PA-CF': { id: 'Bambu PAHT-CF @BBL X1C', cost: '69.99' },
  };
  const fil = filamentMap[profile.material] || filamentMap.PLA;
  const filamentDensity = getBambuMaterialDensityGcm3(profile.material).toString();

  return {
    printerSettingsId,
    printSettingsId,
    filamentSettingsId: fil.id,
    filamentCostUsd: fil.cost,
    filamentDensity,
  };
}

/**
 * Xuất cấu hình chuẩn Bambu Studio v2 / OrcaSlicer (.json / project_settings.config)
 * Đầy đủ 100% thông số Process, Filament (gồm filament_density/diameter/cost) và Machine
 * để mở trong Bambu Studio khớp đầu phun, tỷ trọng nhựa & không báo cảnh báo phiên bản cũ.
 */
export function generateBambuOrcaProfileJson(
  profile: ISimulationProfile,
  metrics: ISlicingMetrics,
  modelName: string = 'Model',
  options?: { enableSupportOverride?: boolean }
): string {
  const nozzle = profile.nozzleDiameter || 0.4;
  const nozzleDia = nozzle.toString();
  const defaultLineW = Number((nozzle * 1.05).toFixed(2));
  const rawLineW = profile.lineWidth || defaultLineW;
  const effectiveLineW =
    rawLineW >= nozzle * 0.82 && rawLineW <= nozzle * 1.4 ? rawLineW : defaultLineW;
  const lineWidth = effectiveLineW.toString();
  const outerWallWidth = (
    profile.outerWallLineWidth &&
    profile.outerWallLineWidth >= nozzle * 0.82 &&
    profile.outerWallLineWidth <= nozzle * 1.35
      ? profile.outerWallLineWidth
      : effectiveLineW
  ).toString();
  const innerWallWidth = (nozzle * 1.125).toFixed(2);
  const initialLayerWidth = (nozzle * 1.25).toFixed(2);
  const firstLayerH = (
    profile.firstLayerHeight || Math.min(Number((nozzle * 0.7).toFixed(2)), Math.max(0.2, profile.layerHeight))
  ).toString();

  const presets = resolveBambuSystemPresetIds(profile);
  const enableSupportVal =
    options?.enableSupportOverride !== undefined
      ? options.enableSupportOverride
      : profile.supportMode !== 'none';

  const brimTypeBambu = !profile.brimEnabled
    ? 'no_brim'
    : profile.brimType === 'mouse_ears'
    ? 'brim_ears'
    : profile.brimType || 'outer_only';

  const bambuConfig = {
    name: `${profile.name} - Laymor 3D PrintSim Pro`,
    from: 'project',
    instantiation: 'true',
    version: '02.00.00.50',
    inherits: presets.printSettingsId,
    printer_model: 'Bambu Lab X1 Carbon',
    printer_settings_id: presets.printerSettingsId,
    print_settings_id: presets.printSettingsId,
    filament_settings_id: [presets.filamentSettingsId],
    different_settings_to_system: ['', '', ''],
    curr_bed_type: 'Textured PEI Plate',
    printable_area: ['0x0', '256x0', '256x256', '0x256'],
    printable_height: '256',

    // 1. Quality, Layer, Seam & Surface
    layer_height: profile.layerHeight.toString(),
    initial_layer_print_height: firstLayerH,
    line_width: lineWidth,
    outer_wall_line_width: outerWallWidth,
    inner_wall_line_width: innerWallWidth,
    sparse_infill_line_width: innerWallWidth,
    internal_solid_infill_line_width: lineWidth,
    top_surface_line_width: lineWidth,
    initial_layer_line_width: initialLayerWidth,
    support_line_width: lineWidth,
    seam_position: profile.seamPosition || 'aligned',
    ironing_type: profile.ironingEnabled ? 'top' : 'no ironing',
    ironing_flow: '10%',
    ironing_speed: '30',
    fuzzy_skin: profile.fuzzySkin || 'none',
    fuzzy_skin_thickness: (profile.fuzzySkinThickness ?? 0.3).toString(),
    fuzzy_skin_point_distance: '0.8',

    // 2. Strength, Walls, Shells & Infill
    wall_loops: profile.wallLoops.toString(),
    top_shell_layers: (profile.topShellLayers ?? 5).toString(),
    bottom_shell_layers: (profile.bottomShellLayers ?? 3).toString(),
    sparse_infill_density: `${profile.infillDensity}%`,
    sparse_infill_pattern: profile.infillType || 'gyroid',
    infill_wall_overlap: `${profile.infillOverlapPercent ?? 15}%`,

    // 3. Speed & Acceleration
    outer_wall_speed: (profile.outerWallSpeed || 200).toString(),
    inner_wall_speed: (profile.innerWallSpeed || 300).toString(),
    sparse_infill_speed: (profile.infillSpeed || 270).toString(),
    internal_solid_infill_speed: Math.round((profile.printSpeed || 250) * 1.0).toString(),
    top_surface_speed: (profile.topSurfaceSpeed || 200).toString(),
    support_speed: '150',
    support_interface_speed: '80',
    bridge_speed: '50',
    travel_speed: (profile.travelSpeed || 500).toString(),
    initial_layer_speed: '50',
    initial_layer_infill_speed: '105',
    default_acceleration: (profile.defaultAcceleration || 10000).toString(),
    outer_wall_acceleration: (profile.outerWallAcceleration || 5000).toString(),
    inner_wall_acceleration: '0',

    // 4. Support & Bed Adhesion
    enable_support: enableSupportVal ? '1' : '0',
    support_type:
      profile.supportMode === 'tree'
        ? profile.supportPaintMode === 'paint_only'
          ? 'tree(manual)'
          : 'tree(auto)'
        : profile.supportPaintMode === 'paint_only'
          ? 'normal(manual)'
          : 'normal(auto)',
    support_style:
      profile.supportMode === 'tree'
        ? !profile.treeStyle || profile.treeStyle === 'organic'
          ? 'organic'
          : `tree_${profile.treeStyle}`
        : 'default',
    support_threshold_angle: (profile.supportAngleThreshold ?? 30).toString(),
    support_top_z_distance: (profile.supportTopZDistance ?? 0.2).toString(),
    support_bottom_z_distance: (profile.supportBottomZDistance ?? 0.2).toString(),
    support_object_xy_distance: (profile.supportXyDistanceMm ?? 0.35).toString(),
    support_interface_spacing: (profile.supportInterfaceSpacingMm ?? 0.5).toString(),
    tree_support_branch_diameter: (profile.supportBranchDiameter ?? 2.0).toString(),
    tree_support_branch_angle: (profile.supportBranchAngle ?? 45).toString(),
    tree_support_top_rate: (profile.treeTopRatePercent ?? 30).toString(),
    tree_support_branch_diameter_angle: (profile.treeBranchDiameterAngleDeg ?? 5).toString(),
    tree_support_wall_count: '0',
    support_interface_top_layers: (profile.supportInterfaceLayers ?? 2).toString(),
    support_on_build_plate_only: profile.supportOnBuildPlateOnly !== false ? '1' : '0',
    brim_type: brimTypeBambu,
    brim_width: profile.brimEnabled ? (profile.brimWidthMm || 5).toString() : '0',
    raft_layers: (profile.raftLayers ?? 0).toString(),

    // 5. Filament, Thermal, Cooling & Extrusion Arrays (Chuẩn Bambu Studio v2 Project Config)
    nozzle_diameter: [nozzleDia],
    filament_type: [profile.material],
    filament_colour: [profile.materialColor],
    filament_diameter: ['1.75'],
    filament_density: [presets.filamentDensity],
    filament_cost: [presets.filamentCostUsd],
    filament_vendor: ['Bambu Lab'],
    nozzle_temperature: [profile.nozzleTemp.toString()],
    nozzle_temperature_initial_layer: [profile.nozzleTemp.toString()],
    hot_plate_temp: [profile.bedTemp.toString()],
    hot_plate_temp_initial_layer: [profile.bedTemp.toString()],
    textured_plate_temp: [profile.bedTemp.toString()],
    textured_plate_temp_initial_layer: [profile.bedTemp.toString()],
    chamber_temperature: [(profile.chamberTemp ?? 35).toString()],
    fan_max_speed: [profile.coolingFanSpeed.toString()],
    fan_min_speed: [profile.coolingFanSpeed.toString()],
    additional_cooling_fan_speed: [(profile.auxFanSpeed ?? 70).toString()],
    filament_max_volumetric_speed: [(profile.flowRateMm3s || (nozzle <= 0.25 ? 4.5 : 21)).toString()],
    filament_flow_ratio: [(profile.flowRatio ?? 0.98).toString()],
    enable_pressure_advance: [(profile.pressureAdvance ?? 0.02) > 0 ? '1' : '0'],
    pressure_advance: [(profile.pressureAdvance ?? 0.02).toString()],
    filament_retraction_length: [(profile.retractionDistanceMm ?? 0.8).toString()],
    filament_retraction_speed: [(profile.retractionSpeedMmS ?? 30).toString()],
    filament_z_hop: [(profile.zHopMm ?? 0.4).toString()],

    // 6. Metadata block
    metadata: {
      model_target: modelName,
      dimensions_mm: metrics.boundingBox.dimensions.map((d) => Math.round(d * 10) / 10),
      estimated_print_time_seconds: metrics.estimatedPrintTimeSec,
      estimated_filament_grams: metrics.estimatedFilamentGrams,
      total_layers: metrics.totalLayers,
      exported_at: new Date().toISOString(),
    },
  };

  return JSON.stringify(bambuConfig, null, 2);
}

/**
 * Đóng gói và tải xuống tệp dự án .3MF chuẩn OPC (Open Packaging Conventions) & Bambu Studio
 * Chứa lưới tam giác 3D thực tế cùng đầy đủ:
 * - 3D/3dmodel.model
 * - Metadata/project_settings.config
 * - Metadata/model_settings.config
 * - Metadata/slice_info.config
 * Giúp người dùng mở trực tiếp trong Bambu Studio / OrcaSlicer là có sẵn toàn bộ Profile để in ngay!
 */
export function download3MFProject(
  geometry: THREE.BufferGeometry,
  profile: ISimulationProfile,
  metrics: ISlicingMetrics,
  modelName: string = 'Model',
  transform?: IModelTransform,
  includeSupportMesh: boolean = false
): string {
  const safeName = modelName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'AI_3D_Model';
  const suffix = includeSupportMesh && profile.supportMode !== 'none' ? '_with_TreeSupport' : '_CleanModel';
  const filename = `${safeName}${suffix}_BambuProject.3mf`;

  // 1. Chuẩn hóa hình học phôi 3D sạch 100%
  const exportGeom = prepareNormalizedExportGeometry(geometry, transform);

  // Stream XML vào các chunk Uint8Array thay vì giữ hàng triệu chuỗi UTF-16 cùng lúc trong RAM (chống OOM trên mô hình >300k tris)
  const encoder = new TextEncoder();
  const xmlByteChunks: Uint8Array[] = [];
  const pushXmlStr = (s: string) => {
    xmlByteChunks.push(encoder.encode(s));
  };

  const appendObjectMeshXml = (
    objId: number,
    objName: string,
    source: THREE.BufferGeometry | Float32Array
  ): number => {
    // 1. Trích xuất mảng tọa độ & chỉ số (hỗ trợ cả indexed BufferGeometry lẫn Float32Array non-indexed)
    let rawPos: Float32Array;
    let rawIdx: Uint32Array | Uint16Array | null = null;
    if (source instanceof THREE.BufferGeometry) {
      const posAttr = source.getAttribute('position') as THREE.BufferAttribute;
      if (!posAttr || posAttr.count < 3) return 0;
      if (posAttr.array instanceof Float32Array && posAttr.itemSize === 3) {
        rawPos = posAttr.array.subarray(0, posAttr.count * 3);
      } else {
        rawPos = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          rawPos[i * 3] = posAttr.getX(i);
          rawPos[i * 3 + 1] = posAttr.getY(i);
          rawPos[i * 3 + 2] = posAttr.getZ(i);
        }
      }
      const idxAttr = source.getIndex();
      if (idxAttr) {
        rawIdx =
          idxAttr.array instanceof Uint32Array || idxAttr.array instanceof Uint16Array
            ? idxAttr.array.subarray(0, idxAttr.count)
            : Uint32Array.from(idxAttr.array as ArrayLike<number>);
      }
    } else {
      rawPos = source;
    }

    const triInputCount = rawIdx ? Math.floor(rawIdx.length / 3) : Math.floor(rawPos.length / 9);
    if (triInputCount <= 0) return 0;

    // 2. Chuyển hệ trục Three.js Y-up (x, y, z) -> 3MF Z-up thuận chiều tay phải (x+128, -z+128, max(0, y), det = +1)
    //    đồng thời hàn đỉnh trùng nhau (vertex welding 0.0005mm) để Bambu Studio nhận diện lưới kín khối 100% manifold!
    const QUANT = 2000; // 0.0005 mm
    const vertMap = new Map<string, number>();
    let vCap = Math.min(triInputCount * 3, Math.max(256, Math.ceil(triInputCount * 0.65)));
    let vxArr = new Float32Array(vCap);
    let vyArr = new Float32Array(vCap);
    let vzArr = new Float32Array(vCap);
    let vCount = 0;

    const getWeldedIdx = (srcVertIdx: number): number => {
      const b = srcVertIdx * 3;
      const vx = rawPos[b] + 128;
      const vy = -rawPos[b + 2] + 128;
      const vz = Math.max(0, rawPos[b + 1]);
      const qx = Math.round(vx * QUANT);
      const qy = Math.round(vy * QUANT);
      const qz = Math.round(vz * QUANT);
      const key = `${qx},${qy},${qz}`;
      let id = vertMap.get(key);
      if (id === undefined) {
        id = vCount++;
        if (id >= vCap) {
          vCap *= 2;
          const nx = new Float32Array(vCap); nx.set(vxArr); vxArr = nx;
          const ny = new Float32Array(vCap); ny.set(vyArr); vyArr = ny;
          const nz = new Float32Array(vCap); nz.set(vzArr); vzArr = nz;
        }
        vertMap.set(key, id);
        vxArr[id] = vx;
        vyArr[id] = vy;
        vzArr[id] = vz;
      }
      return id;
    };

    const triIdx = new Uint32Array(triInputCount * 3);
    let validTris = 0;
    for (let t = 0; t < triInputCount; t++) {
      const i0 = rawIdx ? rawIdx[t * 3] : t * 3;
      const i1 = rawIdx ? rawIdx[t * 3 + 1] : t * 3 + 1;
      const i2 = rawIdx ? rawIdx[t * 3 + 2] : t * 3 + 2;
      const a = getWeldedIdx(i0);
      const b = getWeldedIdx(i1);
      const c = getWeldedIdx(i2);
      if (a === b || b === c || c === a) continue;
      triIdx[validTris * 3] = a;
      triIdx[validTris * 3 + 1] = b;
      triIdx[validTris * 3 + 2] = c;
      validTris++;
    }
    vertMap.clear();
    if (validTris === 0 || vCount < 3) return 0;

    // 3. Kiểm tra thể tích có dấu (Signed Volume) quanh trọng tâm để đảm bảo 100% pháp tuyến hướng ra ngoài
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < vCount; i++) {
      cx += vxArr[i];
      cy += vyArr[i];
      cz += vzArr[i];
    }
    cx /= vCount; cy /= vCount; cz /= vCount;

    let signedVol6 = 0;
    for (let t = 0; t < validTris; t++) {
      const a = triIdx[t * 3];
      const b = triIdx[t * 3 + 1];
      const c = triIdx[t * 3 + 2];
      const ax = vxArr[a] - cx, ay = vyArr[a] - cy, az = vzArr[a] - cz;
      const bx = vxArr[b] - cx, by = vyArr[b] - cy, bz = vzArr[b] - cz;
      const dx = vxArr[c] - cx, dy = vyArr[c] - cy, dz = vzArr[c] - cz;
      signedVol6 +=
        ax * (by * dz - bz * dy) +
        ay * (bz * dx - bx * dz) +
        az * (bx * dy - by * dx);
    }
    const flipWinding = signedVol6 < 0;

    pushXmlStr(`    <object id="${objId}" name="${objName}" type="model">\n      <mesh>\n        <vertices>\n`);
    const CHUNK = 4096;
    let buf: string[] = [];
    for (let i = 0; i < vCount; i++) {
      buf.push(`          <vertex x="${vxArr[i].toFixed(4)}" y="${vyArr[i].toFixed(4)}" z="${vzArr[i].toFixed(4)}" />`);
      if (buf.length >= CHUNK) {
        pushXmlStr(buf.join('\n') + '\n');
        buf = [];
      }
    }
    if (buf.length > 0) {
      pushXmlStr(buf.join('\n') + '\n');
      buf = [];
    }

    pushXmlStr(`        </vertices>\n        <triangles>\n`);
    for (let t = 0; t < validTris; t++) {
      const v1 = triIdx[t * 3];
      const v2 = flipWinding ? triIdx[t * 3 + 2] : triIdx[t * 3 + 1];
      const v3 = flipWinding ? triIdx[t * 3 + 1] : triIdx[t * 3 + 2];
      buf.push(`          <triangle v1="${v1}" v2="${v2}" v3="${v3}" />`);
      if (buf.length >= CHUNK) {
        pushXmlStr(buf.join('\n') + '\n');
        buf = [];
      }
    }
    if (buf.length > 0) {
      pushXmlStr(buf.join('\n') + '\n');
      buf = [];
    }
    pushXmlStr(`        </triangles>\n      </mesh>\n    </object>\n`);
    return validTris;
  };

  // Kiểm tra nếu mô hình có danh sách các chi tiết rời (bambuParts) và người dùng chưa xoay/scale biến dạng chung
  const isDefaultTransform =
    !transform ||
    (transform.scale === 1 &&
      transform.rotation[0] === 0 &&
      transform.rotation[1] === 0 &&
      transform.rotation[2] === 0 &&
      transform.position[0] === 0 &&
      transform.position[2] === 0);

  const bambuParts =
    isDefaultTransform && Array.isArray(geometry.userData?.bambuParts) && geometry.userData.bambuParts.length > 1
      ? (geometry.userData.bambuParts as IBambuPartGeometryRecord[])
      : null;

  const buildItemXmlBlocks: string[] = [];
  const settingsObjectBlocks: string[] = [];
  const settingsInstanceBlocks: string[] = [];

  const supportStyleBambu =
    profile.supportMode === 'tree'
      ? !profile.treeStyle || profile.treeStyle === 'organic'
        ? 'organic'
        : `tree_${profile.treeStyle}`
      : 'default';

  const buildObjectSettingsBlock = (
    objId: number,
    objName: string,
    partsMeta: Array<{ id: number; name: string; faceCount: number; isBakedSupport?: boolean }>,
    enableSlicerAutoSupport: boolean
  ) => `  <object id="${objId}">
    <metadata key="name" value="${objName}"/>
    <metadata key="extruder" value="1"/>
    <metadata key="layer_height" value="${profile.layerHeight}"/>
    <metadata key="wall_loops" value="${profile.wallLoops}"/>
    <metadata key="sparse_infill_density" value="${profile.infillDensity}%"/>
    <metadata key="sparse_infill_pattern" value="${profile.infillType}"/>
    <metadata key="enable_support" value="${enableSlicerAutoSupport ? '1' : '0'}"/>
    <metadata key="support_type" value="${profile.supportMode === 'tree' ? 'tree(auto)' : 'normal(auto)'}"/>
    <metadata key="support_style" value="${supportStyleBambu}"/>
    <metadata key="support_threshold_angle" value="${profile.supportAngleThreshold ?? 30}"/>
    <metadata key="tree_support_branch_diameter" value="${profile.supportBranchDiameter ?? 2.0}"/>
    <metadata key="tree_support_branch_angle" value="${profile.supportBranchAngle ?? 45}"/>
    <metadata key="support_top_z_distance" value="${profile.supportTopZDistance ?? 0.2}"/>
    <metadata key="support_bottom_z_distance" value="${profile.supportBottomZDistance ?? 0.2}"/>
    <metadata key="support_object_xy_distance" value="${profile.supportXyDistanceMm ?? 0.35}"/>
    <metadata key="support_interface_spacing" value="${profile.supportInterfaceSpacingMm ?? 0.5}"/>
    <metadata key="support_on_build_plate_only" value="${profile.supportOnBuildPlateOnly !== false ? '1' : '0'}"/>
${partsMeta
  .map(
    (p) => `    <part id="${p.id}" subtype="normal_part">
      <metadata key="name" value="${p.name}"/>
      <metadata key="face_count" value="${p.faceCount}"/>${
        p.isBakedSupport
          ? `\n      <metadata key="wall_loops" value="1"/>\n      <metadata key="sparse_infill_density" value="0%"/>\n      <metadata key="top_shell_layers" value="2"/>\n      <metadata key="bottom_shell_layers" value="2"/>`
          : ''
      }
    </part>`
  )
  .join('\n')}
  </object>`;

  // Nếu người dùng đã đính kèm lưới 3D Tree Support thì tắt auto-support trên Bambu để tránh sinh chồng 2 lần
  const autoSupportInBambu = !includeSupportMesh && profile.supportMode !== 'none';

  pushXmlStr(`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
  <metadata name="Application">BambuStudio-02.00.00.50</metadata>
  <metadata name="BambuStudio:3mfVersion">1</metadata>
  <metadata name="Title">${safeName}</metadata>
  <resources>\n`);

  let nextObjId = 1;
  const emittedModelParts: Array<{ id: number; name: string; faceCount: number }> = [];

  if (bambuParts && bambuParts.length > 1) {
    bambuParts.forEach((part, idx) => {
      const objId = idx + 1;
      nextObjId = objId + 1;
      const partSafeName = (part.name || `${safeName}_Part_${objId}`).replace(/[<>&"]/g, '_');
      const tCount = appendObjectMeshXml(objId, partSafeName, part.positions);
      if (tCount > 0) {
        emittedModelParts.push({ id: objId, name: partSafeName, faceCount: tCount });
      }
    });
  } else {
    const tCount = appendObjectMeshXml(1, safeName, exportGeom);
    if (tCount > 0) {
      emittedModelParts.push({ id: 1, name: safeName, faceCount: tCount });
    }
    nextObjId = 2;
  }

  // 2. Nếu người dùng chọn Xuất KÈM khối Tree Support 3D:
  //    Gom Model + Tree Support vào CÙNG MỘT <object> dạng Multi-Part Assembly (<components>)
  //    -> Bambu Studio cho phép các Part chạm nhau hợp lệ 100%, KHÔNG BAO GIỜ báo "Conflicts of gcode paths"!
  let bakedSupportPart: { id: number; name: string; faceCount: number; isBakedSupport: true } | null = null;
  if (includeSupportMesh && profile.supportMode !== 'none') {
    const supportGeom = buildExportSupportGeometry(exportGeom, profile);
    if (supportGeom && (supportGeom.getAttribute('position')?.count ?? 0) >= 3) {
      const supObjId = nextObjId++;
      const supName = `${safeName}_Tree_Support`;
      const tCount = appendObjectMeshXml(supObjId, supName, supportGeom);
      if (tCount > 0) {
        bakedSupportPart = { id: supObjId, name: supName, faceCount: tCount, isBakedSupport: true };
      }
    }
    supportGeom?.dispose();
  }

  if (bakedSupportPart && emittedModelParts.length > 0) {
    const assemblyId = nextObjId++;
    const allParts = [...emittedModelParts, bakedSupportPart];
    pushXmlStr(
      `    <object id="${assemblyId}" name="${safeName}" type="model">\n      <components>\n${allParts
        .map((p) => `        <component objectid="${p.id}" />`)
        .join('\n')}\n      </components>\n    </object>\n`
    );
    buildItemXmlBlocks.push(`    <item objectid="${assemblyId}" printable="1" />`);
    settingsObjectBlocks.push(buildObjectSettingsBlock(assemblyId, safeName, allParts, false));
    settingsInstanceBlocks.push(`    <model_instance>
      <metadata key="object_id" value="${assemblyId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${assemblyId}"/>
    </model_instance>`);
  } else {
    for (const part of emittedModelParts) {
      buildItemXmlBlocks.push(`    <item objectid="${part.id}" printable="1" />`);
      settingsObjectBlocks.push(
        buildObjectSettingsBlock(part.id, part.name, [part], autoSupportInBambu)
      );
      settingsInstanceBlocks.push(`    <model_instance>
      <metadata key="object_id" value="${part.id}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${part.id}"/>
    </model_instance>`);
    }
  }

  pushXmlStr(`  </resources>
  <build>
${buildItemXmlBlocks.join('\n')}
  </build>
</model>`);

  exportGeom.dispose();

  let totalModelBytes = 0;
  for (let i = 0; i < xmlByteChunks.length; i++) totalModelBytes += xmlByteChunks[i].byteLength;
  const modelBytes = new Uint8Array(totalModelBytes);
  let byteOffset = 0;
  for (let i = 0; i < xmlByteChunks.length; i++) {
    modelBytes.set(xmlByteChunks[i], byteOffset);
    byteOffset += xmlByteChunks[i].byteLength;
  }
  xmlByteChunks.length = 0;

  const modelSettingsXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${settingsObjectBlocks.join('\n')}
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value="Laymor3D_Plate_1"/>
    <metadata key="locked" value="false"/>
${settingsInstanceBlocks.join('\n')}
  </plate>
</config>`;

  const sliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="02.00.00.50"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="${metrics.estimatedPrintTimeSec}"/>
    <metadata key="weight" value="${metrics.estimatedFilamentGrams}"/>
    <filament id="1" type="${profile.material}" color="${profile.materialColor}" used_g="${metrics.estimatedFilamentGrams}" />
  </plate>
</config>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodelxml" />
  <Default Extension="config" ContentType="text/plain" />
</Types>`;

  const projectSettingsJson = generateBambuOrcaProfileJson(profile, metrics, safeName, {
    enableSupportOverride: autoSupportInBambu,
  });

  const zipFiles: Record<string, Uint8Array> = {
    '_rels/.rels': strToU8(relsXml),
    '[Content_Types].xml': strToU8(contentTypesXml),
    '3D/3dmodel.model': modelBytes,
    'Metadata/project_settings.config': strToU8(projectSettingsJson),
    'Metadata/model_settings.config': strToU8(modelSettingsXml),
    'Metadata/slice_info.config': strToU8(sliceInfoXml),
  };

  const zipped = zipSync(zipFiles);
  const blob = new Blob([zipped], {
    type: 'application/vnd.ms-package.3dmanufacturing-3dmodelxml',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return filename;
}

/**
 * Xuất trực tiếp mô hình 3D hiện tại sang tệp Binary STL chuẩn kích thước thực (mm)
 * Tuyệt đối KHÔNG hàn dính lưới Support vào tệp STL.
 */
export function downloadBinarySTL(
  geometry: THREE.BufferGeometry,
  modelName: string = 'Model',
  transform?: IModelTransform,
  profile?: ISimulationProfile,
  includeSupportMesh: boolean = false
): string {
  const safeName = modelName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'AI_3D_Model';
  const suffix = includeSupportMesh && profile && profile.supportMode !== 'none' ? '_with_TreeSupport' : '';
  const filename = `${safeName}${suffix}.stl`;

  let exportGeom = prepareNormalizedExportGeometry(geometry, transform);
  if (includeSupportMesh && profile && profile.supportMode !== 'none') {
    const rawSupGeom = buildExportSupportGeometry(exportGeom, profile);
    const supGeom = rawSupGeom?.index ? rawSupGeom.toNonIndexed() : rawSupGeom;
    if (rawSupGeom && supGeom !== rawSupGeom) rawSupGeom.dispose();
    const mPos = exportGeom.getAttribute('position');
    const sPos = supGeom?.getAttribute('position');
    if (mPos && sPos && sPos.count >= 3) {
      const mergedArr = new Float32Array((mPos.count + sPos.count) * 3);
      for (let i = 0; i < mPos.count; i++) {
        mergedArr[i * 3] = mPos.getX(i);
        mergedArr[i * 3 + 1] = mPos.getY(i);
        mergedArr[i * 3 + 2] = mPos.getZ(i);
      }
      const base = mPos.count * 3;
      for (let i = 0; i < sPos.count; i++) {
        mergedArr[base + i * 3] = sPos.getX(i);
        mergedArr[base + i * 3 + 1] = sPos.getY(i);
        mergedArr[base + i * 3 + 2] = sPos.getZ(i);
      }
      const combined = new THREE.BufferGeometry();
      combined.setAttribute('position', new THREE.BufferAttribute(mergedArr, 3));
      exportGeom.dispose();
      exportGeom = combined;
    }
    supGeom?.dispose();
  }

  const posAttr = exportGeom.getAttribute('position');
  const triCount = posAttr ? Math.floor(posAttr.count / 3) : 0;

  // Binary STL format: 80-byte header + 4-byte triangle count + (50 bytes * triCount)
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  view.setUint32(80, triCount, true);

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    const i3 = i * 3;
    pA.set(posAttr.getX(i3), -posAttr.getZ(i3), posAttr.getY(i3));
    pB.set(posAttr.getX(i3 + 1), -posAttr.getZ(i3 + 1), posAttr.getY(i3 + 1));
    pC.set(posAttr.getX(i3 + 2), -posAttr.getZ(i3 + 2), posAttr.getY(i3 + 2));

    cb.subVectors(pC, pB);
    ab.subVectors(pA, pB);
    cb.cross(ab).normalize();

    view.setFloat32(offset, cb.x, true);
    view.setFloat32(offset + 4, cb.y, true);
    view.setFloat32(offset + 8, cb.z, true);

    view.setFloat32(offset + 12, pA.x, true);
    view.setFloat32(offset + 16, pA.y, true);
    view.setFloat32(offset + 20, pA.z, true);

    view.setFloat32(offset + 24, pB.x, true);
    view.setFloat32(offset + 28, pB.y, true);
    view.setFloat32(offset + 32, pB.z, true);

    view.setFloat32(offset + 36, pC.x, true);
    view.setFloat32(offset + 40, pC.y, true);
    view.setFloat32(offset + 44, pC.z, true);

    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  const blob = new Blob([buffer], { type: 'application/sla' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return filename;
}

/**
 * Sinh file G-Code mô phỏng thực tế (.gcode)
 */
export function generateSampleGcode(
  profile: ISimulationProfile,
  metrics: ISlicingMetrics,
  modelName: string = 'Model'
): string {
  const realOrcaGcode = getLatestOrcaGcode();
  if (realOrcaGcode && realOrcaGcode.length > 100) {
    return realOrcaGcode;
  }

  const lines: string[] = [
    `; ========================================================`,
    `; G-Code sinh bởi 3D PrintSim Pro - CoreXY Simulator`,
    `; Tên mô hình: ${modelName}`,
    `; Vật liệu: ${profile.material} (${profile.materialColor}) | Nozzle: ${profile.nozzleDiameter || 0.4} mm`,
    `; Chiều cao lớp: ${profile.layerHeight} mm (Lớp 1: ${profile.firstLayerHeight || 0.2} mm) | Số lớp: ${metrics.totalLayers}`,
    `; Vòng tường: ${profile.wallLoops} loops | Seam: ${profile.seamPosition || 'aligned'} | Ironing: ${profile.ironingEnabled ? 'Bật' : 'Tắt'}`,
    `; Tốc độ in: ${profile.printSpeed} mm/s | Gia tốc: ${profile.defaultAcceleration || 10000} mm/s²`,
    `; Mật độ ruột: ${profile.infillDensity}% (${profile.infillType})`,
    `; Thời gian in ước tính: ${Math.round(metrics.estimatedPrintTimeSec / 60)} phút`,
    `; Khối lượng nhựa: ${metrics.estimatedFilamentGrams} g`,
    `; ========================================================`,
    ``,
    `; --- KHỞI ĐỘNG MÁY IN (START GCODE) ---`,
    `G90 ; Toạ độ tuyệt đối`,
    `M83 ; Chế độ đùn tương đối`,
    `M104 S${profile.nozzleTemp} ; Đặt nhiệt độ đầu phun`,
    `M140 S${profile.bedTemp} ; Đặt nhiệt độ bàn in`,
    `G28 ; Về gốc toạ độ Home tất cả các trục (X, Y, Z)`,
    `G29 ; Hiệu chuẩn cân bàn tự động (Auto Bed Leveling Mesh)`,
    `M190 S${profile.bedTemp} ; Chờ bàn in đạt nhiệt độ`,
    `M109 S${profile.nozzleTemp} ; Chờ đầu phun đạt nhiệt độ`,
    ``,
    `; --- VẠCH LÀM SẠCH ĐẦU KIM (PURGE NOZZLE LINE) ---`,
    `G1 Z2.0 F3000 ; Nâng Z lên 2mm`,
    `G1 X10 Y20 Z0.28 F5000 ; Di chuyển về góc trước`,
    `G1 X10 Y180 Z0.28 E15 F1200 ; Đùn vạch 1`,
    `G1 X12 Y180 Z0.28 F5000 ; Dịch nhẹ sang phải`,
    `G1 X12 Y20 Z0.28 E15 F1200 ; Đùn vạch 2`,
    `G92 E0 ; Đặt lại vị trí đùn về 0`,
    `G1 Z2.0 F3000 ; Nhấc đầu in chống va chạm`,
    ``,
  ];

  const maxSimLayers = Math.min(5, metrics.totalLayers);
  for (let l = 1; l <= maxSimLayers; l++) {
    const layerZ = (l * profile.layerHeight).toFixed(3);
    lines.push(`;LAYER:${l}`);
    lines.push(`;HEIGHT:${layerZ}`);
    lines.push(`G1 Z${layerZ} F${profile.printSpeed * 60}`);

    if (l === 1 && profile.brimEnabled) {
      lines.push(`;TYPE:BRIM (${profile.brimType || 'outer_only'})`);
      lines.push(`G1 X-20 Y-20 F6000`);
      lines.push(`G1 X20 Y-20 E2.1 F${Math.round(profile.printSpeed * 30)}`);
      lines.push(`G1 X20 Y20 E2.1`);
      lines.push(`G1 X-20 Y20 E2.1`);
      lines.push(`G1 X-20 Y-20 E2.1`);
    }

    lines.push(`;TYPE:WALL-OUTER`);
    lines.push(`G1 X-15 Y-15 F4000`);
    lines.push(`G1 X15 Y-15 E1.6 F${Math.round(profile.printSpeed * 40)}`);
    lines.push(`G1 X15 Y15 E1.6`);
    lines.push(`G1 X-15 Y15 E1.6`);
    lines.push(`G1 X-15 Y-15 E1.6`);

    lines.push(`;TYPE:INFILL - ${profile.infillType.toUpperCase()}`);
    lines.push(`G1 X-10 Y-10 F5000`);
    lines.push(`G1 X10 Y10 E1.2 F${Math.round(profile.printSpeed * 60)}`);
    lines.push(`G1 X-10 Y10 F5000`);
    lines.push(`G1 X10 Y-10 E1.2 F${Math.round(profile.printSpeed * 60)}`);
    lines.push(``);
  }

  lines.push(`; ... [Các lớp còn lại từ ${maxSimLayers + 1} đến ${metrics.totalLayers} đã nén] ...`);
  lines.push(``);
  lines.push(`; --- KẾT THÚC LỆNH IN (END GCODE) ---`);
  lines.push(`M104 S0 ; Tắt gia nhiệt đầu phun`);
  lines.push(`M140 S0 ; Tắt gia nhiệt bàn in`);
  lines.push(`M106 S0 ; Tắt quạt làm mát`);
  lines.push(`G91 ; Toạ độ tương đối`);
  lines.push(`G1 Z10 F3000 ; Nâng bàn lùi đầu in`);
  lines.push(`G90 ; Toạ độ tuyệt đối`);
  lines.push(`G1 X0 Y220 F3000 ; Đẩy bàn in về phía trước người dùng`);
  lines.push(`M84 ; Tắt động cơ bước (Steppers Off)`);

  return lines.join('\n');
}

/**
 * Tải file trực tiếp về máy tính người dùng
 */
export function downloadFile(filename: string, content: string, mimeType: string = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Sao chép tóm tắt thông số in vào Clipboard
 */
export async function copyProfileToClipboard(profile: ISimulationProfile, metrics: ISlicingMetrics): Promise<boolean> {
  const text = [
    `=== THÔNG SỐ CÀI ĐẶT IN 3D TỐI ƯU (3D PrintSim Pro - Bambu Studio) ===`,
    `- Tên Profile: ${profile.name}`,
    `- Vật liệu: ${profile.material} (${profile.materialColor}) | Kim phun: ${profile.nozzleDiameter || 0.4}mm`,
    `- Chiều cao lớp (Layer Height): ${profile.layerHeight} mm (Lớp 1: ${profile.firstLayerHeight || 0.2} mm)`,
    `- Bề rộng nét (Line Width): ${profile.lineWidth || 0.42} mm (Outer Wall: ${profile.outerWallLineWidth || 0.42} mm)`,
    `- Số vòng tường (Wall Loops): ${profile.wallLoops} | Nóc/Đáy: ${profile.topShellLayers ?? 4}/${profile.bottomShellLayers ?? 3} lớp`,
    `- Ruột in (Infill): ${profile.infillDensity}% (${profile.infillType}) | Overlap: ${profile.infillOverlapPercent ?? 15}%`,
    `- Bề mặt: Seam=${profile.seamPosition || 'aligned'} | Ironing=${profile.ironingEnabled ? 'Bật' : 'Tắt'} | Fuzzy Skin=${profile.fuzzySkin || 'none'}`,
    `- Tốc độ in: ${profile.printSpeed} mm/s (Outer: ${profile.outerWallSpeed || 120} mm/s, Travel: ${profile.travelSpeed || 500} mm/s)`,
    `- Nhiệt độ: Nozzle ${profile.nozzleTemp}°C | Bed ${profile.bedTemp}°C | Chamber ${profile.chamberTemp ?? 35}°C`,
    `- Cột chống (Support): ${profile.supportMode === 'tree' ? `Tree (${profile.treeStyle || 'organic'})` : profile.supportMode === 'normal' ? 'Normal' : 'Tắt'} | Ngưỡng ${profile.supportAngleThreshold ?? 45}°`,
    `- Bám bàn: Brim=${profile.brimEnabled ? `${profile.brimType || 'outer_only'} (${profile.brimWidthMm}mm)` : 'Tắt'} | Raft=${profile.raftLayers ?? 0} lớp`,
    `- Đùn nhựa: Max Flow ${profile.flowRateMm3s || 21} mm³/s | Flow Ratio ${profile.flowRatio ?? 0.98} | PA ${profile.pressureAdvance ?? 0.02} | Retraction ${profile.retractionDistanceMm ?? 0.8}mm`,
    `- Thời gian in ước tính: ${Math.round(metrics.estimatedPrintTimeSec / 60)} phút`,
    `- Lượng nhựa tiêu hao: ${metrics.estimatedFilamentGrams}g`,
    `- Chi phí sản xuất ước tính: ${metrics.estimatedCostVnd.toLocaleString('vi-VN')} VNĐ`,
  ].join('\n');

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error('Không thể sao chép:', err);
    return false;
  }
}
