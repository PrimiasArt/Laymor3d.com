import * as THREE from 'three';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { ISimulationProfile, IModelTransform } from '@/types/simulator';
import { ISlicingMetrics } from './slicingEngine';
import { applyTransformToGeometry, IBambuPartGeometryRecord } from './sampleModels';
import { buildNativeSupportMesh } from './nativeSupportLoader';
import {
  getLatestOrcaExportSupportGeometry,
  getLatestOrcaSupportData,
  getLatestOrcaGcode,
  convertSupportGroupToExportGeometry,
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

  if (preserveLayout) {
    if (Math.abs(minY) > 1e-4) {
      exportGeom.translate(0, -minY, 0);
    }
  } else {
    const centerX = (finalBox.min.x + finalBox.max.x) / 2;
    const centerZ = (finalBox.min.z + finalBox.max.z) / 2;
    exportGeom.translate(-centerX, -minY, -centerZ);
  }
  exportGeom.computeBoundingBox();
  exportGeom.userData = { ...geometry.userData };

  return exportGeom;
}

/**
 * Builds clean 3D Support mesh generated directly by the C++ OrcaSlicer WASM kernel
 * (zero legacy synthetic fallback spears that pierce meshes).
 */
export function buildExportSupportGeometry(
  _normalizedModelGeom: THREE.BufferGeometry,
  profile: ISimulationProfile
): THREE.BufferGeometry | null {
  if (!profile || profile.supportMode === 'none') {
    return null;
  }

  const orcaExportGeom = getLatestOrcaExportSupportGeometry();
  if (orcaExportGeom && (orcaExportGeom.getAttribute('position')?.count ?? 0) >= 3) {
    const clonedOrca = orcaExportGeom.clone();
    clonedOrca.computeBoundingBox();
    const minY = clonedOrca.boundingBox?.min.y ?? 0;
    if (minY < -0.05) {
      clonedOrca.translate(0, -minY, 0);
    }
    return clonedOrca;
  }

  // Lazy-build export support geometry on demand from latestSupportData (avoids duplicating mesh on every slice)
  const latestSup = getLatestOrcaSupportData();
  if (latestSup && latestSup.segments && latestSup.segments.length > 0) {
    const tempGroup = buildNativeSupportMesh(latestSup);
    const built = convertSupportGroupToExportGeometry(tempGroup);
    tempGroup.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.geometry?.dispose();
        if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
        else c.material?.dispose();
      }
    });
    if (built && (built.getAttribute('position')?.count ?? 0) >= 3) {
      built.computeBoundingBox();
      const minY = built.boundingBox?.min.y ?? 0;
      if (minY < -0.05) {
        built.translate(0, -minY, 0);
      }
      return built;
    }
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
  prepGeom.dispose();
  if (bundle?.supportExportGeometry) {
    return bundle.supportExportGeometry.clone();
  }
  return buildExportSupportGeometry(geometry, profile);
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
  if (!supGeom) return 0;
  const posAttr = supGeom.getAttribute('position');
  return posAttr ? Math.floor(posAttr.count / 3) : 0;
}

/**
 * Xuất cấu hình chuẩn Bambu Studio / OrcaSlicer (.json / project_settings.config)
 * Đầy đủ 100% thông số Process, Filament và Machine để mở và in ngay trong Bambu Studio.
 */
export function generateBambuOrcaProfileJson(
  profile: ISimulationProfile,
  metrics: ISlicingMetrics,
  modelName: string = 'Model'
): string {
  const nozzleDia = (profile.nozzleDiameter || 0.4).toString();
  const lineWidth = (profile.lineWidth || 0.42).toString();
  const outerWallWidth = (profile.outerWallLineWidth || 0.42).toString();
  const firstLayerH = (profile.firstLayerHeight || Math.min(0.28, Number((profile.layerHeight * 1.2).toFixed(2)))).toString();

  const brimTypeBambu = !profile.brimEnabled
    ? 'no_brim'
    : profile.brimType === 'mouse_ears'
    ? 'brim_ears'
    : profile.brimType || 'outer_only';

  const bambuConfig = {
    name: `${profile.name} - Laymor 3D PrintSim Pro`,
    from: 'User',
    instantiation: 'true',
    version: '1.10.0.0',
    inherits: '0.20mm Standard @BBL X1C',

    // 1. Quality, Layer, Seam & Surface
    layer_height: profile.layerHeight.toString(),
    initial_layer_print_height: firstLayerH,
    line_width: lineWidth,
    outer_wall_line_width: outerWallWidth,
    inner_wall_line_width: (Number(lineWidth) * 1.05).toFixed(2),
    initial_layer_line_width: (Number(lineWidth) * 1.15).toFixed(2),
    seam_position: profile.seamPosition || 'aligned',
    ironing_type: profile.ironingEnabled ? 'top' : 'no ironing',
    ironing_flow: '10%',
    ironing_speed: '30',
    fuzzy_skin: profile.fuzzySkin || 'none',
    fuzzy_skin_thickness: (profile.fuzzySkinThickness ?? 0.3).toString(),
    fuzzy_skin_point_distance: '0.8',

    // 2. Strength, Walls, Shells & Infill
    wall_loops: profile.wallLoops.toString(),
    top_shell_layers: (profile.topShellLayers ?? 4).toString(),
    bottom_shell_layers: (profile.bottomShellLayers ?? 3).toString(),
    sparse_infill_density: `${profile.infillDensity}%`,
    sparse_infill_pattern: profile.infillType || 'gyroid',
    infill_wall_overlap: `${profile.infillOverlapPercent ?? 15}%`,

    // 3. Speed & Acceleration
    outer_wall_speed: (profile.outerWallSpeed || Math.round(profile.printSpeed * 0.6)).toString(),
    inner_wall_speed: (profile.innerWallSpeed || profile.printSpeed).toString(),
    sparse_infill_speed: (profile.infillSpeed || Math.round(profile.printSpeed * 1.15)).toString(),
    internal_solid_infill_speed: Math.round(profile.printSpeed * 0.95).toString(),
    top_surface_speed: (profile.topSurfaceSpeed || Math.round(profile.printSpeed * 0.55)).toString(),
    travel_speed: (profile.travelSpeed || 500).toString(),
    initial_layer_speed: '50',
    initial_layer_infill_speed: '95',
    default_acceleration: (profile.defaultAcceleration || 10000).toString(),
    outer_wall_acceleration: (profile.outerWallAcceleration || 5000).toString(),
    inner_wall_acceleration: Math.round((profile.defaultAcceleration || 10000) * 0.8).toString(),

    // 4. Support & Bed Adhesion
    enable_support: profile.supportMode !== 'none' ? '1' : '0',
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
    support_interface_spacing: (profile.supportInterfaceSpacingMm ?? 0.4).toString(),
    tree_support_branch_diameter: (profile.supportBranchDiameter ?? 2.2).toString(),
    tree_support_branch_angle: (profile.supportBranchAngle ?? 42).toString(),
    tree_support_top_rate: (profile.treeTopRatePercent ?? 30).toString(),
    tree_support_branch_diameter_angle: (profile.treeBranchDiameterAngleDeg ?? 5).toString(),
    support_interface_top_layers: (profile.supportInterfaceLayers ?? 2).toString(),
    support_on_build_plate_only: profile.supportOnBuildPlateOnly !== false ? '1' : '0',
    brim_type: brimTypeBambu,
    brim_width: profile.brimEnabled ? (profile.brimWidthMm || 5).toString() : '0',
    raft_layers: (profile.raftLayers ?? 0).toString(),

    // 5. Filament, Thermal, Cooling & Extrusion Arrays (Chuẩn Bambu Studio Project Config)
    nozzle_diameter: [nozzleDia],
    filament_type: [profile.material],
    filament_colour: [profile.materialColor],
    nozzle_temperature: [profile.nozzleTemp.toString()],
    nozzle_temperature_initial_layer: [(profile.nozzleTemp + 5).toString()],
    hot_plate_temp: [profile.bedTemp.toString()],
    hot_plate_temp_initial_layer: [profile.bedTemp.toString()],
    textured_plate_temp: [profile.bedTemp.toString()],
    textured_plate_temp_initial_layer: [profile.bedTemp.toString()],
    chamber_temperature: [(profile.chamberTemp ?? 35).toString()],
    fan_max_speed: [profile.coolingFanSpeed.toString()],
    fan_min_speed: [Math.round(profile.coolingFanSpeed * 0.7).toString()],
    additional_cooling_fan_speed: [(profile.auxFanSpeed ?? 70).toString()],
    filament_max_volumetric_speed: [(profile.flowRateMm3s || 21).toString()],
    filament_flow_ratio: [(profile.flowRatio ?? 0.98).toString()],
    enable_pressure_advance: [(profile.pressureAdvance ?? 0.02) > 0 ? '1' : '0'],
    pressure_advance: [(profile.pressureAdvance ?? 0.02).toString()],
    filament_retraction_length: [(profile.retractionDistanceMm ?? 0.8).toString()],
    filament_retraction_speed: [(profile.retractionSpeedMmS ?? 35).toString()],
    filament_z_hop: [(profile.zHopMm ?? 0.4).toString()],

    // 6. Legacy nested filament & metadata block for universal compatibility
    filament: {
      type: profile.material,
      color: profile.materialColor,
      nozzle_diameter: nozzleDia,
      nozzle_temperature: profile.nozzleTemp.toString(),
      bed_temperature: profile.bedTemp.toString(),
      chamber_temperature: (profile.chamberTemp ?? 35).toString(),
      max_volumetric_speed: (profile.flowRateMm3s || 21).toString(),
      flow_ratio: (profile.flowRatio ?? 0.98).toString(),
      pressure_advance: (profile.pressureAdvance ?? 0.02).toString(),
      retraction_length: (profile.retractionDistanceMm ?? 0.8).toString(),
      retraction_speed: (profile.retractionSpeedMmS ?? 35).toString(),
      z_hop: (profile.zHopMm ?? 0.4).toString(),
    },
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
    posArray: Float32Array | THREE.BufferAttribute
  ): number => {
    const isAttr = 'count' in posArray;
    const vertexCount = isAttr ? posArray.count : Math.floor(posArray.length / 3);
    const tCount = Math.floor(vertexCount / 3);

    pushXmlStr(`    <object id="${objId}" name="${objName}" type="model">\n      <mesh>\n        <vertices>\n`);
    const CHUNK = 4096;
    let buf: string[] = [];
    for (let i = 0; i < vertexCount; i++) {
      const x = isAttr ? posArray.getX(i) : posArray[i * 3];
      const y = isAttr ? posArray.getY(i) : posArray[i * 3 + 1];
      const z = isAttr ? posArray.getZ(i) : posArray[i * 3 + 2];
      const vx = x + 128;
      const vy = z + 128;
      const vz = Math.max(0, y);
      buf.push(`          <vertex x="${vx.toFixed(4)}" y="${vy.toFixed(4)}" z="${vz.toFixed(4)}" />`);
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
    for (let t = 0; t < tCount; t++) {
      const v1 = t * 3;
      const v2 = t * 3 + 1;
      const v3 = t * 3 + 2;
      buf.push(`          <triangle v1="${v1}" v2="${v3}" v3="${v2}" />`);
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
    return tCount;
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

  const buildObjectSettingsBlock = (
    objId: number,
    objName: string,
    faceCount: number,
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
    <metadata key="support_style" value="${profile.supportMode === 'tree' ? `tree_${profile.treeStyle || 'organic'}` : 'default'}"/>
    <metadata key="support_threshold_angle" value="${profile.supportAngleThreshold ?? 45}"/>
    <metadata key="tree_support_branch_diameter" value="${profile.supportBranchDiameter ?? 2.2}"/>
    <metadata key="tree_support_branch_angle" value="${profile.supportBranchAngle ?? 45}"/>
    <metadata key="support_top_z_distance" value="${profile.supportTopZDistance ?? 0.2}"/>
    <metadata key="support_bottom_z_distance" value="${profile.supportBottomZDistance ?? 0.2}"/>
    <metadata key="support_interface_top_layers" value="${profile.supportInterfaceLayers ?? 2}"/>
    <metadata key="support_on_build_plate_only" value="${profile.supportOnBuildPlateOnly !== false ? '1' : '0'}"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="${objName}"/>
      <metadata key="face_count" value="${faceCount}"/>
    </part>
  </object>`;

  // Nếu người dùng đã đính kèm 3D Tree Support thành Object riêng thì tắt auto-support để tránh sinh chồng 2 lần
  const autoSupportInBambu = !includeSupportMesh && profile.supportMode !== 'none';

  pushXmlStr(`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
  <metadata name="Application">BambuStudio-01.10.00.00</metadata>
  <metadata name="BambuStudio:3mfVersion">1</metadata>
  <metadata name="Title">${modelName}</metadata>
  <resources>\n`);

  let nextObjId = 1;

  if (bambuParts && bambuParts.length > 1) {
    // Xuất riêng từng chi tiết lẻ thành từng <object> độc lập để trong Bambu Studio vẫn di chuyển rời từng chi tiết được
    bambuParts.forEach((part, idx) => {
      const objId = idx + 1;
      nextObjId = objId + 1;
      const partSafeName = (part.name || `${safeName}_Part_${objId}`).replace(/[<>&"]/g, '_');
      const tCount = appendObjectMeshXml(objId, partSafeName, part.positions);
      buildItemXmlBlocks.push(`    <item objectid="${objId}" printable="1" />`);
      settingsObjectBlocks.push(buildObjectSettingsBlock(objId, partSafeName, tCount, autoSupportInBambu));
      settingsInstanceBlocks.push(`    <model_instance>
      <metadata key="object_id" value="${objId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${objId}"/>
    </model_instance>`);
    });
  } else {
    const posAttr = exportGeom.getAttribute('position') as THREE.BufferAttribute;
    const tCount = appendObjectMeshXml(1, safeName, posAttr);
    buildItemXmlBlocks.push(`    <item objectid="1" printable="1" />`);
    settingsObjectBlocks.push(buildObjectSettingsBlock(1, safeName, tCount, autoSupportInBambu));
    settingsInstanceBlocks.push(`    <model_instance>
      <metadata key="object_id" value="1"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="1"/>
    </model_instance>`);
    nextObjId = 2;
  }

  // 2. Nếu người dùng chọn Xuất KÈM Tree Support -> Đóng gói thành một <object> TÁCH BIỆT hoàn toàn (không bao giờ hàn dính vào mẫu)
  if (includeSupportMesh && profile.supportMode !== 'none') {
    const supportGeom = buildExportSupportGeometry(exportGeom, profile);
    const supPosAttr = supportGeom?.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (supPosAttr && supPosAttr.count >= 3) {
      const supObjId = nextObjId;
      const supName = `${safeName}_Tree_Support`;
      const tCount = appendObjectMeshXml(supObjId, supName, supPosAttr);
      buildItemXmlBlocks.push(`    <item objectid="${supObjId}" printable="1" />`);
      settingsObjectBlocks.push(buildObjectSettingsBlock(supObjId, supName, tCount, false));
      settingsInstanceBlocks.push(`    <model_instance>
      <metadata key="object_id" value="${supObjId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${supObjId}"/>
    </model_instance>`);
    }
    supportGeom?.dispose();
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
    <header_item key="X-BBL-Client-Version" value="01.10.00.00"/>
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
  <Default Extension="json" ContentType="application/json" />
</Types>`;

  const bambuJson = generateBambuOrcaProfileJson(profile, metrics, modelName);

  const zipFiles: Record<string, Uint8Array> = {
    '_rels/.rels': strToU8(relsXml),
    '[Content_Types].xml': strToU8(contentTypesXml),
    '3D/3dmodel.model': modelBytes,
    'Metadata/project_settings.config': strToU8(bambuJson),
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
    const supGeom = buildExportSupportGeometry(exportGeom, profile);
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
      exportGeom = combined;
    }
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
