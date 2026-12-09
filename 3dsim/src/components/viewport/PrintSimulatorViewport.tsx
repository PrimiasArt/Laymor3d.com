import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  ISimulationProfile,
  ISimulationState,
  IPreflightReport,
  SlicerRenderMode,
  IModelTransform,
  ISampleModel,
  ViewportDisplayMode,
  SimulatorEngineType,
  IProSlicerTelemetry,
} from '@/types/simulator';
import { ISlicingMetrics } from '@/services/slicingEngine';
import { generateDefect3DGroup, getActiveDefectAlert } from '@/services/defectSimulation';
import { layerSliceCache, createSliceToolpathMeshes } from '@/services/meshSlicer';
import {
  loadNativeBambuSupport,
  getCachedNativeSupport,
  buildNativeSupportMesh,
  loadFullBambuToolpaths,
  buildFullFilamentPreviewMesh,
} from '@/services/nativeSupportLoader';
import {
  sliceUniversalGeometryAsync,
} from '@/services/universalSlicerEngine';
import {
  sliceGeometryWithOrcaWasm,
  buildOrcaSliceCacheKey,
  buildOrcaGpuToolpathGroup,
  warmupOrcaWasmEngine,
  prepareModelForSupportPaint,
  applySupportPaintStroke,
  previewSupportFillUnderCursor,
  clearAllSupportPaint,
  setSupportPaintOverhangFilter,
  getSupportPaintOverlay,
  getBambuMaterialDensityGcm3,
  type IOrcaWasmSliceBundle,
  type IOrcaWasmSliceStats,
  type SupportPaintRole,
  type SupportPaintTool,
} from '@/services/orcaWasmSlicerService';
import type {
  FilamentColorScheme,
  IActiveMoveTelemetry,
} from '@/services/volumetricFilamentRenderer';
import { BuildPlateToolbar } from './BuildPlateToolbar';
import { ProSlicerTelemetryPanel } from '@/components/controls/ProSlicerTelemetryPanel';
import {
  IconAngle,
  IconChevronUp,
  IconChevronDown,
  IconImport,
  IconCheckShield,
  IconClose,
  IconSliders,
  IconLayers,
  IconNozzle,
  IconSupport,
  Icon360Rotate,
} from '@/components/icons/MinimalIcons';

interface PrintSimulatorViewportProps {
  geometry: THREE.BufferGeometry;
  profile: ISimulationProfile;
  simulationState: ISimulationState;
  slicingMetrics: ISlicingMetrics;
  preflightReport: IPreflightReport;
  showHeatmap: boolean;
  onToggleHeatmap?: () => void;
  showToolhead: boolean;
  onToggleToolhead?: () => void;
  showSupport: boolean;
  onToggleSupport?: () => void;
  cameraView: 'iso' | 'top' | 'front' | 'nozzle';
  onSetCameraView?: (view: 'iso' | 'top' | 'front' | 'nozzle') => void;
  renderMode: SlicerRenderMode;
  onSetRenderMode?: (mode: SlicerRenderMode) => void;
  viewMode?: ViewportDisplayMode;
  onToggleViewMode?: (mode: ViewportDisplayMode) => void;
  modelTransform: IModelTransform;
  onChangeTransform: (newTransform: IModelTransform) => void;
  onResetTransform: () => void;
  onAutoLayFlat: () => void;
  onStepLayer: (delta: number) => void;
  onScrubProgress: (progress: number) => void;
  onApplyFix: (patch: Partial<ISimulationProfile>) => void;
  onUploadFile: (file: File) => void;
  onRegisterCaptureSnapshot?: (fn: () => string | null) => void;
  isSmoothTimelapseActive?: boolean;
  currentModel?: ISampleModel;
  theme?: 'dark' | 'light';
  onOpenReportModal?: () => void;
  simulatorEngine?: SimulatorEngineType;
  proTelemetry?: IProSlicerTelemetry;
  gcodeLines?: string[];
  isProfileOpen?: boolean;
  plates?: Array<{
    plateId: number;
    plateName: string;
    partCount: number;
    hasNativeSupport: boolean;
  }>;
  activePlateId?: number;
  onSelectPlate?: (plateId: number) => void;
  hasNativeBambuSupport?: boolean;
  onImportBambuGcode?: () => void;
  onOrcaStatsReady?: (stats: IOrcaWasmSliceStats) => void;
  onOrcaStatusChange?: (status: {
    active: boolean;
    ready: boolean;
    percent: number | null;
    label: string | null;
  }) => void;
  treeResliceNonce?: number;
  isTreeQuickPopoverOpen?: boolean;
  onSetTreeQuickPopoverOpen?: (open: boolean) => void;
  onGenerateTreeSupport?: (opts?: {
    forceReslice?: boolean;
    openPopover?: boolean;
    patch?: Partial<ISimulationProfile>;
  }) => void;
  onChangeProfile?: (patch: Partial<ISimulationProfile>) => void;
  uiMode?: 'basic' | 'pro';
}

export function PrintSimulatorViewport({
  geometry,
  profile,
  simulationState,
  slicingMetrics,
  preflightReport,
  showHeatmap,
  onToggleHeatmap,
  showToolhead,
  onToggleToolhead,
  showSupport,
  onToggleSupport,
  cameraView,
  onSetCameraView,
  renderMode,
  onSetRenderMode,
  viewMode = 'cad',
  onToggleViewMode,
  modelTransform,
  onChangeTransform,
  onResetTransform,
  onAutoLayFlat,
  onStepLayer,
  onScrubProgress,
  onApplyFix,
  onUploadFile,
  onRegisterCaptureSnapshot,
  isSmoothTimelapseActive,
  currentModel,
  theme = 'dark',
  onOpenReportModal,
  simulatorEngine = 'wasm_client',
  proTelemetry,
  gcodeLines = [],
  isProfileOpen = true,
  plates = [],
  activePlateId = 1,
  onSelectPlate,
  hasNativeBambuSupport = false,
  onImportBambuGcode,
  onOrcaStatsReady,
  onOrcaStatusChange,
  treeResliceNonce = 0,
  isTreeQuickPopoverOpen = false,
  onSetTreeQuickPopoverOpen,
  onGenerateTreeSupport,
  onChangeProfile,
  uiMode = 'pro',
}: PrintSimulatorViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Three.js References
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const modelRootGroupRef = useRef<THREE.Group | null>(null);
  const worldSliceGroupRef = useRef<THREE.Group | null>(null);
  const worldMinYOffsetRef = useRef<number>(0);
  const pivotCenterRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const isGizmoDraggingRef = useRef<boolean>(false);
  const dragVerticalStartRef = useRef<{ clientY: number; startPosY: number } | null>(null);
  const geometryRef = useRef<THREE.BufferGeometry>(geometry);
  geometryRef.current = geometry;
  const lastOrcaCacheKeyRef = useRef<string>('');
  const modelMeshRef = useRef<THREE.Mesh | null>(null);
  const ghostMeshRef = useRef<THREE.Mesh | null>(null);
  const fullFilamentGroupRef = useRef<THREE.Group | null>(null);
  const clippingPlaneRef = useRef<THREE.Plane | null>(null);
  const toolheadGroupRef = useRef<THREE.Group | null>(null);
  const gantryBarRef = useRef<THREE.Mesh | null>(null);
  const activeSliceGroupRef = useRef<THREE.Group | null>(null);
  const supportGroupRef = useRef<THREE.Group | null>(null);
  const defectGroupRef = useRef<THREE.Group | null>(null);
  const footprintMeshRef = useRef<THREE.Mesh | null>(null);
  const lastRenderedLayerRef = useRef<number>(-1);

  // C++ Support Painting Mode State & Meshes
  const [isPaintModeOpen, setIsPaintModeOpen] = useState(false);
  const [paintRole, setPaintRole] = useState<SupportPaintRole>('enforcer');
  const [paintTool, setPaintTool] = useState<SupportPaintTool>('sphere');
  const [paintBrushRadius, setPaintBrushRadius] = useState<number>(5.0);
  const [paintSmartAngle, setPaintSmartAngle] = useState<number>(profile.supportAngleThreshold ?? 30);
  const [paintOverhangOnly, setPaintOverhangOnly] = useState<boolean>(false);
  const [paintCounts, setPaintCounts] = useState<{ enf: number; blk: number }>({ enf: 0, blk: 0 });
  const [paintStatusLabel, setPaintStatusLabel] = useState<string | null>(null);
  const [paintSliceTrigger, setPaintSliceTrigger] = useState<number>(0);

  const paintRaycastMeshRef = useRef<THREE.Mesh | null>(null);
  const paintEnfMeshRef = useRef<THREE.Mesh | null>(null);
  const paintBlkMeshRef = useRef<THREE.Mesh | null>(null);
  const paintFillPreviewMeshRef = useRef<THREE.Mesh | null>(null);
  const isPaintingStrokeRef = useRef(false);
  const prevPaintPointRef = useRef<[number, number, number] | null>(null);
  const lastPaintMoveAtRef = useRef<number>(0);

  const transformControlsRef = useRef<TransformControls | null>(null);
  const [activeGizmoMode, setActiveGizmoMode] = useState<'move' | 'rotate' | 'scale' | null>(null);
  const [is360ControlActive, setIs360ControlActive] = useState<boolean>(false);
  const [active360Tool, setActive360Tool] = useState<'orbit' | 'move' | 'rotate' | 'scale'>('orbit');
  const is360ControlActiveRef = useRef<boolean>(false);
  is360ControlActiveRef.current = is360ControlActive;
  const active360ToolRef = useRef<'orbit' | 'move' | 'rotate' | 'scale'>('orbit');
  active360ToolRef.current = active360Tool;

  const onChangeTransformRef = useRef(onChangeTransform);
  onChangeTransformRef.current = onChangeTransform;
  const modelTransformRef = useRef(modelTransform);
  modelTransformRef.current = modelTransform;

  // Model Drag on Build Plate Refs
  const isDraggingModelRef = useRef(false);
  const dragPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const dragOffsetRef = useRef(new THREE.Vector3());
  const raycasterRef = useRef(new THREE.Raycaster());
  const mousePosRef = useRef(new THREE.Vector2());

  // Drag & Drop & Bambu Preview State
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [fixedNotice, setFixedNotice] = useState<string | null>(null);
  const [isDefectDismissed, setIsDefectDismissed] = useState(false);
  const [showSlicingLegend, setShowSlicingLegend] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1600 : false
  );
  const [filamentColorScheme, setFilamentColorScheme] = useState<FilamentColorScheme>('line_type');
  const [intraLayerProgress, setIntraLayerProgress] = useState<number>(1.0);
  const [slicingProgressPct, setSlicingProgressPct] = useState<number | null>(null);
  const [orcaProgressLabel, setOrcaProgressLabel] = useState<string | null>(null);
  const [orcaSliceBundle, setOrcaSliceBundle] = useState<IOrcaWasmSliceBundle | null>(null);
  const [showTravelMoves, setShowTravelMoves] = useState<boolean>(false);
  const [activeMoveTelemetry, setActiveMoveTelemetry] = useState<IActiveMoveTelemetry | null>(null);
  const sliceJobTokenRef = useRef<number>(0);
  const orcaJobTokenRef = useRef<number>(0);
  const orcaSliceBundleRef = useRef<IOrcaWasmSliceBundle | null>(null);
  orcaSliceBundleRef.current = orcaSliceBundle;
  const lastGeometryUuidRef = useRef<string>(geometry.uuid);

  const bakeTransformForOrca = (src: THREE.BufferGeometry, tr: IModelTransform) => {
    src.computeBoundingBox();
    const origBox = src.boundingBox || new THREE.Box3();
    const cx = (origBox.min.x + origBox.max.x) * 0.5;
    const cy = (origBox.min.y + origBox.max.y) * 0.5;
    const cz = (origBox.min.z + origBox.max.z) * 0.5;

    const hasRot =
      Math.abs(tr.rotation[0]) > 1e-4 ||
      Math.abs(tr.rotation[1]) > 1e-4 ||
      Math.abs(tr.rotation[2]) > 1e-4;
    const hasScale = Math.abs(tr.scale - 1) > 1e-4;
    const baked = src.clone();

    // Đưa tâm hình học 3D về (0, 0, 0) trước khi xoay đồng tâm & scale -> đồng bộ 100% với modelRootGroup!
    baked.translate(-cx, -cy, -cz);
    if (hasRot || hasScale) {
      const mat = new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0, 0),
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(tr.rotation[0], tr.rotation[1], tr.rotation[2], 'XYZ')
        ),
        new THREE.Vector3(tr.scale, tr.scale, tr.scale)
      );
      baked.applyMatrix4(mat);
    }

    baked.computeBoundingBox();
    const postRotMinY = baked.boundingBox?.min.y ?? 0;
    const pivotCenterX = cx * tr.scale;
    const pivotCenterY = -postRotMinY;
    const pivotCenterZ = cz * tr.scale;
    baked.translate(pivotCenterX, pivotCenterY, pivotCenterZ);
    baked.computeBoundingBox();
    return {
      bakedGeom: baked,
      minYOffset: postRotMinY,
      pivotCenterX,
      pivotCenterY,
      pivotCenterZ,
    };
  };

  const applyFlatTrisToMesh = (mesh: THREE.Mesh | null, flatTris: Float32Array) => {
    if (!mesh) return;
    mesh.geometry?.dispose();
    if (!flatTris || flatTris.length < 9) {
      mesh.geometry = new THREE.BufferGeometry();
      mesh.visible = false;
      return;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(flatTris, 3));
    g.computeVertexNormals();
    mesh.geometry = g;
    mesh.visible = true;
  };

  const wasPaintModeOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isPaintModeOpen) {
      if (paintFillPreviewMeshRef.current) paintFillPreviewMeshRef.current.visible = false;
      if (wasPaintModeOpenRef.current) {
        wasPaintModeOpenRef.current = false;
        previewSupportFillUnderCursor({ tool: 'smart', clear: true }).catch(() => {});
      }
      return;
    }
    wasPaintModeOpenRef.current = true;

    let cancelled = false;
    setPaintStatusLabel('Đang chuẩn bị lưới C++ Paint...');
    const { bakedGeom, minYOffset, pivotCenterX, pivotCenterY, pivotCenterZ } =
      bakeTransformForOrca(geometry, modelTransformRef.current);
    worldMinYOffsetRef.current = minYOffset;
    pivotCenterRef.current = { x: pivotCenterX, y: pivotCenterY, z: pivotCenterZ };
    if (modelRootGroupRef.current && !isGizmoDraggingRef.current) {
      const p = modelTransformRef.current.position;
      modelRootGroupRef.current.position.set(
        pivotCenterX + p[0],
        pivotCenterY + p[1],
        pivotCenterZ + p[2]
      );
    }
    if (worldSliceGroupRef.current) {
      const p = modelTransformRef.current.position;
      worldSliceGroupRef.current.position.set(p[0], p[1], p[2]);
    }

    prepareModelForSupportPaint(bakedGeom)
      .then(async (prep) => {
        bakedGeom.dispose();
        if (cancelled) return;
        if (paintRaycastMeshRef.current) {
          paintRaycastMeshRef.current.geometry?.dispose();
          const rayGeom = new THREE.BufferGeometry();
          rayGeom.setAttribute('position', new THREE.BufferAttribute(prep.raycastPositions, 3));
          rayGeom.computeBoundingSphere();
          paintRaycastMeshRef.current.geometry = rayGeom;
        }
        await setSupportPaintOverhangFilter(paintOverhangOnly ? paintSmartAngle : 0);
        const overlay = await getSupportPaintOverlay();
        if (cancelled) return;
        applyFlatTrisToMesh(paintEnfMeshRef.current, overlay.enf);
        applyFlatTrisToMesh(paintBlkMeshRef.current, overlay.blk);
        setPaintCounts({
          enf: Math.floor(overlay.enf.length / 9),
          blk: Math.floor(overlay.blk.length / 9),
        });
        setPaintStatusLabel('Sẵn sàng: Nhấp / kéo trực tiếp trên mẫu để tô vùng đỡ!');
      })
      .catch((err) => {
        bakedGeom.dispose();
        if (!cancelled) {
          setPaintStatusLabel(`Lỗi chuẩn bị C++ Paint: ${err?.message || 'Error'}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isPaintModeOpen,
    geometry,
    modelTransform.scale,
    modelTransform.rotation[0],
    modelTransform.rotation[1],
    modelTransform.rotation[2],
  ]);

  // Sync overhang paint filter when user toggles or adjusts angle
  useEffect(() => {
    if (!isPaintModeOpen) return;
    setSupportPaintOverhangFilter(paintOverhangOnly ? paintSmartAngle : 0).catch(() => {});
  }, [isPaintModeOpen, paintOverhangOnly, paintSmartAngle]);

  // Khởi động ấm nhân C++ OrcaSlicer WASM ở chế độ nền
  useEffect(() => {
    const id = window.setTimeout(() => warmupOrcaWasmEngine(), 500);
    return () => window.clearTimeout(id);
  }, []);

  // Tự động mở bảng chú giải màu khi người dùng chuyển sang chế độ Sợi In
  useEffect(() => {
    if (viewMode === 'filament_preview') {
      setShowSlicingLegend(true);
    }
  }, [viewMode]);

  useEffect(() => {
    if (fullFilamentGroupRef.current?.userData?.setTravelVisible) {
      fullFilamentGroupRef.current.userData.setTravelVisible(showTravelMoves);
    }
  }, [showTravelMoves]);

  // Khi chuyển sang lớp dọc mới, đặt lại thanh kéo ngang của lớp đó về 100% giống Bambu Studio
  useEffect(() => {
    setIntraLayerProgress(1.0);
  }, [simulationState.currentLayer]);

  // Đồng bộ chế độ phổ màu (Line Type / Speed / Flow / Layer Time) xuống GPU Shader tức thì (0ms)
  useEffect(() => {
    if (fullFilamentGroupRef.current?.userData?.setColorScheme) {
      fullFilamentGroupRef.current.userData.setColorScheme(filamentColorScheme);
    }
  }, [filamentColorScheme]);

  // Đồng bộ thanh kéo ngang từng bước chạy đầu phun trong lớp hiện tại + dẫn hướng đầu phun 3D
  useEffect(() => {
    const fg = fullFilamentGroupRef.current;
    if (!fg?.userData) return;
    if (fg.userData.setIntraLayerProgress) {
      fg.userData.setIntraLayerProgress(intraLayerProgress);
    }
    if (fg.userData.getActiveMoveTelemetry && viewMode === 'filament_preview') {
      const tel: IActiveMoveTelemetry | null = fg.userData.getActiveMoveTelemetry(
        simulationState.currentLayer,
        intraLayerProgress
      );
      setActiveMoveTelemetry(tel);

      if (tel && intraLayerProgress < 0.998 && toolheadGroupRef.current && showToolhead) {
        const localPt = new THREE.Vector3(tel.position[0], tel.position[1], tel.position[2]);
        if (
          modelTransform.rotation[0] !== 0 ||
          modelTransform.rotation[1] !== 0 ||
          modelTransform.rotation[2] !== 0
        ) {
          localPt.applyEuler(
            new THREE.Euler(
              modelTransform.rotation[0],
              modelTransform.rotation[1],
              modelTransform.rotation[2]
            )
          );
        }
        const wx = localPt.x * modelTransform.scale + modelTransform.position[0];
        const wy = localPt.y * modelTransform.scale + modelTransform.position[1];
        const wz = localPt.z * modelTransform.scale + modelTransform.position[2];
        toolheadGroupRef.current.visible = true;
        toolheadGroupRef.current.position.set(wx, wy, wz);
        if (gantryBarRef.current) {
          gantryBarRef.current.visible = true;
          gantryBarRef.current.position.set(0, wy + 20, wz - 7);
        }
      }
    }
  }, [
    intraLayerProgress,
    simulationState.currentLayer,
    viewMode,
    showToolhead,
    modelTransform,
  ]);

  // Live Defect Alert at current layer
  const activeDefect = useMemo(() => {
    return getActiveDefectAlert(
      simulationState.currentLayer,
      simulationState.totalLayers,
      profile,
      preflightReport
    );
  }, [simulationState.currentLayer, simulationState.totalLayers, profile, preflightReport]);

  useEffect(() => {
    setIsDefectDismissed(false);
  }, [simulationState.currentLayer]);

  // Đồng bộ màu nền 3D Canvas & Fog theo LAYMOR Light (#eef3f9) / Dark (#0b1120)
  useEffect(() => {
    if (!sceneRef.current) return;
    const bgHex = theme === 'light' ? 0xeef3f9 : 0x0b1120;
    sceneRef.current.background = new THREE.Color(bgHex);
    sceneRef.current.fog = new THREE.FogExp2(bgHex, theme === 'light' ? 0.0011 : 0.0014);
  }, [theme]);

  // 1. Khởi tạo Three.js Scene, Camera, Lights, Bed
  useEffect(() => {
    if (!containerRef.current) return;

    const width = Math.max(1, containerRef.current.clientWidth);
    const height = Math.max(1, containerRef.current.clientHeight);

    // 1.1 Scene
    const scene = new THREE.Scene();
    const initialBgHex = theme === 'light' ? 0xeef3f9 : 0x0b1120;
    scene.background = new THREE.Color(initialBgHex);
    scene.fog = new THREE.FogExp2(initialBgHex, theme === 'light' ? 0.0011 : 0.0014);
    sceneRef.current = scene;
    (window as any).__scene = scene;

    // 1.2 Camera
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 1000);
    camera.position.set(115, 100, 140);
    cameraRef.current = camera;

    // 1.3 Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true, // CRITICAL: Bảo toàn drawing buffer để toDataURL() không bị trả về ảnh đen/rỗng
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.localClippingEnabled = true;
    renderer.domElement.id = 'printsim-3d-canvas';
    renderer.domElement.setAttribute('data-viewport-canvas', 'true');

    // Dọn dẹp sạch mọi canvas cũ (ngăn ngừa duplicate canvas do React StrictMode)
    while (containerRef.current.firstChild) {
      containerRef.current.removeChild(containerRef.current.firstChild);
    }
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Hàm chụp snapshot 3D chính xác, re-render ngay trước khi xuất dataURL
    const captureSnapshotFn = () => {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return null;
      rendererRef.current.render(sceneRef.current, cameraRef.current);
      return rendererRef.current.domElement.toDataURL('image/png');
    };

    (window as any).__capture3DViewportSnapshot = captureSnapshotFn;

    // Đăng ký callback chụp ảnh Canvas HD cho Timelapse Studio
    if (onRegisterCaptureSnapshot) {
      onRegisterCaptureSnapshot(captureSnapshotFn);
    }

    // 1.4 Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.01;
    controls.minDistance = 20;
    controls.maxDistance = 850;
    controls.target.set(0, 18, 0);
    controls.enabled = false;
    controlsRef.current = controls;

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.size = 0.85;
    transformControls.space = 'local';
    const gizmoHelper = typeof (transformControls as any).getHelper === 'function'
      ? (transformControls as any).getHelper()
      : transformControls;
    scene.add(gizmoHelper);
    transformControlsRef.current = transformControls;

    transformControls.addEventListener('dragging-changed', (event: any) => {
      const dragging = Boolean(event.value);
      isGizmoDraggingRef.current = dragging;
      if (controlsRef.current) {
        controlsRef.current.enabled =
          !dragging && is360ControlActiveRef.current && active360ToolRef.current === 'orbit';
      }
      // Khi thả tay sau khi xoay đồng tâm: cập nhật lại khoảng cách đáy mới nhẹ nhàng (không giật trong lúc xoay)
      if (!dragging && modelRootGroupRef.current) {
        const res = bakeTransformForOrca(geometryRef.current, modelTransformRef.current);
        res.bakedGeom.dispose();
        worldMinYOffsetRef.current = res.minYOffset;
        pivotCenterRef.current = {
          x: res.pivotCenterX,
          y: res.pivotCenterY,
          z: res.pivotCenterZ,
        };
        const p = modelTransformRef.current.position;
        modelRootGroupRef.current.position.set(
          res.pivotCenterX + p[0],
          res.pivotCenterY + p[1],
          res.pivotCenterZ + p[2]
        );
        if (worldSliceGroupRef.current) {
          worldSliceGroupRef.current.position.set(p[0], p[1], p[2]);
        }
        if (footprintMeshRef.current) {
          footprintMeshRef.current.position.set(res.pivotCenterX + p[0], 0.08, res.pivotCenterZ + p[2]);
        }
      }
    });

    transformControls.addEventListener('objectChange', () => {
      if (!modelRootGroupRef.current) return;
      const tool = active360ToolRef.current;
      if (tool === 'rotate') {
        const rot = modelRootGroupRef.current.rotation;
        onChangeTransformRef.current({
          ...modelTransformRef.current,
          rotation: [rot.x, rot.y, rot.z],
        });
      } else if (tool === 'move') {
        const pos = modelRootGroupRef.current.position;
        const piv = pivotCenterRef.current;
        const clampedX = Number(Math.max(-120, Math.min(120, pos.x - piv.x)).toFixed(1));
        const clampedY = Number(Math.max(-60, Math.min(220, pos.y - piv.y)).toFixed(1));
        const clampedZ = Number(Math.max(-120, Math.min(120, pos.z - piv.z)).toFixed(1));
        if (worldSliceGroupRef.current) {
          worldSliceGroupRef.current.position.set(clampedX, clampedY, clampedZ);
        }
        if (footprintMeshRef.current) {
          footprintMeshRef.current.position.set(piv.x + clampedX, 0.08, piv.z + clampedZ);
        }
        onChangeTransformRef.current({
          ...modelTransformRef.current,
          position: [clampedX, clampedY, clampedZ],
        });
      } else if (tool === 'scale') {
        const s = modelRootGroupRef.current.scale;
        const prev = modelTransformRef.current.scale || 1.0;
        const dx = Math.abs(s.x - prev);
        const dy = Math.abs(s.y - prev);
        const dz = Math.abs(s.z - prev);
        const dominant = dx >= dy && dx >= dz ? s.x : dy >= dz ? s.y : s.z;
        const uniform = Number(Math.max(0.1, Math.min(5.0, dominant)).toFixed(2));
        modelRootGroupRef.current.scale.set(uniform, uniform, uniform);
        onChangeTransformRef.current({
          ...modelTransformRef.current,
          scale: uniform,
        });
      }
    });

    // 1.5 Professional Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambientLight);

    const mainKeyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    mainKeyLight.position.set(90, 160, 100);
    mainKeyLight.castShadow = true;
    mainKeyLight.shadow.mapSize.width = 2048;
    mainKeyLight.shadow.mapSize.height = 2048;
    mainKeyLight.shadow.bias = -0.0001;
    scene.add(mainKeyLight);

    const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
    cyanRimLight.position.set(-100, 80, -90);
    scene.add(cyanRimLight);

    const warmFillLight = new THREE.DirectionalLight(0xf59e0b, 0.5);
    warmFillLight.position.set(0, -30, 80);
    scene.add(warmFillLight);

    // 1.6 Textured PEI Build Plate (256x256mm Bambu / Voron standard)
    const bedGroup = createHeatedBedPlate();
    scene.add(bedGroup);

    // 1.7 Clipping Plane (Cắt lớp mô hình theo chiều cao trục Y)
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
    clippingPlaneRef.current = clipPlane;

    // 1.8 CoreXY Gantry Bar (Thanh trượt trục X carbon)
    const gantryGeom = new THREE.CylinderGeometry(2, 2, 260, 16);
    gantryGeom.rotateZ(Math.PI / 2);
    const gantryMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.8,
      roughness: 0.3,
    });
    const gantryBar = new THREE.Mesh(gantryGeom, gantryMat);
    gantryBar.castShadow = true;
    scene.add(gantryBar);
    gantryBarRef.current = gantryBar;

    // 1.9 Virtual Toolhead & Downward Task Spotlight
    const toolhead = createVirtualToolhead();
    toolheadGroupRef.current = toolhead;
    scene.add(toolhead);

    // 1.9.5 Root Model Group (Chứa toàn bộ cụm mô hình phôi STL; transform áp trực tiếp trên group này)
    const modelRootGroup = new THREE.Group();
    modelRootGroup.name = 'model_root_group';
    scene.add(modelRootGroup);
    modelRootGroupRef.current = modelRootGroup;

    // 1.9.6 World-Aligned Slicer Group (Chứa Support C++, Sợi GPU, và lớp sơn Support đã bake đúng rotation/scale thế giới)
    const worldSliceGroup = new THREE.Group();
    worldSliceGroup.name = 'world_slice_group';
    scene.add(worldSliceGroup);
    worldSliceGroupRef.current = worldSliceGroup;

    // 1.9.7 Paint Overlay Meshes (Enforcer Green #10b981, Blocker Red #f43f5e, Fill Hover #38bdf8)
    const paintRaycastMat = new THREE.MeshBasicMaterial({
      visible: false,
      side: THREE.DoubleSide,
    });
    const paintRaycastMesh = new THREE.Mesh(new THREE.BufferGeometry(), paintRaycastMat);
    paintRaycastMesh.name = 'support_paint_raycast_proxy';
    worldSliceGroup.add(paintRaycastMesh);
    paintRaycastMeshRef.current = paintRaycastMesh;

    const createPaintOverlayMesh = (colorHex: number, opacity: number, name: string) => {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.name = name;
      m.renderOrder = 12;
      worldSliceGroup.add(m);
      return m;
    };
    paintEnfMeshRef.current = createPaintOverlayMesh(0x10b981, 0.72, 'paint_enforcer_overlay');
    paintBlkMeshRef.current = createPaintOverlayMesh(0xf43f5e, 0.72, 'paint_blocker_overlay');
    paintFillPreviewMeshRef.current = createPaintOverlayMesh(0x38bdf8, 0.48, 'paint_fill_preview_overlay');

    // 1.10 Active Slice Group (Chứa đường toolpath perimeters + infill trên mặt cắt)
    const activeSliceGroup = new THREE.Group();
    modelRootGroup.add(activeSliceGroup);
    activeSliceGroupRef.current = activeSliceGroup;

    // 1.11 Window + Container ResizeObserver Listener (giúp Canvas tự co giãn tức thì khi đóng/mở Sidebar hoặc wrap Header)
    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w <= 0 || h <= 0) return;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => handleResize())
        : null;
    resizeObserver?.observe(containerRef.current);

    // 1.12 Render & Animation Loop
    let animId: number;
    const startTime = performance.now();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();

      const elapsedTime = (performance.now() - startTime) / 1000;

      // Hiệu ứng cánh quạt làm mát quay khi đang in
      if (toolheadGroupRef.current) {
        const fan = toolheadGroupRef.current.getObjectByName('cooling_fan');
        if (fan && simulationState.isPlaying) {
          fan.rotation.y += 0.35;
        }

        // Đèn LED đầu phun thở nhẹ
        const ledRing = toolheadGroupRef.current.getObjectByName('led_ring') as THREE.Mesh;
        if (ledRing && ledRing.material instanceof THREE.MeshStandardMaterial) {
          const pulse = 0.85 + Math.sin(elapsedTime * 4) * 0.2;
          ledRing.material.emissiveIntensity = pulse;
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      transformControls.dispose();
      scene.remove(gizmoHelper as any);
      delete (window as any).__capture3DViewportSnapshot;
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2. Cập nhật Model Meshes khi Geometry, Profile, hoặc RenderMode đổi
  useEffect(() => {
    if (!sceneRef.current) return;
    const parentGroup = modelRootGroupRef.current || sceneRef.current;

    // Dọn dẹp model cũ
    if (modelMeshRef.current) {
      parentGroup.remove(modelMeshRef.current);
      modelMeshRef.current.geometry.dispose();
      if (Array.isArray(modelMeshRef.current.material)) {
        modelMeshRef.current.material.forEach((m) => m.dispose());
      } else {
        modelMeshRef.current.material.dispose();
      }
      modelMeshRef.current = null;
    }

    if (ghostMeshRef.current) {
      parentGroup.remove(ghostMeshRef.current);
      ghostMeshRef.current.geometry.dispose();
      if (Array.isArray(ghostMeshRef.current.material)) {
        ghostMeshRef.current.material.forEach((m) => m.dispose());
      } else {
        ghostMeshRef.current.material.dispose();
      }
      ghostMeshRef.current = null;
    }

    // Đưa tâm hình học 3D của mẫu về đúng gốc (0, 0, 0) để Gizmo xoay đồng tâm hoàn hảo quanh tâm mẫu!
    geometry.computeBoundingBox();
    const bbox = geometry.boundingBox || new THREE.Box3();
    const cx = (bbox.min.x + bbox.max.x) * 0.5;
    const cy = (bbox.min.y + bbox.max.y) * 0.5;
    const cz = (bbox.min.z + bbox.max.z) * 0.5;

    const clonedGeom = geometry.clone();
    clonedGeom.translate(-cx, -cy, -cz);
    clonedGeom.computeBoundingBox();

    // Chuẩn bị Vertex Colors nếu ở chế độ Heatmap / Defects / Speed
    const isHeatmapActive = showHeatmap || renderMode === 'defects' || renderMode === 'speed';
    if (isHeatmapActive) {
      applyColorMap(clonedGeom, renderMode);
    }

    // 2.1 Ghost Preview Mesh (Khung hình 3D hoàn chỉnh siêu nét phong cách Hologram Slicer)
    // Giúp người dùng LUÔN thấy rõ toàn bộ mô hình trên bàn in ngay từ đầu
    const ghostMaterial = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      roughness: 0.25,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const ghostMesh = new THREE.Mesh(clonedGeom, ghostMaterial);
    ghostMesh.visible = viewMode !== 'filament_preview' && simulationState.currentProgress < 0.999;

    // Thêm đường viền Wireframe mảnh chỉ cho mẫu < 50k tam giác (tránh cấp phát 140MB GPU index buffer trên tượng ZBrush 2M tam giác)
    const clonedVertCount = clonedGeom.getAttribute('position')?.count || 0;
    if (clonedVertCount <= 150000) {
      const ghostWireMat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      });
      const ghostWireMesh = new THREE.Mesh(clonedGeom, ghostWireMat);
      ghostMesh.add(ghostWireMesh);
    }

    parentGroup.add(ghostMesh);
    ghostMeshRef.current = ghostMesh;

    // 2.2 Solid Printed Mesh (Thân vật in đặc, cắt lớp bởi ClippingPlane)
    let materialColor = new THREE.Color(profile.materialColor);
    if (renderMode === 'features') {
      materialColor = new THREE.Color(0xff6b00); // Màu tường ngoài chuẩn Slicer (Orange)
    }

    const isFuzzyActive = Boolean(profile.fuzzySkin && profile.fuzzySkin !== 'none');
    const isIroningActive = Boolean(profile.ironingEnabled);

    const baseRoughness =
      profile.material === 'PLA'
        ? 0.32
        : profile.material === 'PETG'
        ? 0.22
        : profile.material === 'TPU'
        ? 0.42
        : 0.55;

    const printedMaterial = new THREE.MeshStandardMaterial({
      color: isHeatmapActive ? 0xffffff : materialColor,
      vertexColors: isHeatmapActive,
      roughness: isFuzzyActive ? 0.86 : isIroningActive ? Math.max(0.12, baseRoughness - 0.14) : baseRoughness,
      metalness: profile.material === 'PLA-CF' || profile.material === 'PA-CF' ? 0.38 : isIroningActive ? 0.22 : 0.08,
      clippingPlanes: clippingPlaneRef.current ? [clippingPlaneRef.current] : [],
      clipShadows: true,
      side: THREE.DoubleSide,
    });

    const printedMesh = new THREE.Mesh(clonedGeom, printedMaterial);
    printedMesh.visible = viewMode !== 'filament_preview';
    printedMesh.castShadow = true;
    printedMesh.receiveShadow = true;

    // 2.2.1 Hiệu ứng 3D Fuzzy Skin (Hạt nhám nghệ thuật trên bề mặt mẫu giả lập)
    if (isFuzzyActive) {
      const fuzzyThickness = profile.fuzzySkinThickness || 0.3;
      const posAttr = clonedGeom.getAttribute('position');
      const normAttr = clonedGeom.getAttribute('normal');
      if (posAttr && normAttr) {
        const step = Math.max(1, Math.floor(posAttr.count / 3200));
        const fzPositions: number[] = [];
        for (let i = 0; i < posAttr.count; i += step) {
          const ny = normAttr.getY(i);
          if (profile.fuzzySkin === 'outside' && Math.abs(ny) > 0.65) continue;
          const jitter = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * fuzzyThickness;
          fzPositions.push(
            posAttr.getX(i) + normAttr.getX(i) * jitter,
            posAttr.getY(i) + normAttr.getY(i) * jitter,
            posAttr.getZ(i) + normAttr.getZ(i) * jitter
          );
        }
        const fzGeom = new THREE.BufferGeometry();
        fzGeom.setAttribute('position', new THREE.Float32BufferAttribute(fzPositions, 3));
        const fzMat = new THREE.PointsMaterial({
          color: materialColor.clone().multiplyScalar(0.82),
          size: Math.max(0.35, fuzzyThickness * 1.6),
          clippingPlanes: clippingPlaneRef.current ? [clippingPlaneRef.current] : [],
        });
        const fzPoints = new THREE.Points(fzGeom, fzMat);
        fzPoints.name = 'fuzzy_skin_overlay';
        printedMesh.add(fzPoints);
      }
    }

    // 2.2.2 Hiệu ứng 3D Top Surface Ironing (Mặt đỉnh là phẳng bóng kính)
    if (isIroningActive) {
      const posAttr = clonedGeom.getAttribute('position');
      const normAttr = clonedGeom.getAttribute('normal');
      const maxModelY = (clonedGeom.boundingBox?.max.y || 30);
      if (posAttr && normAttr) {
        const topTris: number[] = [];
        const count = posAttr.count;
        const triStride = Math.max(1, Math.floor(count / 3 / 4000)) * 3;
        for (let i = 0; i < count - 2; i += triStride) {
          const ny = (normAttr.getY(i) + normAttr.getY(i + 1) + normAttr.getY(i + 2)) / 3;
          const py = (posAttr.getY(i) + posAttr.getY(i + 1) + posAttr.getY(i + 2)) / 3;
          if (ny > 0.86 && py > maxModelY * 0.25) {
            topTris.push(
              posAttr.getX(i), posAttr.getY(i) + 0.04, posAttr.getZ(i),
              posAttr.getX(i + 1), posAttr.getY(i + 1) + 0.04, posAttr.getZ(i + 1),
              posAttr.getX(i + 2), posAttr.getY(i + 2) + 0.04, posAttr.getZ(i + 2)
            );
          }
        }
        if (topTris.length > 0) {
          const ironGeom = new THREE.BufferGeometry();
          ironGeom.setAttribute('position', new THREE.Float32BufferAttribute(topTris, 3));
          ironGeom.computeVertexNormals();
          const ironMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.28,
            roughness: 0.05,
            metalness: 0.85,
            clippingPlanes: clippingPlaneRef.current ? [clippingPlaneRef.current] : [],
          });
          const ironMesh = new THREE.Mesh(ironGeom, ironMat);
          ironMesh.name = 'ironing_top_cap';
          printedMesh.add(ironMesh);
        }
      }
    }

    parentGroup.add(printedMesh);
    modelMeshRef.current = printedMesh;

    (window as any).__THREE__ = THREE;
    (window as any).__DEBUG_THREE__ = {
      scene: sceneRef.current,
      camera: cameraRef.current,
      controls: controlsRef.current,
      printedMesh,
      ghostMesh,
      clippingPlane: clippingPlaneRef.current,
    };

    // 2.3 Cập nhật Khuyết Tật 3D Trực Quan (Spaghetti & Warping Peel)
    if (defectGroupRef.current) {
      parentGroup.remove(defectGroupRef.current);
      defectGroupRef.current = null;
    }

    const showVisualDefects = renderMode === 'defects';
    if (showVisualDefects) {
      const defects = generateDefect3DGroup(clonedGeom, profile, slicingMetrics, preflightReport);
      parentGroup.add(defects);
      defectGroupRef.current = defects;
    }

    const isSameGeometry = lastGeometryUuidRef.current === geometry.uuid;
    lastGeometryUuidRef.current = geometry.uuid;

    const isExplicitBambuGcode = Boolean(
      String((currentModel as any)?.path || '').startsWith('bambu-gcode-') ||
        String((currentModel as any)?.path || '').startsWith('bambu-native-')
    );

    const sliceTargetParent =
      !isExplicitBambuGcode && worldSliceGroupRef.current
        ? worldSliceGroupRef.current
        : parentGroup;

    const currentOrcaKey =
      lastOrcaCacheKeyRef.current || buildOrcaSliceCacheKey(geometry, profile);
    const readyOrcaBundle =
      !isExplicitBambuGcode &&
      orcaSliceBundleRef.current &&
      orcaSliceBundleRef.current.cacheKey === currentOrcaKey
        ? orcaSliceBundleRef.current
        : null;

    // 2.4 Cập nhật Support (Bảo toàn 100% lưới Orca C++ TreeSupport3D trên worldSliceGroupRef)
    const supportGroup = updateSupportStructures(
      parentGroup,
      clonedGeom,
      profile,
      showSupport && viewMode !== 'filament_preview',
      currentModel?.name || currentModel?.id,
      (currentModel as any)?.path,
      clippingPlaneRef.current || undefined,
      readyOrcaBundle,
      isSameGeometry,
      sliceTargetParent
    );
    supportGroupRef.current = supportGroup;

    // 2.4.5 Cập nhật Full Filament Toolpath Preview
    const removeExistingFilament = () => {
      for (const host of [parentGroup, worldSliceGroupRef.current]) {
        if (!host) continue;
        let old: THREE.Object3D | undefined;
        while ((old = host.getObjectByName('full_filament_preview_group')) !== undefined) {
          host.remove(old);
          if (old.userData?.dispose) {
            old.userData.dispose();
          } else {
            old.traverse((c) => {
              if (c instanceof THREE.LineSegments || c instanceof THREE.Points || c instanceof THREE.Mesh) {
                c.geometry.dispose();
                if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                else c.material.dispose();
              }
            });
          }
        }
      }
      fullFilamentGroupRef.current = null;
    };

    if (isExplicitBambuGcode) {
      removeExistingFilament();
      if (viewMode === 'filament_preview') {
        const token = ++sliceJobTokenRef.current;
        const modelKey = currentModel?.name || currentModel?.id || 'custom_model';
        const sliceKey = `${modelKey}_${profile.layerHeight}_${profile.infillType}_${profile.infillDensity}_${profile.wallLoops}_${profile.supportMode}_${profile.treeStyle}_${profile.seamPosition}_${profile.brimEnabled}`;
        setSlicingProgressPct(8);

        loadFullBambuToolpaths(modelKey, (currentModel as any)?.path)
          .then(async (loadedToolpaths) => {
            if (
              loadedToolpaths &&
              loadedToolpaths.outerWalls &&
              loadedToolpaths.outerWalls.length > 0
            ) {
              return loadedToolpaths;
            }
            const asyncRes = await sliceUniversalGeometryAsync(
              clonedGeom,
              sliceKey,
              profile,
              supportGroup,
              (pct) => {
                if (sliceJobTokenRef.current === token) setSlicingProgressPct(pct);
              }
            );
            return asyncRes.toolpathsData;
          })
          .then((toolpathsData) => {
            if (sliceJobTokenRef.current === token) setSlicingProgressPct(null);
            if (!sceneRef.current || !parentGroup || sliceJobTokenRef.current !== token) return;

            if (toolpathsData && toolpathsData.outerWalls && toolpathsData.outerWalls.length > 0) {
              removeExistingFilament();
              const filamentGroup = buildFullFilamentPreviewMesh(toolpathsData, profile);
              filamentGroup.visible = viewMode === 'filament_preview';
              parentGroup.add(filamentGroup);
              fullFilamentGroupRef.current = filamentGroup;

              filamentGroup.userData?.setColorScheme?.(filamentColorScheme);
              filamentGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);

              if (filamentGroup.userData?.updateVisibility) {
                filamentGroup.userData.updateVisibility({
                  showSupport: showSupport && profile.supportMode !== 'none',
                  brimEnabled: profile.brimEnabled,
                  infillDensity: profile.infillDensity,
                });
              }

              if (filamentGroup.userData?.updateLayer) {
                filamentGroup.userData.updateLayer(
                  simulationState.currentLayer,
                  simulationState.currentProgress,
                  clippingPlaneRef.current || undefined
                );
              }

              if (modelMeshRef.current) modelMeshRef.current.visible = false;
              if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
              if (supportGroupRef.current) supportGroupRef.current.visible = false;
              if (activeSliceGroupRef.current) activeSliceGroupRef.current.visible = false;
            } else {
              removeExistingFilament();
              if (modelMeshRef.current) modelMeshRef.current.visible = true;
            }
          })
          .catch(() => {
            if (sliceJobTokenRef.current === token) setSlicingProgressPct(null);
          });
      }
    } else {
      if (!isSameGeometry) {
        removeExistingFilament();
      } else if (readyOrcaBundle && !fullFilamentGroupRef.current) {
        const gpuGroup = buildOrcaGpuToolpathGroup(readyOrcaBundle.segData, profile);
        gpuGroup.visible = viewMode === 'filament_preview';
        sliceTargetParent.add(gpuGroup);
        fullFilamentGroupRef.current = gpuGroup;
        gpuGroup.userData?.setColorScheme?.(filamentColorScheme);
        gpuGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);
        gpuGroup.userData?.setTravelVisible?.(showTravelMoves);
        gpuGroup.userData?.updateLayer?.(
          simulationState.currentLayer,
          simulationState.currentProgress
        );
      }

      const showGpuFilamentNow =
        viewMode === 'filament_preview' &&
        Boolean(fullFilamentGroupRef.current && fullFilamentGroupRef.current.children.length > 0);
      if (fullFilamentGroupRef.current) {
        fullFilamentGroupRef.current.visible = showGpuFilamentNow;
      }
      printedMesh.visible = !showGpuFilamentNow;
      if (ghostMeshRef.current && showGpuFilamentNow) {
        ghostMeshRef.current.visible = false;
      }
    }

    // 2.5 Vòng định vị chân đế mô hình trên bàn in (luôn bám phẳng trên bàn PEI Y=0.08 ngay cả khi xoay/nâng mẫu)
    if (footprintMeshRef.current) {
      footprintMeshRef.current.parent?.remove(footprintMeshRef.current);
      footprintMeshRef.current.geometry.dispose();
      footprintMeshRef.current = null;
    }

    const footBbox = clonedGeom.boundingBox || new THREE.Box3();
    const footDimX = footBbox.max.x - footBbox.min.x;
    const footDimZ = footBbox.max.z - footBbox.min.z;
    const footRadius = Math.max(footDimX, footDimZ) / 2 + 3;

    const ringGeom = new THREE.RingGeometry(footRadius - 0.55, footRadius + 0.25, 48);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const footprintMesh = new THREE.Mesh(ringGeom, ringMat);
    const initBake = bakeTransformForOrca(geometry, modelTransform);
    initBake.bakedGeom.dispose();
    worldMinYOffsetRef.current = initBake.minYOffset;
    pivotCenterRef.current = {
      x: initBake.pivotCenterX,
      y: initBake.pivotCenterY,
      z: initBake.pivotCenterZ,
    };
    footprintMesh.position.set(
      initBake.pivotCenterX + modelTransform.position[0],
      0.08,
      initBake.pivotCenterZ + modelTransform.position[2]
    );
    footprintMesh.visible = viewMode === 'prepare';
    sceneRef.current.add(footprintMesh);
    footprintMeshRef.current = footprintMesh;

    // Đồng bộ ngay lập tức vị trí tâm 3D/xoay đồng tâm/tỉ lệ hiện tại
    if (modelRootGroupRef.current && !isGizmoDraggingRef.current) {
      modelRootGroupRef.current.position.set(
        initBake.pivotCenterX + modelTransform.position[0],
        initBake.pivotCenterY + modelTransform.position[1],
        initBake.pivotCenterZ + modelTransform.position[2]
      );
      modelRootGroupRef.current.rotation.set(
        modelTransform.rotation[0],
        modelTransform.rotation[1],
        modelTransform.rotation[2]
      );
      modelRootGroupRef.current.scale.set(
        modelTransform.scale,
        modelTransform.scale,
        modelTransform.scale
      );
    }
    // Làm mới mặt cắt Toolpath khi đổi Wall Loops / Infill / Line Width
    lastRenderedLayerRef.current = -1;
  }, [
    geometry,
    profile.material,
    profile.materialColor,
    profile.layerHeight,
    profile.firstLayerHeight,
    profile.lineWidth,
    profile.outerWallLineWidth,
    profile.wallLoops,
    profile.infillDensity,
    profile.infillType,
    profile.seamPosition,
    profile.ironingEnabled,
    profile.fuzzySkin,
    profile.fuzzySkinThickness,
    profile.supportMode,
    profile.treeStyle,
    profile.supportAngleThreshold,
    profile.supportOnBuildPlateOnly,
    profile.supportTopZDistance,
    profile.supportBranchDiameter,
    profile.supportBranchAngle,
    profile.supportInterfaceLayers,
    profile.brimEnabled,
    profile.brimType,
    profile.brimWidthMm,
    profile.raftLayers,
    profile.retractionDistanceMm,
    profile.pressureAdvance,
    showHeatmap,
    showSupport,
    renderMode,
    preflightReport,
    currentModel?.id,
    currentModel?.name,
    (currentModel as any)?.path,
  ]);

  // 2.5.5 Khi người dùng nạp file .gcode.3mf / .gcode gốc từ Bambu Studio -> giữ nguyên 100% đường dao Bambu
  useEffect(() => {
    const parentGroup = modelRootGroupRef.current;
    if (!parentGroup || !sceneRef.current) return;
    const pathStr = String((currentModel as any)?.path || '');
    const isExplicitBambuGcode =
      pathStr.startsWith('bambu-gcode-') || pathStr.startsWith('bambu-native-');
    if (!isExplicitBambuGcode) return;

    if (profile.supportMode !== 'none') {
      loadNativeBambuSupport(currentModel?.name || currentModel?.id, pathStr).then((nativeData) => {
        if (!modelRootGroupRef.current) return;
        const curSupportGroup = modelRootGroupRef.current.getObjectByName('support_structures_group');
        if (curSupportGroup && nativeData && nativeData.segments && nativeData.segments.length > 0) {
          while (curSupportGroup.children.length > 0) {
            const c = curSupportGroup.children[0];
            curSupportGroup.remove(c);
            if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments) {
              c.geometry?.dispose();
              if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
              else c.material?.dispose();
            }
          }
          const nativeMesh = buildNativeSupportMesh(nativeData);
          nativeMesh.name = 'native_bambu_toolpaths';
          if (clippingPlaneRef.current) {
            nativeMesh.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const mat = (child as THREE.Mesh).material;
                if (Array.isArray(mat)) mat.forEach((m) => (m.clippingPlanes = [clippingPlaneRef.current!]));
                else if (mat) mat.clippingPlanes = [clippingPlaneRef.current!];
              }
            });
          }
          curSupportGroup.add(nativeMesh);
        }
      });
    }

    loadFullBambuToolpaths(currentModel?.name || currentModel?.id, pathStr).then((toolpathsData) => {
      if (!modelRootGroupRef.current) return;
      if (toolpathsData && toolpathsData.outerWalls && toolpathsData.outerWalls.length > 0) {
        let old: THREE.Object3D | undefined;
        while ((old = modelRootGroupRef.current.getObjectByName('full_filament_preview_group')) !== undefined) {
          modelRootGroupRef.current.remove(old);
          if (old.userData?.dispose) {
            old.userData.dispose();
          } else {
            old.traverse((c) => {
              if (c instanceof THREE.LineSegments || c instanceof THREE.Points || c instanceof THREE.Mesh) {
                c.geometry.dispose();
                if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                else c.material.dispose();
              }
            });
          }
        }
        const filamentGroup = buildFullFilamentPreviewMesh(toolpathsData, profile);
        filamentGroup.visible = viewMode === 'filament_preview';
        modelRootGroupRef.current.add(filamentGroup);
        fullFilamentGroupRef.current = filamentGroup;
        filamentGroup.userData?.setColorScheme?.(filamentColorScheme);
        filamentGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);

        if (filamentGroup.userData?.updateLayer) {
          filamentGroup.userData.updateLayer(
            simulationState.currentLayer,
            simulationState.currentProgress,
            clippingPlaneRef.current || undefined
          );
        }
      }
    });
  }, [currentModel?.id, currentModel?.name, (currentModel as any)?.path, profile.supportMode]);

  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const showSupportRef = useRef(showSupport);
  showSupportRef.current = showSupport;

  // 2.5.6 Nhân C++ OrcaSlicer WASM (TreeSupport3D + WebGPU + Pthread) tự động giải nhánh Tree Support 3D & Sợi đùn GPU
  useEffect(() => {
    const pathStr = String((currentModel as any)?.path || '');
    const cachedNative = getCachedNativeSupport(currentModel?.name || currentModel?.id, pathStr);
    const isExplicitBambuGcode =
      (pathStr.startsWith('bambu-gcode-') || pathStr.startsWith('bambu-native-')) &&
      (profile.supportMode === 'none' || Boolean(cachedNative && cachedNative.segments.length > 0));
    if (isExplicitBambuGcode) {
      orcaSliceBundleRef.current = null;
      setOrcaSliceBundle(null);
      setSlicingProgressPct(null);
      setOrcaProgressLabel(null);
      onOrcaStatusChange?.({ active: false, ready: true, percent: null, label: 'Bambu G-Code' });
      return;
    }

    let cancelled = false;
    const token = ++orcaJobTokenRef.current;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const modelLabel = currentModel?.name || currentModel?.id || 'Model';
      setSlicingProgressPct(6);
      setOrcaProgressLabel('Khởi chạy nhân OrcaSlicer C++ WASM...');
      onOrcaStatusChange?.({
        active: true,
        ready: false,
        percent: 6,
        label: 'Đang cắt Orca C++...',
      });

      const { bakedGeom, minYOffset, pivotCenterX, pivotCenterY, pivotCenterZ } =
        bakeTransformForOrca(geometry, modelTransformRef.current);
      worldMinYOffsetRef.current = minYOffset;
      pivotCenterRef.current = { x: pivotCenterX, y: pivotCenterY, z: pivotCenterZ };

      sliceGeometryWithOrcaWasm(bakedGeom, modelLabel, profile, {
        onProgress: (pct, stageText) => {
          if (cancelled || orcaJobTokenRef.current !== token) return;
          setSlicingProgressPct(pct);
          setOrcaProgressLabel(stageText);
          onOrcaStatusChange?.({
            active: pct < 100,
            ready: pct >= 100,
            percent: pct,
            label: stageText,
          });
        },
      })
        .then((bundle) => {
          if (cancelled || orcaJobTokenRef.current !== token) return;
          setSlicingProgressPct(null);
          setOrcaProgressLabel(null);

          if (!bundle || (!worldSliceGroupRef.current && !modelRootGroupRef.current)) {
            onOrcaStatusChange?.({ active: false, ready: false, percent: null, label: null });
            return;
          }

          orcaSliceBundleRef.current = bundle;
          lastOrcaCacheKeyRef.current = bundle.cacheKey;
          setOrcaSliceBundle(bundle);
          onOrcaStatsReady?.(bundle.stats);
          const mtTag = bundle.stats.kernelMode === 'mt' ? 'MT ' : '';
          onOrcaStatusChange?.({
            active: false,
            ready: true,
            percent: 100,
            label:
              profile.supportMode === 'tree'
                ? `Orca C++ ${mtTag}Tree (${bundle.stats.totalLayers} lớp)`
                : `Orca C++ ${mtTag}(${bundle.stats.totalLayers} lớp)`,
          });

          const sliceHost = worldSliceGroupRef.current || modelRootGroupRef.current!;
          if (modelRootGroupRef.current && !isGizmoDraggingRef.current) {
            const p = modelTransformRef.current.position;
            modelRootGroupRef.current.position.set(
              pivotCenterX + p[0],
              pivotCenterY + p[1],
              pivotCenterZ + p[2]
            );
          }
          if (worldSliceGroupRef.current) {
            const p = modelTransformRef.current.position;
            worldSliceGroupRef.current.position.set(p[0], p[1], p[2]);
          }
          const curViewMode = viewModeRef.current;
          const curShowSupport = showSupportRef.current;

          // Clear stale support in modelRootGroup if transitioning into worldSliceGroup
          if (modelRootGroupRef.current && sliceHost !== modelRootGroupRef.current) {
            const legacy = modelRootGroupRef.current.getObjectByName('support_structures_group');
            if (legacy) modelRootGroupRef.current.remove(legacy);
          }

          // 1. Dựng lưới 3D Organic Tree Support chuẩn xác 100% từ OrcaSlicer C++ trên World Space
          let curSupportGroup = sliceHost.getObjectByName(
            'support_structures_group'
          ) as THREE.Group | undefined;
          if (profile.supportMode !== 'none') {
            if (!curSupportGroup) {
              curSupportGroup = new THREE.Group();
              curSupportGroup.name = 'support_structures_group';
              sliceHost.add(curSupportGroup);
              supportGroupRef.current = curSupportGroup;
            }
            while (curSupportGroup.children.length > 0) {
              const c = curSupportGroup.children[0];
              curSupportGroup.remove(c);
              if (c instanceof THREE.Mesh || c instanceof THREE.LineSegments) {
                c.geometry?.dispose();
                if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                else c.material?.dispose();
              }
            }
            if (bundle.supportData.segments.length > 0) {
              const orcaTreeMesh = buildNativeSupportMesh(bundle.supportData);
              orcaTreeMesh.name = 'orca_cpp_tree_support';
              if (clippingPlaneRef.current) {
                orcaTreeMesh.traverse((child) => {
                  if ((child as THREE.Mesh).isMesh) {
                    const mat = (child as THREE.Mesh).material;
                    if (Array.isArray(mat))
                      mat.forEach((m) => (m.clippingPlanes = [clippingPlaneRef.current!]));
                    else if (mat) mat.clippingPlanes = [clippingPlaneRef.current!];
                  }
                });
              }
              curSupportGroup.add(orcaTreeMesh);
            }
            curSupportGroup.visible = curViewMode !== 'filament_preview' && curShowSupport;
          } else if (curSupportGroup) {
            curSupportGroup.visible = false;
          }

          // 2. Dựng ngay hệ thống Sợi In 3D GPU-Instanced (three-slicer-viewer/toolpath) để chuyển tab 0ms!
          for (const host of [sliceHost, modelRootGroupRef.current]) {
            if (!host) continue;
            let oldFg: THREE.Object3D | undefined;
            while (
              (oldFg = host.getObjectByName('full_filament_preview_group')) !== undefined
            ) {
              host.remove(oldFg);
              if (oldFg.userData?.dispose) {
                oldFg.userData.dispose();
              } else {
                oldFg.traverse((c) => {
                  if (
                    c instanceof THREE.LineSegments ||
                    c instanceof THREE.Points ||
                    c instanceof THREE.Mesh
                  ) {
                    c.geometry.dispose();
                    if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                    else c.material.dispose();
                  }
                });
              }
            }
          }

          const gpuGroup = buildOrcaGpuToolpathGroup(bundle.segData, profile);
          const isFilamentActive = curViewMode === 'filament_preview';
          gpuGroup.visible = isFilamentActive;
          sliceHost.add(gpuGroup);
          fullFilamentGroupRef.current = gpuGroup;

          gpuGroup.userData?.setColorScheme?.(filamentColorScheme);
          gpuGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);
          gpuGroup.userData?.setTravelVisible?.(showTravelMoves);
          gpuGroup.userData?.updateLayer?.(
            bundle.stats.totalLayers,
            simulationState.currentProgress
          );

          if (isFilamentActive) {
            if (modelMeshRef.current) modelMeshRef.current.visible = false;
            if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
            if (supportGroupRef.current) supportGroupRef.current.visible = false;
            if (activeSliceGroupRef.current) activeSliceGroupRef.current.visible = false;
          }
        })
        .catch(() => {
          if (!cancelled && orcaJobTokenRef.current === token) {
            setSlicingProgressPct(null);
            setOrcaProgressLabel(null);
            onOrcaStatusChange?.({ active: false, ready: false, percent: null, label: null });
          }
        })
        .finally(() => {
          bakedGeom.dispose();
        });
    }, 110);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    geometry,
    modelTransform.scale,
    modelTransform.rotation[0],
    modelTransform.rotation[1],
    modelTransform.rotation[2],
    currentModel?.id,
    currentModel?.name,
    (currentModel as any)?.path,
    profile.nozzleDiameter,
    profile.layerHeight,
    profile.firstLayerHeight,
    profile.lineWidth,
    profile.outerWallLineWidth,
    profile.wallLoops,
    profile.topShellLayers,
    profile.bottomShellLayers,
    profile.infillDensity,
    profile.infillType,
    profile.seamPosition,
    profile.ironingEnabled,
    profile.supportMode,
    profile.treeStyle,
    profile.supportAngleThreshold,
    profile.supportTopZDistance,
    profile.supportBottomZDistance,
    profile.supportBranchDiameter,
    profile.supportBranchAngle,
    profile.supportInterfaceLayers,
    profile.supportOnBuildPlateOnly,
    profile.supportOverhangMinArea,
    profile.supportExpansionMm,
    profile.supportXyDistanceMm,
    profile.supportInterfaceSpacingMm,
    profile.treeTopRatePercent,
    profile.treeBranchDiameterAngleDeg,
    profile.supportPaintMode,
    profile.fastPreviewMode,
    profile.brimEnabled,
    profile.brimWidthMm,
    profile.raftLayers,
    profile.printSpeed,
    profile.nozzleTemp,
    profile.bedTemp,
    treeResliceNonce,
    paintSliceTrigger,
  ]);

  // 2.6 Đồng bộ Transform khi người dùng tương tác với Bảng Điều Khiển Bàn In hoặc Kéo chuột
  useEffect(() => {
    if (isGizmoDraggingRef.current) {
      if (worldSliceGroupRef.current) {
        worldSliceGroupRef.current.position.set(
          modelTransform.position[0],
          modelTransform.position[1],
          modelTransform.position[2]
        );
      }
      return;
    }

    const { bakedGeom, minYOffset, pivotCenterX, pivotCenterY, pivotCenterZ } =
      bakeTransformForOrca(geometry, modelTransform);
    bakedGeom.dispose();
    worldMinYOffsetRef.current = minYOffset;
    pivotCenterRef.current = { x: pivotCenterX, y: pivotCenterY, z: pivotCenterZ };

    if (modelRootGroupRef.current) {
      modelRootGroupRef.current.position.set(
        pivotCenterX + modelTransform.position[0],
        pivotCenterY + modelTransform.position[1],
        pivotCenterZ + modelTransform.position[2]
      );
      modelRootGroupRef.current.rotation.set(
        modelTransform.rotation[0],
        modelTransform.rotation[1],
        modelTransform.rotation[2]
      );
      modelRootGroupRef.current.scale.set(
        modelTransform.scale,
        modelTransform.scale,
        modelTransform.scale
      );
    }
    if (worldSliceGroupRef.current) {
      worldSliceGroupRef.current.position.set(
        modelTransform.position[0],
        modelTransform.position[1],
        modelTransform.position[2]
      );
    }
    if (footprintMeshRef.current) {
      footprintMeshRef.current.position.set(
        pivotCenterX + modelTransform.position[0],
        0.08,
        pivotCenterZ + modelTransform.position[2]
      );
    }
  }, [geometry, modelTransform]);

  // 2.7 Đồng bộ Khóa An Toàn 360° + OrbitControls + TransformControls Gizmo (Di chuyển 3 trục tự do & Xoay đồng tâm 3D)
  useEffect(() => {
    const controls = controlsRef.current;
    const tc = transformControlsRef.current;
    const modelGroup = modelRootGroupRef.current;

    if (!is360ControlActive || isPaintModeOpen) {
      if (controls) {
        controls.enabled = false;
        controls.enableRotate = false;
        controls.enablePan = false;
        controls.enableZoom = false;
      }
      if (tc) tc.detach();
      return;
    }

    if (active360Tool === 'orbit') {
      if (controls) {
        controls.enabled = true;
        controls.enableRotate = true;
        controls.enablePan = true;
        controls.enableZoom = true;
      }
      if (tc) tc.detach();
    } else if (active360Tool === 'move') {
      if (controls) {
        controls.enabled = false;
        controls.enableRotate = false;
        controls.enablePan = false;
        controls.enableZoom = false;
      }
      if (tc && modelGroup) {
        tc.setMode('translate');
        tc.setSpace('world');
        tc.showX = true;
        tc.showY = true;
        tc.showZ = true;
        tc.attach(modelGroup);
      }
    } else if (active360Tool === 'rotate') {
      if (controls) {
        controls.enabled = false;
        controls.enableRotate = false;
        controls.enablePan = false;
        controls.enableZoom = false;
      }
      if (tc && modelGroup) {
        tc.setMode('rotate');
        tc.setSpace('local');
        tc.showX = true;
        tc.showY = true;
        tc.showZ = true;
        tc.attach(modelGroup);
      }
    } else if (active360Tool === 'scale') {
      if (controls) {
        controls.enabled = false;
        controls.enableRotate = false;
        controls.enablePan = false;
        controls.enableZoom = false;
      }
      if (tc && modelGroup) {
        tc.setMode('scale');
        tc.setSpace('local');
        tc.showX = true;
        tc.showY = true;
        tc.showZ = true;
        tc.attach(modelGroup);
      }
    }
  }, [is360ControlActive, active360Tool, isPaintModeOpen]);

  useEffect(() => {
    if (!is360ControlActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIs360ControlActive(false);
        setActiveGizmoMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [is360ControlActive]);

  // 3. Cập nhật vị trí Cắt lớp, Đầu in, Gantry, và Toolpath theo Tiến trình
  useEffect(() => {
    if (!clippingPlaneRef.current || !modelMeshRef.current) return;

    const [dimX, dimY, dimZ] = slicingMetrics.boundingBox.dimensions;
    const progress = Math.min(1.0, Math.max(0.001, simulationState.currentProgress));
    const currentHeightY = progress * dimY;
    const isPrepareMode = viewMode === 'prepare';
    // Chỉ xem là Finished khi ở chế độ Chuẩn Bị (Prepare) hoặc khi simulation hoàn thành và KHÔNG còn phát loop
    const isFinished = isPrepareMode || (simulationState.isCompleted && !simulationState.isPlaying);
    const worldCurrentY = modelTransform.position[1] + (currentHeightY * modelTransform.scale);

    // 3.1 Cắt lớp mô hình tại độ cao hiện tại
    if (isFinished) {
      clippingPlaneRef.current.constant = 1000; // Hiển thị đầy đủ 100% mô hình hoàn thiện
      if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
    } else {
      clippingPlaneRef.current.constant = worldCurrentY;
      if (ghostMeshRef.current) {
        ghostMeshRef.current.visible = viewMode !== 'filament_preview';
        // Nếu ở 0% và chưa bấm in, hiển thị mờ nhẹ nhưng rõ nét để người dùng ngắm mô hình
        if (ghostMeshRef.current.material instanceof THREE.MeshStandardMaterial) {
          ghostMeshRef.current.material.opacity = progress <= 0.005 ? 0.75 : 0.28;
        }
      }
    }

    // 3.2 Vị trí Đầu phun ảo (Virtual Toolhead) & Thanh Gantry
    const [posX, , posZ] = simulationState.toolheadPosition;
    const localVec = new THREE.Vector3(posX, 0, posZ);
    if (modelTransform.rotation[0] !== 0 || modelTransform.rotation[1] !== 0 || modelTransform.rotation[2] !== 0) {
      localVec.applyEuler(new THREE.Euler(
        modelTransform.rotation[0],
        modelTransform.rotation[1],
        modelTransform.rotation[2]
      ));
    }
    const worldTHX = (localVec.x * modelTransform.scale) + modelTransform.position[0];
    const worldTHY = worldCurrentY;
    const worldTHZ = (localVec.z * modelTransform.scale) + modelTransform.position[2];

    if (toolheadGroupRef.current) {
      toolheadGroupRef.current.visible = showToolhead && !isFinished;
      if (toolheadGroupRef.current.visible) {
        // Nếu đang ở chế độ Smooth Timelapse: Đỗ đầu in tại trạm xả Bambu Purge Chute [-110, Y, 105]
        // để camera chụp khung hình không bị vướng đầu in rung giật
        if (isSmoothTimelapseActive) {
          toolheadGroupRef.current.position.set(-110, worldCurrentY + 5, 105);
        } else if (progress <= 0.005 && !simulationState.isPlaying) {
          toolheadGroupRef.current.position.set(-110, 25, -110);
        } else {
          toolheadGroupRef.current.position.set(worldTHX, worldTHY, worldTHZ);
        }

        // Đổi màu vòng LED, thanh trạng thái và giọt nhựa theo profile hoặc render mode
        const ledRing = toolheadGroupRef.current.getObjectByName('led_ring') as THREE.Mesh;
        if (ledRing && ledRing.material instanceof THREE.MeshStandardMaterial) {
          const color = renderMode === 'defects' && activeDefect ? 0xef4444 : profile.materialColor;
          ledRing.material.emissive.set(color);
        }

        const statusLed = toolheadGroupRef.current.getObjectByName('status_led_bar') as THREE.Mesh;
        if (statusLed && statusLed.material instanceof THREE.MeshStandardMaterial) {
          const statusColor = renderMode === 'defects' && activeDefect ? 0xef4444 : 0x00e5ff;
          statusLed.material.emissive.set(statusColor);
        }

        const moltenDot = toolheadGroupRef.current.getObjectByName('molten_dot') as THREE.Mesh;
        if (moltenDot && moltenDot.material instanceof THREE.MeshBasicMaterial) {
          moltenDot.material.color.set(profile.materialColor);
        }
      }
    }

    // Thanh gantry X di chuyển theo cao độ Z
    if (gantryBarRef.current) {
      gantryBarRef.current.visible = showToolhead && !isFinished;
      if (gantryBarRef.current.visible) {
        if (isSmoothTimelapseActive) {
          gantryBarRef.current.position.set(0, worldCurrentY + 25, 105);
        } else if (progress <= 0.005 && !simulationState.isPlaying) {
          gantryBarRef.current.position.set(0, 43, -110);
        } else {
          gantryBarRef.current.position.set(0, worldTHY + 20, worldTHZ - 7);
        }
      }
    }

    // 3.3 Tạo đường Toolpath sinh động trên mặt cắt lớp hiện tại bám chuẩn 100% hình học thực tế
    // Tối ưu hóa: Chỉ tái tạo mesh khi chuyển sang Layer mới hoặc đổi chế độ hiển thị
    if (activeSliceGroupRef.current) {
      if (isFinished) {
        if (lastRenderedLayerRef.current !== -1) {
          while (activeSliceGroupRef.current.children.length > 0) {
            const obj = activeSliceGroupRef.current.children[0];
            activeSliceGroupRef.current.remove(obj);
            if (obj instanceof THREE.Line || obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
              else obj.material.dispose();
            }
          }
          lastRenderedLayerRef.current = -1;
        }
      } else if (simulationState.currentLayer !== lastRenderedLayerRef.current) {
        while (activeSliceGroupRef.current.children.length > 0) {
          const obj = activeSliceGroupRef.current.children[0];
          activeSliceGroupRef.current.remove(obj);
          if (obj instanceof THREE.Line || obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        }

        const geomVertCount = geometry.getAttribute('position')?.count || 0;
        if (viewMode !== 'filament_preview' && geomVertCount <= 180000) {
          const layerHeightY =
            ((simulationState.currentLayer - 0.5) / Math.max(1, slicingMetrics.totalLayers)) * dimY;
          const slice = layerSliceCache.getSlice(
            geometry,
            simulationState.currentLayer,
            layerHeightY,
            profile
          );
          const toolpathMeshes = createSliceToolpathMeshes(slice, profile, renderMode);
          toolpathMeshes.forEach((m) => activeSliceGroupRef.current?.add(m));
        }
        lastRenderedLayerRef.current = simulationState.currentLayer;
      }
    }

    // 3.3.5 Đồng bộ hóa drawRange cho Filament Preview Group theo Layer hiện tại
    if (fullFilamentGroupRef.current?.userData?.updateLayer) {
      fullFilamentGroupRef.current.userData.updateLayer(
        simulationState.currentLayer,
        simulationState.currentProgress,
        clippingPlaneRef.current || undefined
      );
    }

    // 3.4 Đồng bộ Clipping Plane cho Support structures (Tree Support & Native Lines)
    if (supportGroupRef.current) {
      supportGroupRef.current.traverse((child) => {
        if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
          const obj = child as THREE.Mesh | THREE.LineSegments;
          if (Array.isArray(obj.material)) {
            obj.material.forEach((mat) => {
              mat.clippingPlanes = clippingPlaneRef.current ? [clippingPlaneRef.current] : [];
            });
          } else if (obj.material) {
            obj.material.clippingPlanes = clippingPlaneRef.current ? [clippingPlaneRef.current] : [];
          }
        }
      });
    }
  }, [
    simulationState.currentProgress,
    simulationState.currentLayer,
    simulationState.toolheadPosition,
    simulationState.isPlaying,
    modelTransform,
    slicingMetrics,
    showToolhead,
    profile.materialColor,
    profile.infillType,
    renderMode,
    viewMode,
    activeDefect,
  ]);

  // 3.5 Đồng bộ hóa chế độ hiển thị View Mode (Prepare <-> Phôi CAD mượt <-> Sợi In 3D GPU OrcaSlicer)
  useEffect(() => {
    const isFilament = viewMode === 'filament_preview';
    const isPrepare = viewMode === 'prepare';
    const pathStr = String((currentModel as any)?.path || '');
    const isExplicitBambuGcode =
      pathStr.startsWith('bambu-gcode-') || pathStr.startsWith('bambu-native-');

    if (footprintMeshRef.current) {
      footprintMeshRef.current.visible = isPrepare;
    }

    if (
      isFilament &&
      (!fullFilamentGroupRef.current || fullFilamentGroupRef.current.children.length === 0)
    ) {
      if (!isExplicitBambuGcode) {
        // Với phôi 3MF / STL / Mẫu có sẵn: Dùng trực tiếp kết quả GPU Toolpath từ nhân OrcaSlicer C++ WASM
        const sliceHost = worldSliceGroupRef.current || modelRootGroupRef.current;
        if (orcaSliceBundleRef.current && sliceHost) {
          const gpuGroup = buildOrcaGpuToolpathGroup(orcaSliceBundleRef.current.segData, profile);
          gpuGroup.visible = true;
          sliceHost.add(gpuGroup);
          fullFilamentGroupRef.current = gpuGroup;
          gpuGroup.userData?.setColorScheme?.(filamentColorScheme);
          gpuGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);
          gpuGroup.userData?.setTravelVisible?.(showTravelMoves);
          gpuGroup.userData?.updateLayer?.(
            simulationState.currentLayer,
            simulationState.currentProgress
          );
        }
      } else {
        const token = ++sliceJobTokenRef.current;
        const modelKey = currentModel?.name || currentModel?.id || 'custom_model';
        const sliceKey = `${modelKey}_${profile.layerHeight}_${profile.infillType}_${profile.infillDensity}_${profile.wallLoops}_${profile.supportMode}_${profile.treeStyle}_${profile.seamPosition}_${profile.brimEnabled}`;
        setSlicingProgressPct(10);

        loadFullBambuToolpaths(modelKey, pathStr)
          .then(async (loadedToolpaths) => {
            if (
              loadedToolpaths &&
              loadedToolpaths.outerWalls &&
              loadedToolpaths.outerWalls.length > 0
            ) {
              return loadedToolpaths;
            }
            const clonedGeom = geometry.clone();
            clonedGeom.computeBoundingBox();
            const minY = clonedGeom.boundingBox?.min.y || 0;
            clonedGeom.translate(0, -minY, 0);

            const asyncRes = await sliceUniversalGeometryAsync(
              clonedGeom,
              sliceKey,
              profile,
              supportGroupRef.current,
              (pct) => {
                if (sliceJobTokenRef.current === token) setSlicingProgressPct(pct);
              }
            );
            clonedGeom.dispose();
            return asyncRes.toolpathsData;
          })
          .then((toolpathsData) => {
            if (sliceJobTokenRef.current === token) setSlicingProgressPct(null);
            if (!modelRootGroupRef.current || sliceJobTokenRef.current !== token) return;

            if (toolpathsData && toolpathsData.outerWalls && toolpathsData.outerWalls.length > 0) {
              let old: THREE.Object3D | undefined;
              while (
                (old = modelRootGroupRef.current.getObjectByName('full_filament_preview_group')) !==
                undefined
              ) {
                modelRootGroupRef.current.remove(old);
                old.traverse((c) => {
                  if (
                    c instanceof THREE.LineSegments ||
                    c instanceof THREE.Points ||
                    c instanceof THREE.Mesh
                  ) {
                    c.geometry.dispose();
                    if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                    else c.material.dispose();
                  }
                });
              }

              const filamentGroup = buildFullFilamentPreviewMesh(toolpathsData, profile);
              filamentGroup.visible = true;
              modelRootGroupRef.current.add(filamentGroup);
              fullFilamentGroupRef.current = filamentGroup;
              filamentGroup.userData?.setColorScheme?.(filamentColorScheme);
              filamentGroup.userData?.setIntraLayerProgress?.(intraLayerProgress);

              if (filamentGroup.userData?.updateVisibility) {
                filamentGroup.userData.updateVisibility({
                  showSupport: showSupport && profile.supportMode !== 'none',
                  brimEnabled: profile.brimEnabled,
                  infillDensity: profile.infillDensity,
                });
              }
              if (filamentGroup.userData?.updateLayer) {
                filamentGroup.userData.updateLayer(
                  simulationState.currentLayer,
                  simulationState.currentProgress,
                  clippingPlaneRef.current || undefined
                );
              }
              if (modelMeshRef.current) modelMeshRef.current.visible = false;
              if (ghostMeshRef.current) ghostMeshRef.current.visible = false;
              if (supportGroupRef.current) supportGroupRef.current.visible = false;
              if (activeSliceGroupRef.current) activeSliceGroupRef.current.visible = false;
            }
          })
          .catch(() => {
            if (sliceJobTokenRef.current === token) setSlicingProgressPct(null);
          });
      }
    }

    const hasFilamentData = !!(fullFilamentGroupRef.current && fullFilamentGroupRef.current.children.length > 0);
    const showFilament = isFilament && hasFilamentData;

    if (fullFilamentGroupRef.current) {
      fullFilamentGroupRef.current.visible = showFilament;
      if (fullFilamentGroupRef.current.userData?.updateVisibility) {
        fullFilamentGroupRef.current.userData.updateVisibility({
          showSupport: showSupport && profile.supportMode !== 'none',
          brimEnabled: profile.brimEnabled,
          infillDensity: profile.infillDensity,
        });
      }
      if (showFilament && fullFilamentGroupRef.current.userData?.updateLayer) {
        fullFilamentGroupRef.current.userData.updateLayer(
          simulationState.currentLayer,
          simulationState.currentProgress,
          clippingPlaneRef.current || undefined
        );
      }
    }
    if (modelMeshRef.current) {
      modelMeshRef.current.visible = !showFilament;
    }
    if (ghostMeshRef.current) {
      ghostMeshRef.current.visible = !showFilament && !isPrepare && simulationState.currentProgress < 0.999;
    }
    if (supportGroupRef.current) {
      supportGroupRef.current.visible = !showFilament && showSupport && profile.supportMode !== 'none';
    }
    if (activeSliceGroupRef.current) {
      activeSliceGroupRef.current.visible = !showFilament && !isPrepare;
    }
  }, [
    viewMode,
    showSupport,
    profile.supportMode,
    simulationState.currentLayer,
    simulationState.currentProgress,
    currentModel?.id,
    currentModel?.name,
    (currentModel as any)?.path,
  ]);

  // 4. Đồng bộ Góc nhìn Camera từ Header (Preset Camera Angles)
  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current) return;

    const [dimX, dimY, dimZ] = slicingMetrics.boundingBox.dimensions;
    const target = new THREE.Vector3(0, dimY / 2, 0);

    switch (cameraView) {
      case 'top':
        cameraRef.current.position.set(0, Math.max(160, Math.max(dimX, dimZ) * 2.2), 0.001);
        controlsRef.current.target.set(0, 0, 0);
        break;
      case 'front':
        cameraRef.current.position.set(0, target.y, Math.max(150, Math.max(dimX, dimY) * 2.2));
        controlsRef.current.target.copy(target);
        break;
      case 'nozzle':
        if (toolheadGroupRef.current) {
          const thPos = toolheadGroupRef.current.position;
          cameraRef.current.position.set(thPos.x + 30, thPos.y + 25, thPos.z + 35);
          controlsRef.current.target.set(thPos.x, thPos.y, thPos.z);
        }
        break;
      case 'iso':
      default: {
        const maxD = Math.max(dimX, dimY, dimZ);
        const distScale = Math.max(1.0, maxD / 65);
        cameraRef.current.position.set(115 * distScale, Math.max(80, 100 * distScale), 140 * distScale);
        controlsRef.current.target.copy(target);
        break;
      }
    }
    controlsRef.current.update();
  }, [cameraView, slicingMetrics]);

  // Kéo thả file STL / OBJ
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = () => {
    setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  const runPaintSampleAtPointer = (isStrokeStart: boolean, isHoverOnly: boolean) => {
    if (!paintRaycastMeshRef.current || !cameraRef.current || !worldSliceGroupRef.current) return false;
    raycasterRef.current.setFromCamera(mousePosRef.current, cameraRef.current);
    // Temporarily enable raycasting even though mesh material is invisible by intersecting directly with geometry
    const origVis = paintRaycastMeshRef.current.material;
    const tmpPrev = Array.isArray(origVis) ? origVis[0].visible : origVis.visible;
    if (Array.isArray(origVis)) origVis.forEach((m) => (m.visible = true));
    else origVis.visible = true;
    const hits = raycasterRef.current.intersectObject(paintRaycastMeshRef.current, false);
    if (Array.isArray(origVis)) origVis.forEach((m) => (m.visible = tmpPrev));
    else origVis.visible = tmpPrev;

    if (hits.length === 0 || hits[0].faceIndex == null) {
      if (isHoverOnly && (paintTool === 'smart' || paintTool === 'bucket')) {
        applyFlatTrisToMesh(paintFillPreviewMeshRef.current, new Float32Array(0));
      }
      return false;
    }

    const hit = hits[0];
    const hitFacet = Number(hit.faceIndex);
    const origin = worldSliceGroupRef.current.position;
    const hx = hit.point.x - origin.x;
    const hy = hit.point.y - origin.y;
    const hz = hit.point.z - origin.z;
    const camPos = cameraRef.current.position;
    const cx = camPos.x - origin.x;
    const cy = camPos.y - origin.y;
    const cz = camPos.z - origin.z;

    if (isHoverOnly) {
      if (paintTool === 'smart' || paintTool === 'bucket') {
        previewSupportFillUnderCursor({
          tool: paintTool,
          facet: hitFacet,
          hitPointThree: [hx, hy, hz],
          smartAngleDeg: paintSmartAngle,
        })
          .then((tris) => applyFlatTrisToMesh(paintFillPreviewMeshRef.current, tris))
          .catch(() => {});
      }
      return true;
    }

    const prevPt = !isStrokeStart && prevPaintPointRef.current ? prevPaintPointRef.current : undefined;
    prevPaintPointRef.current = [hx, hy, hz];

    applySupportPaintStroke({
      role: paintRole,
      tool: paintTool,
      facet: hitFacet,
      hitPointThree: [hx, hy, hz],
      prevPointThree: prevPt,
      cameraPosThree: [cx, cy, cz],
      radiusMm: paintBrushRadius,
      smartAngleDeg: paintSmartAngle,
    })
      .then((res) => {
        setPaintCounts({ enf: res.enf, blk: res.blk });
        applyFlatTrisToMesh(paintEnfMeshRef.current, res.overlayEnf);
        applyFlatTrisToMesh(paintBlkMeshRef.current, res.overlayBlk);
      })
      .catch(() => {});

    return true;
  };

  // Tương tác chuột: Support Painting (khi mở Paint Mode) hoặc Di Chuyển Model (chỉ khi bật nút 360° -> Di Chuyển)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !containerRef.current || !cameraRef.current || !modelRootGroupRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    mousePosRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mousePosRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (isPaintModeOpen) {
      prevPaintPointRef.current = null;
      const hitModel = runPaintSampleAtPointer(true, false);
      if (hitModel) {
        isPaintingStrokeRef.current = true;
        if (controlsRef.current) controlsRef.current.enabled = false;
      }
      return;
    }

    // Khóa hoàn toàn khi nút 360° đang TẮT hoặc không ở chế độ Di Chuyển
    if (!is360ControlActive || active360Tool !== 'move') {
      return;
    }
    if ((transformControlsRef.current as any)?.dragging) {
      return;
    }

    raycasterRef.current.setFromCamera(mousePosRef.current, cameraRef.current);
    const intersects = raycasterRef.current.intersectObjects(modelRootGroupRef.current.children, true);

    if (intersects.length > 0) {
      isDraggingModelRef.current = true;
      if (controlsRef.current) controlsRef.current.enabled = false;

      if (e.shiftKey) {
        dragVerticalStartRef.current = {
          clientY: e.clientY,
          startPosY: modelTransform.position[1] || 0,
        };
      } else {
        dragVerticalStartRef.current = null;
        // Dựng mặt phẳng kéo ngang ngay tại độ cao điểm chạm để kéo tự nhiên không giật
        const hitY = intersects[0].point.y;
        dragPlaneRef.current.set(new THREE.Vector3(0, 1, 0), -hitY);
        const intersectPoint = new THREE.Vector3();
        raycasterRef.current.ray.intersectPlane(dragPlaneRef.current, intersectPoint);
        if (intersectPoint) {
          dragOffsetRef.current.set(
            modelTransform.position[0] - intersectPoint.x,
            modelTransform.position[1] || 0,
            modelTransform.position[2] - intersectPoint.z
          );
        }
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current || !cameraRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    mousePosRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mousePosRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (isPaintModeOpen) {
      const now = performance.now();
      if (isPaintingStrokeRef.current && paintTool === 'sphere') {
        if (now - lastPaintMoveAtRef.current >= 28) {
          lastPaintMoveAtRef.current = now;
          runPaintSampleAtPointer(false, false);
        }
      } else if (!isPaintingStrokeRef.current && now - lastPaintMoveAtRef.current >= 55) {
        lastPaintMoveAtRef.current = now;
        runPaintSampleAtPointer(false, true);
      }
      containerRef.current.style.cursor = 'crosshair';
      return;
    }

    if (isDraggingModelRef.current && is360ControlActive && active360Tool === 'move') {
      if (dragVerticalStartRef.current) {
        const deltaPxY = dragVerticalStartRef.current.clientY - e.clientY;
        const targetY = dragVerticalStartRef.current.startPosY + deltaPxY * 0.45;
        const clampedY = Number(Math.max(-60, Math.min(220, targetY)).toFixed(1));
        onChangeTransform({
          ...modelTransform,
          position: [modelTransform.position[0], clampedY, modelTransform.position[2]],
        });
      } else {
        raycasterRef.current.setFromCamera(mousePosRef.current, cameraRef.current);
        const intersectPoint = new THREE.Vector3();
        raycasterRef.current.ray.intersectPlane(dragPlaneRef.current, intersectPoint);

        if (intersectPoint) {
          const targetX = intersectPoint.x + dragOffsetRef.current.x;
          const targetZ = intersectPoint.z + dragOffsetRef.current.z;

          const clampedX = Number(Math.max(-120, Math.min(120, targetX)).toFixed(1));
          const clampedZ = Number(Math.max(-120, Math.min(120, targetZ)).toFixed(1));

          onChangeTransform({
            ...modelTransform,
            position: [clampedX, modelTransform.position[1] || 0, clampedZ],
          });
        }
      }
    } else if (containerRef.current) {
      if (!is360ControlActive) {
        containerRef.current.style.cursor = 'default';
      } else if (active360Tool === 'orbit') {
        containerRef.current.style.cursor = 'grab';
      } else if (active360Tool === 'move' && modelRootGroupRef.current) {
        raycasterRef.current.setFromCamera(mousePosRef.current, cameraRef.current);
        const hits = raycasterRef.current.intersectObjects(modelRootGroupRef.current.children, true);
        containerRef.current.style.cursor = hits.length > 0 ? 'move' : 'default';
      } else {
        containerRef.current.style.cursor = 'default';
      }
    }
  };

  const handlePointerUp = () => {
    const canOrbit = is360ControlActive && !isPaintModeOpen && active360Tool === 'orbit';
    if (isPaintingStrokeRef.current) {
      isPaintingStrokeRef.current = false;
      prevPaintPointRef.current = null;
      if (controlsRef.current) controlsRef.current.enabled = canOrbit;
    }
    if (isDraggingModelRef.current) {
      isDraggingModelRef.current = false;
      dragVerticalStartRef.current = null;
      if (controlsRef.current) controlsRef.current.enabled = canOrbit;
      if (containerRef.current) containerRef.current.style.cursor = is360ControlActive ? 'grab' : 'default';
    }
  };

  const handleExecuteAutoFix = (action: Partial<ISimulationProfile>) => {
    onApplyFix(action);
    setFixedNotice('✓ Đã áp dụng bản vá AI: Bật Tree Support & tối ưu nhiệt độ!');
    setTimeout(() => setFixedNotice(null), 3500);
  };

  // Tính toán khối lượng nhựa thực tế (ưu tiên số liệu vật lý chính xác từ nhân C++ OrcaSlicer WASM)
  const totalGrams = orcaSliceBundle
    ? Math.max(0.2, orcaSliceBundle.stats.totalFilamentGrams)
    : Math.max(1.2, slicingMetrics.estimatedFilamentGrams);
  const supportRatio =
    profile.supportMode === 'none'
      ? 0
      : Math.min(0.28, Math.max(0.08, (preflightReport.overhangRiskAreaPercent || 12) * 0.008));
  const supportGrams = orcaSliceBundle
    ? orcaSliceBundle.stats.supportGrams
    : Number((totalGrams * supportRatio).toFixed(1));
  const modelGrams = orcaSliceBundle
    ? orcaSliceBundle.stats.modelGrams
    : Number(Math.max(0.8, totalGrams - supportGrams).toFixed(1));
  const gramsPerMeter = Math.PI * 0.875 * 0.875 * getBambuMaterialDensityGcm3(profile.material);
  const totalMeters =
    orcaSliceBundle && orcaSliceBundle.stats.filamentMm > 0
      ? Number((orcaSliceBundle.stats.filamentMm / 1000).toFixed(2))
      : Number((totalGrams / gramsPerMeter).toFixed(1));
  const currentZMm = (simulationState.currentProgress * slicingMetrics.boundingBox.dimensions[1]).toFixed(2);
  const layerPercent =
    simulationState.totalLayers > 1
      ? Math.max(0, Math.min(100, (simulationState.currentLayer / simulationState.totalLayers) * 100))
      : 100;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none bg-[var(--bg-canvas)] transition-colors duration-300"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Three.js Canvas Container */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`w-full h-full ${
          isPaintModeOpen
            ? 'cursor-crosshair'
            : is360ControlActive
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-default'
        }`}
      />

      {/* 1. Bảng Điều Khiển Đặt Bàn In (Chế độ Chuyên Gia khi chuẩn bị) */}
      {viewMode === 'prepare' && uiMode === 'pro' && (
        <BuildPlateToolbar
          transform={modelTransform}
          dimensions={slicingMetrics.boundingBox.dimensions}
          onChangeTransform={onChangeTransform}
          onResetTransform={onResetTransform}
          onAutoLayFlat={onAutoLayFlat}
          activeGizmoMode={activeGizmoMode}
          onToggleGizmoMode={(mode) => {
            setActiveGizmoMode(mode);
            if (mode === 'move' || mode === 'rotate' || mode === 'scale') {
              setIsPaintModeOpen(false);
              setIs360ControlActive(true);
              setActive360Tool(mode);
            } else {
              setActive360Tool('orbit');
            }
          }}
        />
      )}

      {/* 1.5. Floating Bambu-Style Viewport Studio Bar (Printability + Orca C++ + Display Toggles) */}
      <div
        data-testid="center-printability-score-hud"
        className={`absolute ${
          viewMode === 'prepare' ? 'top-24 sm:top-14' : 'top-12 xl:top-2.5'
        } left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] z-20 pointer-events-auto transition-all duration-300 flex flex-col items-center gap-1`}
      >
        {(plates.length > 1 ||
          (plates.length === 1 && (plates[0].partCount > 1 || plates[0].hasNativeSupport))) && (
          <div className="px-2.5 py-0.5 rounded-full glass-panel border border-emerald-500/30 flex flex-wrap items-center justify-center gap-1 shadow-lg max-w-full">
            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 px-1">
              Bàn ({plates.length}):
            </span>
            {plates.map((plate) => {
              const isActive = plate.plateId === activePlateId;
              return (
                <button
                  key={plate.plateId}
                  onClick={() => onSelectPlate?.(plate.plateId)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    isActive
                      ? 'bg-emerald-500 text-slate-950 shadow-xs'
                      : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] studio-text-secondary hover:text-[var(--text-primary)]'
                  }`}
                  title={`${plate.plateName} — ${plate.partCount} chi tiết`}
                >
                  <span>{plate.plateName}</span>
                  <span
                    className={`text-[9px] font-mono px-1 rounded-full ${
                      isActive ? 'bg-slate-950/20 text-slate-950' : 'opacity-75'
                    }`}
                  >
                    {plate.partCount}ct
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-full">
          {/* Printability & OrcaSlicer C++ Status Pill */}
          <button
            type="button"
            onClick={onOpenReportModal}
            className="px-2.5 py-1 rounded-full glass-panel hover:border-[var(--accent-gold)] flex items-center gap-2 cursor-pointer group transition-all shadow-lg max-w-full"
            title="Nhấn để xem Báo Cáo Kiểm Định Khả Năng In 3D & Chẩn Đoán Chi Tiết"
          >
            <span
              className={`px-1.5 py-0.5 rounded-full font-mono flex items-center gap-1 border text-[10px] font-bold shrink-0 ${
                preflightReport.printabilityScore >= 80
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35'
                  : preflightReport.printabilityScore >= 50
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35'
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
              }`}
            >
              <IconCheckShield size={11} />
              <span>{preflightReport.printabilityScore}</span>
            </span>

            <span className="flex items-center gap-1.5 text-[10px] font-mono studio-text-secondary min-w-0">
              <span className="truncate">
                {orcaSliceBundle ? (
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    ✓ Orca C++ {profile.supportMode === 'tree' ? `Tree (${profile.treeStyle || 'organic'})` : profile.supportMode === 'normal' ? 'Grid' : 'Clean'}
                  </strong>
                ) : (
                  <strong className="studio-text-primary">
                    {profile.supportMode === 'none' ? 'Tắt Support' : `C++ ${profile.supportMode}`}
                  </strong>
                )}
              </span>
              {preflightReport.errors.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[9px] font-bold shrink-0">
                  {preflightReport.errors.length} lưu ý
                </span>
              )}
            </span>
          </button>

          {/* Viewport Quick Display Controls (Surface PBR, Tree Support, Toolhead, Overhang) */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-full glass-panel shadow-lg shrink-0">
            {uiMode === 'pro' && onSetRenderMode && viewMode !== 'filament_preview' && (
              <>
                <div className="flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full">
                  <IconLayers size={11} className="studio-text-gold shrink-0" />
                  <select
                    value={renderMode}
                    onChange={(e) => onSetRenderMode(e.target.value as SlicerRenderMode)}
                    aria-label="Chế độ hiển thị bề mặt kỹ thuật"
                    className="bg-transparent text-[10px] font-semibold studio-text-primary focus:outline-none cursor-pointer"
                    title="Chế độ tô màu bề mặt phôi 3D"
                  >
                    <option value="realistic">Vật Liệu PBR</option>
                    <option value="features">Cấu Trúc Lớp</option>
                    <option value="defects">Góc Overhang</option>
                    <option value="speed">Lưu Lượng</option>
                  </select>
                </div>
                <div className="w-[1px] h-3.5 bg-[var(--border-hairline)] mx-0.5" />
              </>
            )}

            {/* External 1-Click Tree Support Generator + Live Preview Toggle + Quick Tuner */}
            {slicingProgressPct !== null ? (
              <button
                type="button"
                data-testid="viewport-tree-generating-pill"
                onClick={() => onSetTreeQuickPopoverOpen?.(!isTreeQuickPopoverOpen)}
                className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40 text-[10px] font-mono font-bold transition-all cursor-pointer whitespace-nowrap"
                title={orcaProgressLabel || 'Đang dựng nhánh Tree Support C++ trực tiếp trên bàn in...'}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                <span>
                  {profile.supportMode === 'tree'
                    ? `Đang sinh Tree ${slicingProgressPct}%`
                    : `Đang cắt lát ${slicingProgressPct}%`}
                </span>
              </button>
            ) : profile.supportMode !== 'tree' ? (
              <div className="flex items-center rounded-full bg-emerald-500/15 border border-emerald-500/40 overflow-hidden">
                <button
                  type="button"
                  data-testid="viewport-generate-tree-btn"
                  onClick={() => onGenerateTreeSupport?.({ forceReslice: true, openPopover: true })}
                  className="flex items-center gap-1 pl-2.5 pr-2 py-0.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap"
                  title="Bấm 1 chạm để sinh ngay Tree Support C++ & xem trước trực tiếp trên bàn in 3D"
                >
                  <IconSupport size={12} />
                  <span>+ Sinh Tree Support</span>
                </button>
                <button
                  type="button"
                  data-testid="viewport-tree-popover-btn"
                  onClick={() => onSetTreeQuickPopoverOpen?.(!isTreeQuickPopoverOpen)}
                  className="px-1.5 py-0.5 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-bold transition-colors cursor-pointer"
                  title="Mở bảng chỉnh nhanh Tree Support nổi (vừa chỉnh vừa xem trực tiếp 3D)"
                >
                  <IconChevronDown
                    className={`w-3 h-3 transition-transform ${isTreeQuickPopoverOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            ) : (
              <div className="flex items-center rounded-full bg-emerald-500/10 border border-emerald-500/35 overflow-hidden">
                {onToggleSupport && (
                  <button
                    type="button"
                    data-testid="viewport-toggle-support-btn"
                    onClick={onToggleSupport}
                    className={`flex items-center gap-1 pl-2 pr-1.5 py-0.5 text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      showSupport
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                        : 'studio-pill-inactive opacity-75'
                    }`}
                    title="Bấm để Hiện / Ẩn tức thì cấu trúc Cây Đỡ (So sánh trước & sau ngay trên màn hình)"
                  >
                    <IconSupport size={12} />
                    <span>{showSupport ? `Cây Đỡ (${supportGrams}g)` : 'Cây Đỡ: Ẩn'}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="viewport-regenerate-tree-btn"
                  onClick={() => onGenerateTreeSupport?.({ forceReslice: true })}
                  className={`px-1.5 py-0.5 border-l border-emerald-500/25 text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    Math.abs(modelTransform.rotation[0]) > 1e-4 ||
                    Math.abs(modelTransform.rotation[1]) > 1e-4 ||
                    Math.abs(modelTransform.rotation[2]) > 1e-4 ||
                    Math.abs(modelTransform.scale - 1) > 1e-4
                      ? 'bg-amber-500 text-slate-950 animate-pulse'
                      : 'text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/25'
                  }`}
                  title="Sinh lại Tree Support C++ ngay cho góc xoay & tỷ lệ hiện tại của mẫu"
                >
                  ↻ Sinh lại
                </button>

                <button
                  type="button"
                  data-testid="viewport-tree-popover-btn"
                  onClick={() => onSetTreeQuickPopoverOpen?.(!isTreeQuickPopoverOpen)}
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 border-l border-emerald-500/25 text-[10px] font-semibold transition-colors cursor-pointer ${
                    isTreeQuickPopoverOpen
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20'
                  }`}
                  title="Chỉnh nhanh kiểu nhánh, góc đỡ & xem kết quả trực tiếp trên 3D"
                >
                  <span className="hidden md:inline">Chỉnh</span>
                  <IconChevronDown
                    className={`w-3 h-3 transition-transform ${isTreeQuickPopoverOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            )}

            {uiMode === 'pro' && onToggleToolhead && (
              <button
                type="button"
                data-testid="viewport-toggle-toolhead-btn"
                onClick={onToggleToolhead}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  showToolhead ? 'studio-gold-badge' : 'studio-pill-inactive'
                }`}
                title="Ẩn/Hiện cụm đầu phun CoreXY"
              >
                <IconNozzle size={12} />
                <span className="hidden sm:inline">Đầu In</span>
              </button>
            )}

            {uiMode === 'pro' && onToggleHeatmap && viewMode !== 'filament_preview' && (
              <button
                type="button"
                data-testid="viewport-toggle-overhang-btn"
                onClick={onToggleHeatmap}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  showHeatmap
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                    : 'studio-pill-inactive'
                }`}
                title="Bật/Tắt bản đồ nhiệt góc nghiêng Overhang"
              >
                <IconAngle size={11} />
                <span className="hidden md:inline">Overhang</span>
              </button>
            )}

            {uiMode === 'pro' && viewMode !== 'filament_preview' && (
              <button
                type="button"
                data-testid="viewport-toggle-paint-btn"
                onClick={() =>
                  setIsPaintModeOpen((v) => {
                    const next = !v;
                    if (next) setIs360ControlActive(false);
                    return next;
                  })
                }
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isPaintModeOpen
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-xs'
                    : 'studio-pill-inactive hover:text-emerald-400'
                }`}
                title="Mở Cọ Tô Vùng Đỡ C++ (Xanh: Ép đỡ • Đỏ: Cấm đỡ • Smart Fill)"
              >
                <IconSliders size={11} />
                <span className="hidden md:inline">Tô Đỡ</span>
                {(paintCounts.enf > 0 || paintCounts.blk > 0) && (
                  <span className="px-1 rounded-full bg-black/25 text-[9px] font-mono">
                    {paintCounts.enf + paintCounts.blk}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 1.5.5 Non-Blocking Floating C++ Support Painting Toolbar (Stage 20 Enforcer / Blocker / Smart Fill) */}
      {isPaintModeOpen && (
        <div
          data-testid="floating-support-paint-toolbar"
          className="absolute top-14 right-2.5 sm:right-16 z-30 w-[min(320px,calc(100vw-20px))] rounded-2xl glass-panel p-3 space-y-2.5 shadow-2xl border border-emerald-500/35 pointer-events-auto animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between border-b studio-border pb-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-bold studio-text-primary">
                Cọ Tô Support C++
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                +{paintCounts.enf} / -{paintCounts.blk}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsPaintModeOpen(false)}
              className="p-1 rounded-lg studio-text-muted hover:text-[var(--text-primary)] cursor-pointer"
              title="Đóng chế độ tô vùng đỡ"
            >
              <IconClose className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Role Picker: Enforcer / Blocker / Erase */}
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              data-testid="paint-role-enforcer-btn"
              onClick={() => setPaintRole('enforcer')}
              className={`py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                paintRole === 'enforcer'
                  ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400'
                  : 'studio-card studio-text-secondary'
              }`}
            >
              ● Ép Đỡ (Xanh)
            </button>
            <button
              type="button"
              data-testid="paint-role-blocker-btn"
              onClick={() => setPaintRole('blocker')}
              className={`py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                paintRole === 'blocker'
                  ? 'bg-rose-500/25 text-rose-300 border-rose-400'
                  : 'studio-card studio-text-secondary'
              }`}
            >
              ✕ Cấm Đỡ (Đỏ)
            </button>
            <button
              type="button"
              data-testid="paint-role-erase-btn"
              onClick={() => setPaintRole('erase')}
              className={`py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                paintRole === 'erase'
                  ? 'bg-amber-500/25 text-amber-300 border-amber-400'
                  : 'studio-card studio-text-secondary'
              }`}
            >
              ⌫ Tẩy Sơn
            </button>
          </div>

          {/* Tool Picker: Sphere Brush / Smart Fill / Bucket */}
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            {[
              { id: 'sphere', label: 'Cọ Tròn' },
              { id: 'smart', label: 'Smart Fill' },
              { id: 'bucket', label: 'Đổ Vùng' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPaintTool(t.id as SupportPaintTool)}
                className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                  paintTool === t.id ? 'studio-pill-active' : 'studio-pill-inactive'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Brush Radius & Smart Angle */}
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div className="space-y-1">
              <div className="flex justify-between studio-text-secondary">
                <span>Bán kính cọ</span>
                <strong className="font-mono studio-text-primary">{paintBrushRadius.toFixed(1)}mm</strong>
              </div>
              <input
                type="range"
                min={1.5}
                max={18}
                step={0.5}
                value={paintBrushRadius}
                onChange={(e) => setPaintBrushRadius(Number(e.target.value))}
                className="w-full accent-emerald-500 h-1.5 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between studio-text-secondary">
                <span>Góc Smart Fill</span>
                <strong className="font-mono studio-text-primary">{paintSmartAngle}°</strong>
              </div>
              <input
                type="range"
                min={10}
                max={60}
                step={5}
                value={paintSmartAngle}
                onChange={(e) => setPaintSmartAngle(Number(e.target.value))}
                className="w-full accent-sky-400 h-1.5 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] pt-0.5">
            <label className="flex items-center gap-1.5 studio-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={paintOverhangOnly}
                onChange={(e) => setPaintOverhangOnly(e.target.checked)}
                className="accent-emerald-500 rounded"
              />
              <span>Chỉ tô mặt Overhang</span>
            </label>

            <label className="flex items-center gap-1.5 studio-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={profile.supportPaintMode === 'paint_only'}
                onChange={(e) =>
                  onChangeProfile?.({
                    supportPaintMode: e.target.checked ? 'paint_only' : 'auto_with_paint',
                  })
                }
                className="accent-sky-400 rounded"
              />
              <span>Chỉ đỡ vùng đã tô</span>
            </label>
          </div>

          {paintStatusLabel && (
            <div className="text-[10px] studio-text-muted leading-tight">
              {paintStatusLabel}
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-1 border-t studio-border">
            <button
              type="button"
              onClick={async () => {
                const res = await clearAllSupportPaint().catch(() => ({ enf: 0, blk: 0 }));
                setPaintCounts(res);
                applyFlatTrisToMesh(paintEnfMeshRef.current, new Float32Array(0));
                applyFlatTrisToMesh(paintBlkMeshRef.current, new Float32Array(0));
                applyFlatTrisToMesh(paintFillPreviewMeshRef.current, new Float32Array(0));
                setPaintSliceTrigger((v) => v + 1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-bold cursor-pointer"
            >
              Xóa Hết Sơn
            </button>
            <button
              type="button"
              data-testid="paint-apply-reslice-btn"
              onClick={() => {
                if (profile.supportMode === 'none') {
                  onChangeProfile?.({ supportMode: 'tree' });
                }
                setPaintSliceTrigger((v) => v + 1);
              }}
              className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[10px] cursor-pointer shadow-xs"
            >
              ↻ Áp Dụng Sơn &amp; Sinh Tree Support
            </button>
          </div>
        </div>
      )}

      {/* 1.6. Non-Blocking Floating Tree Support Live-Preview Quick Controller (Không che khuất mẫu 3D ở giữa bàn in!) */}
      {isTreeQuickPopoverOpen && (
        <div
          data-testid="floating-tree-quick-popover"
          className="absolute top-14 left-2.5 sm:left-3.5 z-30 w-[min(296px,calc(100vw-20px))] rounded-2xl glass-panel p-3 space-y-2.5 shadow-2xl border border-emerald-500/30 pointer-events-auto animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between border-b studio-border pb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <IconSupport size={13} className="text-emerald-500 shrink-0" />
              <span className="text-[11px] font-bold studio-text-primary truncate">
                Tree Support (Live 3D)
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/30 font-semibold shrink-0">
                {profile.supportMode === 'none' ? 'Đang tắt' : `${supportGrams}g`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSetTreeQuickPopoverOpen?.(false)}
              className="p-1 rounded-lg studio-text-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              title="Thu gọn bảng chỉnh nhanh"
            >
              <IconClose className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Primary 1-Click Generate & Live Preview Row */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="quick-popover-generate-tree-btn"
              disabled={slicingProgressPct !== null}
              onClick={() => onGenerateTreeSupport?.({ forceReslice: true })}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-[11px] font-bold transition-all cursor-pointer shadow-xs"
              title="Cố định góc xoay hiện tại & chạy nhân OrcaSlicer C++ dựng Tree Support ngay trước mắt"
            >
              <IconSupport size={12} />
              <span>
                {slicingProgressPct !== null
                  ? `Đang sinh ${slicingProgressPct}%...`
                  : profile.supportMode === 'tree'
                  ? '↻ Sinh Lại Tree Ngay'
                  : '⚡ Sinh Tree C++ Ngay'}
              </span>
            </button>

            {onToggleSupport && profile.supportMode !== 'none' && (
              <button
                type="button"
                onClick={onToggleSupport}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer shrink-0 ${
                  showSupport
                    ? 'studio-card studio-text-primary hover:border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-500 border-amber-500/35'
                }`}
                title="Tạm ẩn/hiện cây đỡ để soi kỹ bề mặt dưới mẫu 3D"
              >
                {showSupport ? 'Tạm ẩn' : 'Hiện lại'}
              </button>
            )}
          </div>

          {/* Support Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'none', label: 'Tắt' },
                { id: 'tree', label: 'Tree C++' },
                { id: 'normal', label: 'Trụ Lưới' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'tree') {
                    onGenerateTreeSupport?.({ forceReslice: false });
                  } else {
                    onChangeProfile?.({ supportMode: m.id });
                  }
                }}
                className={`py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                  profile.supportMode === m.id ? 'studio-pill-active' : 'studio-pill-inactive'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {profile.supportMode === 'tree' && (
            <>
              {/* 4 Organic Styles */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold studio-text-secondary">Kiểu cành Tree:</span>
                  <span className="font-mono text-emerald-500 dark:text-emerald-400 font-semibold">
                    {profile.treeStyle || 'organic'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'organic', label: 'Organic' },
                      { id: 'slim', label: 'Slim' },
                      { id: 'strong', label: 'Strong' },
                      { id: 'hybrid', label: 'Hybrid' },
                    ] as const
                  ).map((st) => {
                    const active = (profile.treeStyle || 'organic') === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onGenerateTreeSupport?.({
                            forceReslice: false,
                            patch: { treeStyle: st.id },
                          })
                        }
                        className={`py-1 rounded-lg text-[10px] font-semibold border transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/45 font-bold'
                            : 'studio-card studio-text-secondary hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Overhang Angle Threshold Slider + Live Heatmap Toggle */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold studio-text-secondary">
                    Góc cần đỡ:{' '}
                    <strong className="font-mono studio-text-primary">
                      {profile.supportAngleThreshold ?? 30}°
                    </strong>
                  </span>
                  {onToggleHeatmap && (
                    <button
                      type="button"
                      onClick={onToggleHeatmap}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-colors cursor-pointer ${
                        showHeatmap
                          ? 'bg-rose-500/20 text-rose-500 border border-rose-500/35'
                          : 'studio-text-gold hover:underline'
                      }`}
                      title="Tô màu đỏ vùng nghiêng Overhang ngay trên mẫu 3D để dễ chọn góc đỡ"
                    >
                      {showHeatmap ? '● Đang soi vùng đỏ' : 'Soi vùng đỏ'}
                    </button>
                  )}
                </div>
                <input
                  type="range"
                  min={10}
                  max={55}
                  step={5}
                  value={profile.supportAngleThreshold ?? 30}
                  onChange={(e) =>
                    onChangeProfile?.({ supportAngleThreshold: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500 cursor-pointer h-1.5"
                />
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { deg: 15, label: '15° Ít' },
                    { deg: 30, label: '30° Chuẩn' },
                    { deg: 45, label: '45° Kỹ' },
                  ].map((preset) => (
                    <button
                      key={preset.deg}
                      type="button"
                      onClick={() =>
                        onChangeProfile?.({ supportAngleThreshold: preset.deg })
                      }
                      className={`py-0.5 rounded text-[9px] font-mono transition-colors cursor-pointer ${
                        (profile.supportAngleThreshold ?? 30) === preset.deg
                          ? 'bg-emerald-500/20 text-emerald-500 font-bold border border-emerald-500/35'
                          : 'studio-card studio-text-muted hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Branch Diameter + Build Plate Only */}
              <div className="space-y-1.5 pt-1 border-t studio-border">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="studio-text-secondary">Đường kính thân nhánh:</span>
                  <span className="font-mono font-bold studio-text-primary">
                    {(profile.supportBranchDiameter ?? 2.2).toFixed(1)} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={1.2}
                  max={4.0}
                  step={0.2}
                  value={profile.supportBranchDiameter ?? 2.2}
                  onChange={(e) =>
                    onChangeProfile?.({ supportBranchDiameter: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500 cursor-pointer h-1.5"
                />

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9.5px] studio-text-secondary">
                      <span>Khe hở XY</span>
                      <span className="font-mono font-bold studio-text-primary">
                        {(profile.supportXyDistanceMm ?? 0.35).toFixed(2)}mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={0.8}
                      step={0.05}
                      value={profile.supportXyDistanceMm ?? 0.35}
                      onChange={(e) =>
                        onChangeProfile?.({ supportXyDistanceMm: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-500 cursor-pointer h-1.5"
                    />
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9.5px] studio-text-secondary">
                      <span>Mở rộng vùng đỡ</span>
                      <span className="font-mono font-bold studio-text-primary">
                        {(profile.supportExpansionMm ?? 0).toFixed(1)}mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={1.5}
                      step={0.25}
                      value={profile.supportExpansionMm ?? 0}
                      onChange={(e) =>
                        onChangeProfile?.({ supportExpansionMm: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-500 cursor-pointer h-1.5"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 text-[10px] studio-text-secondary cursor-pointer pt-0.5">
                  <span>Chỉ mọc từ mặt bàn in (không sẹo mẫu)</span>
                  <input
                    type="checkbox"
                    checked={profile.supportOnBuildPlateOnly !== false}
                    onChange={(e) =>
                      onChangeProfile?.({ supportOnBuildPlateOnly: e.target.checked })
                    }
                    className="accent-emerald-500 rounded cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setIsPaintModeOpen(true);
                    onSetTreeQuickPopoverOpen?.(false);
                  }}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-400 text-[10px] font-bold cursor-pointer transition-colors"
                >
                  ✎ Mở Cọ Tô Vùng Đỡ / Cấm Đỡ C++ →
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-0 z-40 glass-panel flex flex-col items-center justify-center border-2 border-dashed border-[var(--accent-gold)] m-4 rounded-3xl animate-in fade-in">
          <IconImport className="w-14 h-14 text-[var(--accent-gold)] animate-bounce mb-3" />
          <h2 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">Thả file 3MF / STL / OBJ vào đây</h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">Hệ thống sẽ tự động bóc tách lớp và dựng Tree Support ngay</p>
        </div>
      )}

      {/* 2. Custom Full-Height Vertical Layer Scrubber (Chỉ hiện ở chế độ Mô Phỏng CAD / Sợi In Bambu) */}
      {viewMode !== 'prepare' && (
        <div className="group/vslider absolute right-2.5 top-2.5 bottom-3 z-20 flex flex-col items-center justify-between py-2.5 px-1.5 rounded-2xl glass-panel pointer-events-auto w-11 sm:w-12">
          <button
            onClick={() => onStepLayer(10)}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
            title="Tăng 10 lớp (+10 Layers)"
          >
            <IconChevronUp className="w-4 h-4" />
          </button>

          {/* Full-Height Custom Vertical Track */}
          <div className="relative flex-1 w-full my-2 flex justify-center">
            {/* Background Track Rail */}
            <div className="relative w-1.5 h-full rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden">
              {/* Active Fill Bar from bottom */}
              <div
                className="absolute bottom-0 left-0 right-0 bg-[var(--accent-gold)] rounded-full transition-all duration-75"
                style={{ height: `${layerPercent}%` }}
              />
              {/* Reference Tick Marks (25%, 50%, 75%) */}
              <div className="absolute bottom-1/4 left-0 right-0 h-[1px] bg-[var(--border-strong)]" />
              <div className="absolute bottom-2/4 left-0 right-0 h-[1px] bg-[var(--border-strong)]" />
              <div className="absolute bottom-3/4 left-0 right-0 h-[1px] bg-[var(--border-strong)]" />
            </div>

            {/* Visual Thumb Handle + Hover-Only Floating Z-Height Tooltip (Tránh đè lên nút NOZZLE & Slicing Result) */}
            <div
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-4 h-2.5 rounded-sm bg-[var(--text-primary)] border border-[var(--accent-gold)] shadow-md transition-all duration-75 flex items-center justify-center"
              style={{ bottom: `calc(${layerPercent}% - 5px)` }}
            >
              <div className="opacity-0 group-hover/vslider:opacity-100 group-active/vslider:opacity-100 transition-opacity duration-150 absolute right-6 px-2 py-0.5 rounded-md studio-popover text-[10px] font-mono font-bold text-[var(--accent-gold)] whitespace-nowrap">
                L{simulationState.currentLayer} • {currentZMm}mm
              </div>
            </div>

            {/* Native Range Input Stretched Vertically Over Track for Drag & Automated Tests */}
            <input
              data-testid="vertical-layer-slider"
              type="range"
              min="1"
              max={simulationState.totalLayers}
              value={simulationState.currentLayer}
              onChange={(e) => onScrubProgress(Number(e.target.value) / simulationState.totalLayers)}
              style={{
                writingMode: 'vertical-lr',
                direction: 'rtl',
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-ns-resize z-10"
              title="Kéo dọc để cắt lớp từ đáy lên đỉnh (Layer Scrubbing)"
            />
          </div>

          <div className="text-center font-mono leading-tight">
            <div className="text-[10px] text-[var(--text-primary)] font-bold">L{simulationState.currentLayer}</div>
            <div className="text-[8px] text-[var(--text-muted)]">/{simulationState.totalLayers}</div>
          </div>

          <button
            onClick={() => onStepLayer(-10)}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer mt-1"
            title="Lùi 10 lớp (-10 Layers)"
          >
            <IconChevronDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. Unified Right Studio HUD Stack (Camera View Presets + Slicing Result + Overhang Scale + Pro Slicer Local — Không chồng chéo) */}
      <div
        className={`absolute top-2.5 ${
          viewMode === 'prepare' ? 'right-2.5 sm:right-3.5' : 'right-15 sm:right-16'
        } z-10 flex flex-col items-end gap-2 pointer-events-auto select-none transition-all max-h-[calc(100%-20px)] overflow-y-auto no-scrollbar`}
      >
        {/* 3.1 Quick Camera Orientation Bar (3D ViewCube Presets) */}
        {onSetCameraView && (
          <div className="flex items-center gap-0.5 p-1 rounded-xl glass-panel shrink-0">
            {(['iso', 'front', 'top', 'nozzle'] as const).map((v) => (
              <button
                key={v}
                onClick={() => onSetCameraView(v)}
                className={`px-2 sm:px-2.5 py-1 rounded-lg text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  cameraView === v
                    ? 'studio-pill-active'
                    : 'studio-pill-inactive'
                }`}
                title={`Góc nhìn Camera: ${v.toUpperCase()}`}
              >
                {v === 'iso' ? '3D Iso' : v === 'front' ? 'Trước' : v === 'top' ? 'Đỉnh' : 'Nozzle'}
              </button>
            ))}
          </div>
        )}

        {/* 3.2 Unified Bambu Studio "Slicing Result" & Live Telemetry Card */}
        {viewMode !== 'prepare' && (
          <>
            {uiMode === 'pro' && showSlicingLegend ? (
              <div className="w-68 rounded-2xl glass-panel p-3 text-xs space-y-2 animate-in fade-in duration-150 shrink-0">
                <div className="flex items-center justify-between border-b studio-border pb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-gold)]" />
                    <span className="font-bold text-[var(--text-primary)] text-[10px] uppercase tracking-wider">Slicing Result</span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded studio-gold-badge font-semibold">
                      {viewMode === 'filament_preview' ? '3D Bead GPU' : 'CAD Slice'}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowSlicingLegend(false)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors cursor-pointer"
                    title="Thu gọn bảng thông số"
                  >
                    <IconClose className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Bambu 4-Mode Color Scheme Switcher (Filament Preview Mode) */}
                {viewMode === 'filament_preview' && (
                  <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                    {(
                      [
                        { id: 'line_type', label: 'Loại nét' },
                        { id: 'speed', label: 'Tốc độ' },
                        { id: 'flow', label: 'Lưu lượng' },
                        { id: 'layer_time', label: 'TG Lớp' },
                      ] as const
                    ).map((scheme) => (
                      <button
                        key={scheme.id}
                        type="button"
                        onClick={() => setFilamentColorScheme(scheme.id)}
                        className={`py-1 px-1 rounded-md text-[9px] font-bold transition-all cursor-pointer truncate ${
                          filamentColorScheme === scheme.id
                            ? 'studio-pill-active shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                        title={`Chế độ phổ màu: ${scheme.label}`}
                      >
                        {scheme.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Color Scheme Legend (8 Bambu Line Types OR Continuous Thermal Spectrum) */}
                {viewMode !== 'filament_preview' || filamentColorScheme === 'line_type' ? (
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-medium">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#00e050] shrink-0" />
                      <span className="text-[var(--text-primary)] font-semibold truncate">Tường ngoài</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#047857] shrink-0" />
                      <span className="text-[var(--text-secondary)] truncate">Tường trong</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#f25429] shrink-0" />
                      <span className="text-[var(--text-primary)] font-semibold truncate">Đỉnh/Đáy đặc</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#38bdf8] shrink-0" />
                      <span className="text-[var(--text-secondary)] truncate">Cầu nối Bridge</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#f59e0b] shrink-0" />
                      <span className="text-[var(--text-primary)] font-semibold truncate">
                        Ruột ({profile.infillDensity}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#10b981] shrink-0" />
                      <span className="text-[var(--text-primary)] font-semibold truncate">Tree Support</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#d946ef] shrink-0" />
                      <span className="text-[var(--text-secondary)] truncate">Đệm tiếp xúc</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-xs bg-[#3b82f6] shrink-0" />
                      <span className="text-[var(--text-secondary)] truncate">Vành Brim + Seam</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-0.5">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--text-primary)]">
                      <span>
                        {filamentColorScheme === 'speed'
                          ? 'Phổ Tốc Độ Đầu Phun'
                          : filamentColorScheme === 'flow'
                          ? 'Lưu Lượng Thể Tích'
                          : 'Thời Gian In Mỗi Lớp'}
                      </span>
                      <span className="font-mono text-[9px] text-[var(--accent-gold)]">
                        {filamentColorScheme === 'speed'
                          ? 'mm/s'
                          : filamentColorScheme === 'flow'
                          ? 'mm³/s'
                          : 'giây'}
                      </span>
                    </div>
                    <div
                      className="h-2.5 w-full rounded-full border border-white/15"
                      style={{
                        background:
                          'linear-gradient(90deg, #1c40d1 0%, #06b6d4 25%, #10b981 50%, #f59e0b 75%, #ef3838 100%)',
                      }}
                    />
                    <div className="flex items-center justify-between font-mono text-[9px] text-[var(--text-secondary)]">
                      <span>
                        {filamentColorScheme === 'speed'
                          ? '25'
                          : filamentColorScheme === 'flow'
                          ? '1.5'
                          : '1.0s'}
                      </span>
                      <span>
                        {filamentColorScheme === 'speed'
                          ? `${Math.round((profile.printSpeed || 200) * 0.7)}`
                          : filamentColorScheme === 'flow'
                          ? '11.0'
                          : '14s'}
                      </span>
                      <span>
                        {filamentColorScheme === 'speed'
                          ? `${Math.min(300, Math.round((profile.printSpeed || 200) * 1.35))}`
                          : filamentColorScheme === 'flow'
                          ? '24.0'
                          : '32s+'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Real Dynamic Filament & Support Weight Breakdown */}
                <div className="border-t studio-border pt-1.5 space-y-0.5 font-mono text-[10px]">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>Phôi in (Model):</span>
                    <span className="text-[var(--text-primary)] font-bold">{modelGrams} g</span>
                  </div>
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>Cây đỡ (Support):</span>
                    <span className="text-[var(--text-primary)] font-bold">{supportGrams} g</span>
                  </div>
                  <div className="flex items-center justify-between text-[var(--accent-gold)] pt-1 border-t studio-border">
                    <span className="font-bold">Tổng Nhựa:</span>
                    <span className="font-bold text-[11px]">
                      {totalGrams.toFixed(1)} g ({totalMeters}m)
                    </span>
                  </div>
                </div>

                {/* Integrated Live Z-Height, Travel Toggle & Active Extrusion Task */}
                <div className="border-t studio-border pt-1.5 flex items-center justify-between gap-1.5 text-[10px] font-mono">
                  <div className="text-[var(--text-muted)] shrink-0">
                    Z: <strong className="text-[var(--text-primary)]">{currentZMm}mm</strong>
                  </div>
                  {viewMode === 'filament_preview' && (
                    <button
                      type="button"
                      onClick={() => setShowTravelMoves((prev) => !prev)}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-all cursor-pointer border ${
                        showTravelMoves
                          ? 'bg-sky-500/20 text-sky-400 border-sky-500/40'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-transparent hover:text-[var(--text-primary)]'
                      }`}
                      title="Bật/tắt hiển thị đường di chuyển không đùn (Travel moves)"
                    >
                      Travel
                    </button>
                  )}
                  <span className="px-1.5 py-0.5 rounded studio-gold-badge font-bold uppercase text-[9px] truncate max-w-[130px]">
                    {viewMode === 'filament_preview' && activeMoveTelemetry && intraLayerProgress < 0.998
                      ? `${activeMoveTelemetry.speedMmS}mm/s • ${activeMoveTelemetry.flowMm3S}mm³/s`
                      : simulationState.activeToolpathType === 'perimeter'
                      ? 'Wall'
                      : simulationState.activeToolpathType === 'infill'
                      ? `Infill (${profile.infillType})`
                      : simulationState.activeToolpathType === 'support'
                      ? 'Tree Support'
                      : 'Ready'}
                  </span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => uiMode === 'pro' && setShowSlicingLegend(true)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl glass-panel text-[var(--text-primary)] hover:border-[var(--accent-gold)] text-[11px] font-mono font-semibold transition-all cursor-pointer shrink-0 shadow-md"
                title={uiMode === 'pro' ? 'Mở bảng chú giải màu & khối lượng nhựa thực tế' : 'Tổng khối lượng nhựa dự kiến'}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span>
                  {totalGrams.toFixed(1)}g
                  {profile.supportMode !== 'none' ? ` (Chân đỡ ${supportGrams}g)` : ''}
                </span>
                {uiMode === 'pro' && (
                  <span className="text-[9px] text-[var(--accent-gold)] font-sans font-bold">
                    Chi tiết ▾
                  </span>
                )}
              </button>
            )}
          </>
        )}

        {/* 3.3 Overhang Heatmap Scale Indicator */}
        {(showHeatmap || renderMode === 'defects') && (
          <div className="w-60 p-2.5 rounded-2xl glass-panel-danger text-xs space-y-1 shadow-xl animate-in fade-in shrink-0">
            <div className="flex items-center gap-1.5 font-bold text-rose-400 text-[11px]">
              <IconAngle className="w-3.5 h-3.5" />
              <span>Thước Đo Góc Overhang</span>
            </div>
            <div className="space-y-0.5 text-[10px] text-[var(--text-secondary)]">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#EF4444] shrink-0" />
                <span>Góc &gt; 50° (Cần nhánh Tree Support)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0" />
                <span>Góc 40° – 50° (Nguy cơ nhăn mép)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#2DD4BF] shrink-0" />
                <span>Góc &lt; 40° (Tự đỡ an toàn)</span>
              </div>
            </div>
          </div>
        )}

        {/* 3.4 Engine 2: Pro Slicer Local Telemetry Card */}
        {simulatorEngine === 'pro_local' && proTelemetry && (
          <div className="shrink-0">
            <ProSlicerTelemetryPanel
              telemetry={proTelemetry}
              state={simulationState}
              gcodeLines={gcodeLines}
            />
          </div>
        )}
      </div>

      {/* 4. Live Defect Alert Card (Chỉ hiển thị khi đang tua lớp hoặc bật chế độ Defects để không che khuất góc nhìn 3D mặc định) */}
      {activeDefect &&
        !isDefectDismissed &&
        viewMode !== 'prepare' &&
        (!simulationState.isCompleted || simulationState.isPlaying || renderMode === 'defects') && (
        <div
          className={`absolute ${
            viewMode === 'filament_preview' ? 'bottom-18' : 'bottom-3'
          } right-15 sm:right-16 max-w-[min(340px,calc(100%-72px))] z-20 pointer-events-auto p-3 rounded-2xl glass-panel-danger text-[var(--text-primary)] shadow-xl animate-in slide-in-from-bottom duration-200`}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <div className="p-1.5 rounded-xl bg-rose-500/15 text-rose-500 dark:text-rose-400 shrink-0">
                <IconAngle className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-rose-600 dark:text-rose-400 tracking-wide flex items-center gap-1.5 flex-wrap">
                  <span>{activeDefect.title}</span>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300">
                    Lớp {activeDefect.layer}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">{activeDefect.message}</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {activeDefect.autoFixAction && (
                <button
                  onClick={() => handleExecuteAutoFix(activeDefect.autoFixAction!)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg studio-cta-primary font-bold text-[11px] transition-all active:scale-95 cursor-pointer"
                  title="Tự động áp dụng cấu hình khắc phục"
                >
                  <IconSliders className="w-3 h-3" />
                  <span>Tối Ưu</span>
                </button>
              )}
              <button
                onClick={() => setIsDefectDismissed(true)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
                title="Đóng cảnh báo"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Bambu Studio Horizontal Intra-Layer Nozzle Move Scrubber (Filament Preview Mode) */}
      {viewMode === 'filament_preview' && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-auto w-[min(460px,calc(100%-84px))] px-3.5 py-2 rounded-2xl glass-panel border border-[var(--border-hairline)] shadow-xl flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px] font-mono">
            <div className="flex items-center gap-1.5 text-[var(--text-primary)] font-bold truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00e050] shrink-0" />
              <span>Bước đầu phun L{simulationState.currentLayer}:</span>
              {activeMoveTelemetry ? (
                <span className="text-[var(--accent-gold)] truncate">
                  {activeMoveTelemetry.moveIndex}/{activeMoveTelemetry.totalLayerMoves} •{' '}
                  {activeMoveTelemetry.featureLabel}
                </span>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  {Math.round(intraLayerProgress * 100)}% lớp
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIntraLayerProgress(intraLayerProgress < 0.99 ? 1.0 : 0.35)}
              className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0 ml-2"
              title="Đặt lại 100% lớp hoặc soi cắt ngang 35% lớp"
            >
              {Math.round(intraLayerProgress * 100)}%
            </button>
          </div>

          <div className="relative flex items-center h-4">
            <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#00e050] via-[var(--accent-gold)] to-[#f59e0b] transition-all duration-75"
                style={{ width: `${Math.max(1, Math.round(intraLayerProgress * 100))}%` }}
              />
            </div>
            <input
              data-testid="horizontal-move-slider"
              type="range"
              min="0.01"
              max="1"
              step="0.002"
              value={intraLayerProgress}
              onChange={(e) => setIntraLayerProgress(Number(e.target.value))}
              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
              title="Kéo ngang để soi từng bước di chuyển đùn nhựa của đầu phun trong lớp hiện tại"
            />
          </div>
        </div>
      )}

      {/* 5.5. Nút 360° Hợp Nhất (Click mới mở xoay bàn, di chuyển mẫu, xoay mẫu để tránh conflict) */}
      <div
        data-testid="viewport-360-control-dock"
        className="absolute bottom-3 left-3 z-25 pointer-events-auto flex flex-wrap items-center gap-1.5 select-none max-w-[calc(100%-24px)]"
      >
        <button
          type="button"
          data-testid="viewport-360-toggle-btn"
          onClick={() => {
            setIs360ControlActive((prev) => {
              const next = !prev;
              if (next) {
                setIsPaintModeOpen(false);
              } else {
                setActiveGizmoMode(null);
              }
              return next;
            });
          }}
          className={`flex items-center gap-1.5 rounded-full transition-all cursor-pointer shadow-xl border ${
            is360ControlActive
              ? 'px-3 py-2 bg-emerald-500 text-slate-950 border-emerald-300 font-extrabold ring-4 ring-emerald-400/25'
              : 'p-2.5 sm:px-3 sm:py-2 glass-panel text-[var(--text-primary)] hover:border-[var(--accent-gold)]'
          }`}
          title={
            is360ControlActive
              ? 'Đang mở khóa thao tác 3D — Bấm lại để Khóa an toàn'
              : 'Bấm để mở khóa Xoay bàn 360°, Di chuyển & Xoay mẫu'
          }
        >
          <Icon360Rotate size={22} className="shrink-0" />
          <span className="text-[11px] font-bold whitespace-nowrap">
            {is360ControlActive ? 'Đang Mở 360°' : 'Xoay / Chỉnh 3D'}
          </span>
        </button>

        {is360ControlActive && (
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl glass-panel border border-emerald-500/35 shadow-2xl animate-in fade-in duration-150">
            <button
              type="button"
              data-testid="tool-360-orbit-btn"
              onClick={() => {
                setActive360Tool('orbit');
                setActiveGizmoMode(null);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                active360Tool === 'orbit'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'studio-pill-inactive hover:text-[var(--text-primary)]'
              }`}
              title="Xoay góc nhìn 360° quanh bàn in & zoom"
            >
              Xoay Bàn
            </button>

            <button
              type="button"
              data-testid="tool-360-move-btn"
              onClick={() => {
                setActive360Tool('move');
                setActiveGizmoMode('move');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                active360Tool === 'move'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'studio-pill-inactive hover:text-[var(--text-primary)]'
              }`}
              title="Kéo di chuyển vị trí mẫu trên mặt bàn in (đã khóa xoay bàn)"
            >
              Di Chuyển
            </button>

            <button
              type="button"
              data-testid="tool-360-rotate-btn"
              onClick={() => {
                setActive360Tool('rotate');
                setActiveGizmoMode('rotate');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                active360Tool === 'rotate'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'studio-pill-inactive hover:text-[var(--text-primary)]'
              }`}
              title="Xoay hướng mẫu 3D (đã khóa xoay bàn)"
            >
              Xoay Mẫu
            </button>

            <button
              type="button"
              data-testid="tool-360-scale-btn"
              onClick={() => {
                setActive360Tool('scale');
                setActiveGizmoMode('scale');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                active360Tool === 'scale'
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'studio-pill-inactive hover:text-[var(--text-primary)]'
              }`}
              title="Phóng to / Thu nhỏ tỷ lệ đồng nhất (Scale)"
            >
              Tỉ Lệ
            </button>

            {active360Tool === 'move' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onChangeTransform({
                      ...modelTransform,
                      position: [modelTransform.position[0], 0, modelTransform.position[2]],
                    })
                  }
                  className="px-2 py-1.5 rounded-xl studio-pill-inactive text-[10px] font-bold studio-text-gold cursor-pointer"
                  title="Hạ mẫu chạm phẳng mặt bàn in (Z = 0mm)"
                >
                  Hạ Sàn
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeTransform({ ...modelTransform, position: [0, 0, 0] })
                  }
                  className="px-2 py-1.5 rounded-xl studio-pill-inactive text-[10px] font-bold studio-text-gold cursor-pointer"
                  title="Đưa mẫu về chính giữa bàn in (0, 0, 0)"
                >
                  Về Giữa
                </button>
              </>
            )}

            {active360Tool === 'rotate' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const r = modelTransform.rotation || [0, 0, 0];
                    onChangeTransform({
                      ...modelTransform,
                      rotation: [r[0] + Math.PI / 2, r[1], r[2]],
                    });
                  }}
                  className="px-2 py-1.5 rounded-xl studio-card hover:border-[var(--accent-gold)] text-[10px] font-bold studio-text-gold cursor-pointer"
                  title="Lật mẫu +90°"
                >
                  +90°
                </button>
                <button
                  type="button"
                  onClick={onAutoLayFlat}
                  className="px-2 py-1.5 rounded-xl studio-card hover:border-[var(--accent-gold)] text-[10px] font-bold studio-text-primary cursor-pointer"
                  title="Tự động đặt phẳng mặt đáy xuống bàn in"
                >
                  Đặt Phẳng
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="tool-360-lock-btn"
              onClick={() => {
                setIs360ControlActive(false);
                setActiveGizmoMode(null);
              }}
              className="px-2 py-1.5 rounded-xl bg-transparent hover:bg-rose-500/15 text-rose-500 dark:text-rose-400 text-[10px] font-bold cursor-pointer"
              title="Khóa lại bàn & mẫu để tránh chạm nhầm (Esc)"
            >
              Khóa
            </button>
          </div>
        )}
      </div>

      {/* 6. Real C++ OrcaSlicer WASM Slicing Progress Pill */}
      {slicingProgressPct !== null && (
        <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] z-30 px-3.5 py-2 rounded-full glass-panel border border-emerald-500/40 shadow-2xl flex items-center gap-2.5 pointer-events-none animate-in fade-in">
          <div className="w-3.5 h-3.5 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin shrink-0" />
          <div className="text-[11px] font-mono min-w-0 flex items-center gap-2.5">
            <span className="font-bold text-[var(--text-primary)] truncate">
              {orcaProgressLabel || 'Nhân OrcaSlicer C++ WASM đang cắt lớp...'}
            </span>
            <span className="text-emerald-400 font-bold shrink-0">{slicingProgressPct}%</span>
          </div>
        </div>
      )}

      {/* Auto-Fix Success Notice Toast */}
      {fixedNotice && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] z-30 px-4 py-2 rounded-xl studio-cta-primary font-bold text-xs shadow-2xl flex items-center gap-2 animate-in zoom-in-95">
          <IconCheckShield className="w-4 h-4 shrink-0" />
          <span className="truncate">{fixedNotice}</span>
        </div>
      )}
    </div>
  );
}



/**
 * Tô màu bản đồ nhiệt / tốc độ lưu lượng trên từng đỉnh tam giác
 */
function applyColorMap(geometry: THREE.BufferGeometry, mode: SlicerRenderMode) {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  if (!positions || !normals) return;

  const count = positions.count;
  const colors = new Float32Array(count * 3);

  const safeColor = new THREE.Color(0x2dd4bf);
  const warningColor = new THREE.Color(0xf59e0b);
  const dangerColor = new THREE.Color(0xef4444);

  for (let i = 0; i < count; i += 3) {
    const ny = (normals.getY(i) + normals.getY(i + 1) + normals.getY(i + 2)) / 3;

    let chosenColor = safeColor;
    if (ny < -0.76) {
      chosenColor = dangerColor;
    } else if (ny < -0.64) {
      chosenColor = warningColor;
    }

    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3] = chosenColor.r;
      colors[(i + j) * 3 + 1] = chosenColor.g;
      colors[(i + j) * 3 + 2] = chosenColor.b;
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Tạo mô hình bàn in gia nhiệt 256x256mm (Textured PEI Build Plate chuẩn Bambu / Voron)
 */
function createHeatedBedPlate(): THREE.Group {
  const group = new THREE.Group();

  const plateGeom = new THREE.BoxGeometry(256, 2, 256);
  plateGeom.translate(0, -1, 0);
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x181e29,
    roughness: 0.7,
    metalness: 0.4,
  });
  const plateMesh = new THREE.Mesh(plateGeom, plateMat);
  plateMesh.receiveShadow = true;
  group.add(plateMesh);

  const borderGeom = new THREE.BoxGeometry(258, 2.2, 258);
  borderGeom.translate(0, -1.2, 0);
  const borderMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
  const borderMesh = new THREE.Mesh(borderGeom, borderMat);
  group.add(borderMesh);

  const gridHelper = new THREE.GridHelper(250, 25, 0x00e5ff, 0x334155);
  gridHelper.position.y = 0.05;
  if (Array.isArray(gridHelper.material)) {
    gridHelper.material.forEach((m) => {
      m.opacity = 0.35;
      m.transparent = true;
    });
  } else {
    gridHelper.material.opacity = 0.35;
    gridHelper.material.transparent = true;
  }
  group.add(gridHelper);

  const purgeGeom = new THREE.BoxGeometry(160, 0.4, 1.2);
  purgeGeom.translate(0, 0.2, 115);
  const purgeMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const purgeLine = new THREE.Mesh(purgeGeom, purgeMat);
  group.add(purgeLine);

  const originGeom = new THREE.RingGeometry(1.5, 3.5, 16);
  originGeom.rotateX(-Math.PI / 2);
  originGeom.translate(-120, 0.1, 120);
  const originMat = new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide });
  const originMesh = new THREE.Mesh(originGeom, originMat);
  group.add(originMesh);

  return group;
}

/**
 * Tạo mô hình Đầu in CoreXY Voron Stealthburner / Bambu Lab cao cấp chân thực
 * Bao gồm: Vỏ bọc carbon fiber, động cơ NEMA direct drive, quạt lồng sóc kép 4010,
 * lá tản nhiệt nhôm CNC, cụm nhiệt Volcano bọc silicon cam, đầu kim đồng thau và đèn LED RGB
 */
function createVirtualToolhead(): THREE.Group {
  const toolhead = new THREE.Group();

  // Vật liệu PBR chuẩn công nghiệp
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.35,
    metalness: 0.6,
  });

  const accentCyanMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7, // Voron/Bambu stealth cyan accent
    roughness: 0.3,
    metalness: 0.4,
  });

  const heatsinkFinsMat = new THREE.MeshStandardMaterial({
    color: 0x334155, // CNC anodized dark slate heatsink
    roughness: 0.2,
    metalness: 0.85,
  });

  const siliconeSockMat = new THREE.MeshStandardMaterial({
    color: 0xea580c, // Bambu vibrant orange silicone heat sock
    roughness: 0.85,
    metalness: 0.05,
  });

  const brassNozzleMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, // Precision CNC brass
    roughness: 0.15,
    metalness: 0.95,
  });

  const stepperMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.8,
  });

  const chromeSilverMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.1,
    metalness: 0.98,
  });

  // 1. MGN9 / MGN12 Precision Linear Rail Carriage (Gá lưng trượt bi CNC)
  const carriageGeom = new THREE.BoxGeometry(28, 22, 5);
  carriageGeom.translate(0, 20, -7);
  const carriageMesh = new THREE.Mesh(carriageGeom, stepperMetalMat);
  toolhead.add(carriageMesh);

  // Vòng bi trượt bạc inox (Bearing runners)
  [-11, 11].forEach((xOff) => {
    const runnerGeom = new THREE.CylinderGeometry(1.4, 1.4, 20, 8);
    runnerGeom.rotateZ(Math.PI / 2);
    runnerGeom.translate(xOff, 20, -9);
    const runnerMesh = new THREE.Mesh(runnerGeom, chromeSilverMat);
    toolhead.add(runnerMesh);
  });

  // 2. Aerodynamic Stealth Front Cowl / Housing (Vỏ che khí động học carbon fiber)
  const shroudMainGeom = new THREE.BoxGeometry(22, 20, 14);
  shroudMainGeom.translate(0, 18, 0);
  const shroudMain = new THREE.Mesh(shroudMainGeom, carbonMat);
  shroudMain.castShadow = true;
  toolhead.add(shroudMain);

  // Mặt vát trước thể thao CoreXY
  const chamferFaceGeom = new THREE.CylinderGeometry(11, 8, 12, 4);
  chamferFaceGeom.rotateY(Math.PI / 4);
  chamferFaceGeom.translate(0, 18, 6);
  const chamferFace = new THREE.Mesh(chamferFaceGeom, carbonMat);
  toolhead.add(chamferFace);

  // Dải trang trí accent xanh Voron / Stealthburner
  const accentStripeGeom = new THREE.BoxGeometry(18, 2, 0.6);
  accentStripeGeom.translate(0, 24, 7.2);
  const accentStripe = new THREE.Mesh(accentStripeGeom, accentCyanMat);
  toolhead.add(accentStripe);

  // Khe tản nhiệt / Air intake vents
  for (let i = 0; i < 3; i++) {
    const ventGeom = new THREE.BoxGeometry(12, 0.8, 0.5);
    ventGeom.translate(0, 17 + i * 2.2, 7.2);
    const ventMesh = new THREE.Mesh(ventGeom, stepperMetalMat);
    toolhead.add(ventMesh);
  }

  // 3. Multi-Finned Aluminum Heatsink (Cụm lá tản nhiệt CNC đa tầng)
  for (let fin = 0; fin < 6; fin++) {
    const finGeom = new THREE.CylinderGeometry(6.2, 6.2, 0.6, 16);
    finGeom.translate(0, 11 + fin * 1.3, 0);
    const finMesh = new THREE.Mesh(finGeom, heatsinkFinsMat);
    toolhead.add(finMesh);
  }
  const heatsinkCoreGeom = new THREE.CylinderGeometry(3.5, 3.5, 9, 12);
  heatsinkCoreGeom.translate(0, 14.5, 0);
  const heatsinkCore = new THREE.Mesh(heatsinkCoreGeom, heatsinkFinsMat);
  toolhead.add(heatsinkCore);

  // 4. Dual 4010 Centrifugal Part Cooling Blower Ducts (2 Họng gió tản nhiệt hướng mũi kim)
  [-1, 1].forEach((dir) => {
    // Thân quạt ốc sên sò blower
    const fanBodyGeom = new THREE.CylinderGeometry(5.0, 5.0, 3.5, 12);
    fanBodyGeom.rotateZ(Math.PI / 2);
    fanBodyGeom.translate(dir * 11, 17, 0);
    const fanBody = new THREE.Mesh(fanBodyGeom, carbonMat);
    toolhead.add(fanBody);

    // Vành hút gió tròn
    const intakeGeom = new THREE.RingGeometry(1.5, 4.0, 12);
    intakeGeom.rotateY((dir * Math.PI) / 2);
    intakeGeom.translate(dir * 12.8, 17, 0);
    const intakeMesh = new THREE.Mesh(intakeGeom, accentCyanMat);
    toolhead.add(intakeMesh);

    // Họng xả gió thu hẹp hướng chính xác vào đầu kim phun (40 độ)
    const ductNozzleGeom = new THREE.CylinderGeometry(1.2, 2.6, 9, 8);
    ductNozzleGeom.rotateZ(-dir * (Math.PI / 4.2));
    ductNozzleGeom.translate(dir * 6.8, 8.2, 1.5);
    const ductNozzle = new THREE.Mesh(ductNozzleGeom, accentCyanMat);
    toolhead.add(ductNozzle);
  });

  // 5. High-Flow Volcano Heater Block & Silicone Boot (Cục sinh nhiệt bọc silicon)
  const heatblockGeom = new THREE.BoxGeometry(9, 6, 9);
  heatblockGeom.translate(0, 5.0, 0);
  const heatblockMesh = new THREE.Mesh(heatblockGeom, siliconeSockMat);
  toolhead.add(heatblockMesh);

  // Dây cáp cảm biến nhiệt độ & thanh nhiệt
  const wireGeom = new THREE.CylinderGeometry(0.5, 0.5, 6, 6);
  wireGeom.rotateZ(Math.PI / 3);
  wireGeom.translate(4.5, 6.5, -2);
  const wireMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 });
  const wireMesh = new THREE.Mesh(wireGeom, wireMat);
  toolhead.add(wireMesh);

  // 6. Precision CNC Brass Volcano Nozzle (Kim phun đồng vàng CNC)
  // Cổ lục giác vặn đầu in (Hex Nut Collar)
  const hexNutGeom = new THREE.CylinderGeometry(2.4, 2.4, 2.0, 6);
  hexNutGeom.translate(0, 2.4, 0);
  const hexNutMesh = new THREE.Mesh(hexNutGeom, brassNozzleMat);
  toolhead.add(hexNutMesh);

  // Mũi kim vát nón nhọn (Conical Tip)
  const tipGeom = new THREE.ConeGeometry(1.6, 2.4, 16);
  tipGeom.rotateX(Math.PI);
  tipGeom.translate(0, 0.9, 0);
  const tipMesh = new THREE.Mesh(tipGeom, brassNozzleMat);
  toolhead.add(tipMesh);

  // Giọt nhựa nóng chảy ngay miệng kim (Molten Bead)
  const moltenGeom = new THREE.SphereGeometry(0.55, 8, 8);
  moltenGeom.translate(0, 0.12, 0);
  const moltenMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  const moltenDot = new THREE.Mesh(moltenGeom, moltenMat);
  moltenDot.name = 'molten_dot';
  toolhead.add(moltenDot);

  // 7. Top Direct-Drive NEMA 14 Extruder Stepper Motor (Động cơ đùn nhựa trực tiếp trên nóc)
  const motorGeom = new THREE.CylinderGeometry(6.5, 6.5, 8, 16);
  motorGeom.translate(0, 31, 0);
  const motorMesh = new THREE.Mesh(motorGeom, stepperMetalMat);
  toolhead.add(motorMesh);

  // Đĩa nhôm CNC sau motor
  const motorPlateGeom = new THREE.BoxGeometry(13, 1.2, 13);
  motorPlateGeom.translate(0, 35.6, 0);
  const motorPlate = new THREE.Mesh(motorPlateGeom, chromeSilverMat);
  toolhead.add(motorPlate);

  // Bánh răng đùn nhựa knurled gear bằng đồng
  const gearGeom = new THREE.CylinderGeometry(3.0, 3.0, 3.5, 12);
  gearGeom.translate(0, 26, 0);
  const gearMesh = new THREE.Mesh(gearGeom, brassNozzleMat);
  toolhead.add(gearMesh);

  // 8. PTFE Bowden Fitting & Braided Cable Umbilical (Đầu nối khí nén & Dây cáp bọc lưới)
  const couplerGeom = new THREE.CylinderGeometry(2.2, 2.0, 3.0, 8);
  couplerGeom.translate(0, 37.5, 0);
  const couplerMesh = new THREE.Mesh(couplerGeom, chromeSilverMat);
  toolhead.add(couplerMesh);

  // Ống dẫn nhựa Teflon PTFE uốn lượn
  const ptfeGeom = new THREE.CylinderGeometry(1.4, 1.4, 18, 10);
  ptfeGeom.rotateZ(Math.PI / 16);
  ptfeGeom.translate(1.0, 46, -1.5);
  const ptfeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.8,
    roughness: 0.15,
  });
  const ptfeMesh = new THREE.Mesh(ptfeGeom, ptfeMat);
  toolhead.add(ptfeMesh);

  // Cáp bọc lưới đen Umbilical
  const umbilicalGeom = new THREE.CylinderGeometry(2.0, 2.0, 16, 10);
  umbilicalGeom.rotateZ(-Math.PI / 12);
  umbilicalGeom.translate(-2.0, 45, -3.5);
  const umbilicalMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 });
  const umbilicalMesh = new THREE.Mesh(umbilicalGeom, umbilicalMat);
  toolhead.add(umbilicalMesh);

  // 9. Voron-Style Status RGB LED Light Bar (Đèn LED định vị trạng thái)
  const ledBarGeom = new THREE.BoxGeometry(10, 1.2, 1.0);
  ledBarGeom.translate(0, 14, 7.3);
  const ledBarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.8,
  });
  const ledBarMesh = new THREE.Mesh(ledBarGeom, ledBarMat);
  ledBarMesh.name = 'status_led_bar';
  toolhead.add(ledBarMesh);

  // Vòng LED Halo chiếu sáng bàn in
  const ringGeom = new THREE.TorusGeometry(7.0, 0.7, 8, 20);
  ringGeom.rotateX(Math.PI / 2);
  ringGeom.translate(0, 8.5, 0);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.4,
  });
  const ringMesh = new THREE.Mesh(ringGeom, ringMat);
  ringMesh.name = 'led_ring';
  toolhead.add(ringMesh);

  // 10. Đèn chiếu rọi tập trung xuống vết in
  const nozzleSpot = new THREE.SpotLight(0xffffff, 3.2);
  nozzleSpot.position.set(0, 12, 0);
  nozzleSpot.angle = Math.PI / 5;
  nozzleSpot.penumbra = 0.4;
  nozzleSpot.decay = 2;
  nozzleSpot.distance = 120;
  nozzleSpot.target = toolhead;
  toolhead.add(nozzleSpot);

  return toolhead;
}

/**
 * Cập nhật cấu trúc Support chuẩn OrcaSlicer C++ TreeSupport3D / Bambu G-code và Vành Brim
 * Tuyệt đối không bao giờ dựng cọc trụ JS giả đâm xuyên mô hình!
 */
function updateSupportStructures(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  profile: ISimulationProfile,
  visible: boolean,
  modelIdentifier?: string,
  modelPath?: string,
  clippingPlane?: THREE.Plane,
  readyOrcaBundle?: IOrcaWasmSliceBundle | null,
  isSameGeometry: boolean = false,
  supportHostParent?: THREE.Object3D
): THREE.Group | null {
  const supHost = supportHostParent || parent;
  const disposeSupportGroup = (grp: THREE.Object3D, host: THREE.Object3D = parent) => {
    host.remove(grp);
    grp.traverse((child) => {
      if (
        child instanceof THREE.Mesh ||
        child instanceof THREE.Line ||
        child instanceof THREE.LineSegments
      ) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    });
  };

  const existingBrim = parent.getObjectByName('brim_skirt_mesh');
  if (existingBrim) disposeSupportGroup(existingBrim, parent);

  const existingRaft = parent.getObjectByName('raft_platform_mesh');
  if (existingRaft) disposeSupportGroup(existingRaft, parent);

  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox || new THREE.Box3();
  const dimX = bbox.max.x - bbox.min.x;
  const dimZ = bbox.max.z - bbox.min.z;
  const centerX = (bbox.max.x + bbox.min.x) / 2;
  const centerZ = (bbox.max.z + bbox.min.z) / 2;

  // 1. Vành bám bàn in Brim (Hỗ trợ Outer, Inner, Outer+Inner và Mouse-Ears 4 góc)
  if (profile.brimEnabled && (profile.brimType || 'outer_only') !== 'none') {
    const brimGroup = new THREE.Group();
    brimGroup.name = 'brim_skirt_mesh';
    const brimW = Math.max(1.5, profile.brimWidthMm || 5);
    const brimType = profile.brimType || 'outer_only';

    const brimMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.68,
    });

    if (brimType === 'mouse_ears') {
      const corners = [
        [bbox.min.x + 2, bbox.min.z + 2],
        [bbox.max.x - 2, bbox.min.z + 2],
        [bbox.min.x + 2, bbox.max.z - 2],
        [bbox.max.x - 2, bbox.max.z - 2],
      ];
      corners.forEach(([ex, ez]) => {
        const earGeom = new THREE.CircleGeometry(brimW * 1.35, 24);
        earGeom.rotateX(-Math.PI / 2);
        earGeom.translate(ex, 0.12, ez);
        brimGroup.add(new THREE.Mesh(earGeom, brimMat));
      });
    } else {
      const baseR = Math.max(dimX, dimZ) / 2;
      const innerR =
        brimType === 'inner_only'
          ? Math.max(1, baseR - brimW)
          : brimType === 'outer_and_inner'
          ? Math.max(1, baseR - brimW * 0.6)
          : baseR;
      const outerR = brimType === 'inner_only' ? baseR : baseR + brimW;

      const brimGeom = new THREE.RingGeometry(innerR, outerR, 56);
      brimGeom.rotateX(-Math.PI / 2);
      brimGeom.translate(centerX, 0.1, centerZ);
      brimGroup.add(new THREE.Mesh(brimGeom, brimMat));
    }

    parent.add(brimGroup);
  }

  // 1.5 Đế lót Raft đa lớp (Raft Platform)
  if ((profile.raftLayers || 0) > 0) {
    const raftGroup = new THREE.Group();
    raftGroup.name = 'raft_platform_mesh';
    const raftH = (profile.raftLayers || 1) * 0.28;
    const raftW = dimX + 10;
    const raftD = dimZ + 10;
    const raftGeom = new THREE.BoxGeometry(raftW, raftH, raftD);
    raftGeom.translate(centerX, raftH / 2, centerZ);
    const raftMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      roughness: 0.45,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    });
    raftGroup.add(new THREE.Mesh(raftGeom, raftMat));
    parent.add(raftGroup);
  }

  const applyClipPlane = (root: THREE.Object3D) => {
    if (!clippingPlane) return;
    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
        const obj = child as THREE.Mesh | THREE.LineSegments;
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => (m.clippingPlanes = [clippingPlane]));
        } else if (obj.material) {
          obj.material.clippingPlanes = [clippingPlane];
        }
      }
    });
  };

  const existingSupport = (supHost.getObjectByName('support_structures_group') ||
    supHost.getObjectByName('bambu_tree_support_group') ||
    parent.getObjectByName('support_structures_group')) as THREE.Group | undefined;

  if (profile.supportMode === 'none') {
    if (existingSupport) disposeSupportGroup(existingSupport, existingSupport.parent || supHost);
    return null;
  }

  const pathStr = String(modelPath || '');
  const isExplicitBambuGcode =
    pathStr.startsWith('bambu-gcode-') || pathStr.startsWith('bambu-native-');

  if (isExplicitBambuGcode) {
    if (existingSupport) disposeSupportGroup(existingSupport, existingSupport.parent || parent);
    const supportGroup = new THREE.Group();
    supportGroup.name = 'support_structures_group';
    supportGroup.visible = visible;
    parent.add(supportGroup);

    const cachedNative = getCachedNativeSupport(modelIdentifier, pathStr);
    if (cachedNative && cachedNative.segments && cachedNative.segments.length > 0) {
      const nativeMesh = buildNativeSupportMesh(cachedNative);
      nativeMesh.name = 'native_bambu_toolpaths';
      applyClipPlane(nativeMesh);
      supportGroup.add(nativeMesh);
    }
    return supportGroup;
  }

  // Nếu cùng một mô hình và đã có lưới Orca C++ Tree Support -> giữ nguyên không nhấp nháy!
  if (isSameGeometry && existingSupport && existingSupport.getObjectByName('orca_cpp_tree_support')) {
    existingSupport.visible = visible;
    applyClipPlane(existingSupport);
    return existingSupport;
  }

  if (existingSupport) {
    disposeSupportGroup(existingSupport, existingSupport.parent || supHost);
  }

  const supportGroup = new THREE.Group();
  supportGroup.name = 'support_structures_group';
  supportGroup.visible = visible;
  supHost.add(supportGroup);

  if (readyOrcaBundle && readyOrcaBundle.supportData.segments.length > 0) {
    const orcaTreeMesh = buildNativeSupportMesh(readyOrcaBundle.supportData);
    orcaTreeMesh.name = 'orca_cpp_tree_support';
    applyClipPlane(orcaTreeMesh);
    supportGroup.add(orcaTreeMesh);
  }

  return supportGroup;
}
