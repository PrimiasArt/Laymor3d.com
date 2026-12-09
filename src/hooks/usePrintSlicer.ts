import { useState, useMemo, useCallback, useEffect } from 'react';
import * as THREE from 'three';
import { IPrinterProfile, ISupportConfig, IPrintEstimation } from '@/backend/domain/slicing';
import { STANDARD_PRINTER_PROFILES } from '@/backend/services/slicing/PrinterProfileService';
import { printSimulationEngine } from '@/backend/services/slicing/PrintSimulationEngine';
import { SAMPLE_PRINT_MODELS, SampleModelId, ISamplePrintModel } from '@/backend/domain/sample-models';
import { CustomModelLoader, ILoadedCustomModel } from '@/components/viewer/CustomModelLoader';

export function usePrintSlicer() {
  const printers = STANDARD_PRINTER_PROFILES;
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('bambu-x1c-p1s');

  const selectedPrinter = useMemo(() => {
    return printers.find(p => p.id === selectedPrinterId) || printers[0];
  }, [printers, selectedPrinterId]);

  // Model in mẫu mặc định (3D Benchy huyền thoại)
  const [selectedModelId, setSelectedModelId] = useState<SampleModelId>('benchy');

  // Custom 3D Model được tải lên từ máy tính
  const [customModel, setCustomModel] = useState<ILoadedCustomModel | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Kích thước thực tế mô hình (mm) - Khởi tạo theo 3D Benchy (60 x 31 x 48 mm)
  const [baseDimensionsMm, setBaseDimensionsMm] = useState({ x: 60, y: 31, z: 48 });
  const [dimensionsMm, setDimensionsMm] = useState({ x: 60, y: 31, z: 48 });
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [isUniformScale, setIsUniformScale] = useState<boolean>(true);

  // Cấu hình Support
  const [supportConfig, setSupportConfig] = useState<ISupportConfig>({
    enabled: true,
    type: 'tree',
    overhangThresholdDegrees: 50,
    supportDensityPercent: 15,
    interfaceLayers: 3,
  });

  // Layer Height (mm)
  const [layerHeightMm, setLayerHeightMm] = useState<number>(0.20);

  // Tính toán thông số in và kiểm tra khổ in
  const estimation: IPrintEstimation = useMemo(() => {
    const scaleFactorVol = Math.pow(scalePercent / 100, 3);
    const scaledTrueVol = customModel ? customModel.volumeCm3 * scaleFactorVol : undefined;
    return printSimulationEngine.calculateEstimation(
      selectedPrinter,
      dimensionsMm,
      supportConfig,
      layerHeightMm,
      scaledTrueVol,
      customModel?.geometryFingerprint
    );
  }, [selectedPrinter, dimensionsMm, supportConfig, layerHeightMm, customModel, scalePercent]);

  // Trạng thái mô phỏng in 3D (Simulation)
  const [currentLayer, setCurrentLayer] = useState<number>(estimation.totalLayers);
  const [isPlayingSimulation, setIsPlayingSimulation] = useState<boolean>(false);

  // Đồng bộ lại currentLayer khi totalLayers thay đổi
  useEffect(() => {
    setCurrentLayer(estimation.totalLayers);
  }, [estimation.totalLayers]);

  // Vòng lặp mô phỏng in (Layer by Layer animation)
  useEffect(() => {
    if (!isPlayingSimulation) return;

    const interval = setInterval(() => {
      setCurrentLayer(prev => {
        if (prev >= estimation.totalLayers) {
          setIsPlayingSimulation(false);
          return estimation.totalLayers;
        }
        return prev + 1;
      });
    }, 35);

    return () => clearInterval(interval);
  }, [isPlayingSimulation, estimation.totalLayers]);

  // Actions
  const setPrinter = useCallback((id: string) => {
    setSelectedPrinterId(id);
  }, []);

  const loadSampleModel = useCallback((model: ISamplePrintModel) => {
    setCustomModel(null);
    setSelectedModelId(model.id);
    setBaseDimensionsMm(model.defaultDimensionsMm);
    setDimensionsMm(model.defaultDimensionsMm);
    setScalePercent(100);
    setSupportConfig(prev => ({
      ...prev,
      enabled: model.recommendedSupport !== 'none',
      type: model.recommendedSupport === 'none' ? 'tree' : model.recommendedSupport,
    }));
  }, []);

  const loadCustomFile = useCallback(async (file: File, materialColor = '#6366f1') => {
    setIsLoadingFile(true);
    setFileError(null);
    try {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(materialColor),
        roughness: 0.35,
        metalness: 0.15,
        side: THREE.DoubleSide,
      });

      const loaded = await CustomModelLoader.loadFromFile(file, mat);
      setCustomModel(loaded);
      setSelectedModelId('custom');
      setBaseDimensionsMm(loaded.dimensionsMm);
      setDimensionsMm(loaded.dimensionsMm);
      setScalePercent(100);
      setSupportConfig(prev => ({
        ...prev,
        enabled: true,
        type: 'tree',
      }));
      return loaded;
    } catch (err: any) {
      console.error('Lỗi khi nạp file 3D:', err);
      let userMsg = err.message || 'Không thể đọc file 3D';
      if (userMsg.includes('ThreeMFLoader') || userMsg.includes('relationship') || userMsg.includes('rels') || userMsg.includes('3MF')) {
        userMsg = 'File 3MF không đúng cấu trúc chuẩn hoặc bị lỗi giải nén. Hãy thử xuất lại file dưới dạng .STL tiêu chuẩn hoặc .3MF từ Bambu Studio / OrcaSlicer.';
      } else if (userMsg.includes('STLLoader') || userMsg.includes('STL')) {
        userMsg = 'File STL bị lỗi cấu trúc dữ liệu lưới in. Vui lòng kiểm tra lại file thiết kế.';
      }
      setFileError(userMsg);
      return null;
    } finally {
      setIsLoadingFile(false);
    }
  }, []);

  const loadCustomUrl = useCallback(async (url: string, fileName = 'FalAI_Trellis_Model.glb', materialColor = '#6366f1') => {
    setIsLoadingFile(true);
    setFileError(null);
    try {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(materialColor),
        roughness: 0.35,
        metalness: 0.15,
        side: THREE.DoubleSide,
      });

      const loaded = await CustomModelLoader.loadFromUrl(url, fileName, mat);
      setCustomModel(loaded);
      setSelectedModelId('custom');
      setBaseDimensionsMm(loaded.dimensionsMm);
      setDimensionsMm(loaded.dimensionsMm);
      setScalePercent(100);
      setSupportConfig(prev => ({
        ...prev,
        enabled: true,
        type: 'tree',
      }));
      return loaded;
    } catch (err: any) {
      console.error('Lỗi khi nạp mô hình AI từ URL:', err);
      setFileError(err.message || 'Không thể tải mô hình 3D từ AI');
      return null;
    } finally {
      setIsLoadingFile(false);
    }
  }, []);

  const clearFileError = useCallback(() => {
    setFileError(null);
  }, []);

  // Tự động ẩn thông báo lỗi sau 8 giây
  useEffect(() => {
    if (!fileError) return;
    const timer = setTimeout(() => {
      setFileError(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [fileError]);

  const clearCustomModel = useCallback(() => {
    setCustomModel(null);
    setSelectedModelId('benchy');
    setBaseDimensionsMm({ x: 60, y: 31, z: 48 });
    setDimensionsMm({ x: 60, y: 31, z: 48 });
    setScalePercent(100);
  }, []);

  const updateDimension = useCallback((axis: 'x' | 'y' | 'z', valueMm: number) => {
    if (!Number.isFinite(valueMm) || valueMm <= 0) return;
    const val = Math.max(5, Math.min(1000, valueMm));
    if (isUniformScale) {
      const baseAxis = Math.max(1, baseDimensionsMm[axis]);
      const ratio = Math.max(0.1, Math.min(5.0, val / baseAxis));
      const nextPercent = Math.max(10, Math.min(500, Math.round(ratio * 100)));
      setScalePercent(nextPercent);
      setDimensionsMm({
        x: Math.max(1, Math.round(baseDimensionsMm.x * ratio)),
        y: Math.max(1, Math.round(baseDimensionsMm.y * ratio)),
        z: Math.max(1, Math.round(baseDimensionsMm.z * ratio)),
      });
    } else {
      const rounded = Math.round(val);
      setDimensionsMm(prev => ({ ...prev, [axis]: rounded }));
      setBaseDimensionsMm(prev => ({
        ...prev,
        [axis]: Math.max(1, rounded / Math.max(0.1, scalePercent / 100)),
      }));
    }
  }, [isUniformScale, baseDimensionsMm, scalePercent]);

  const updateScale = useCallback((percent: number) => {
    if (!Number.isFinite(percent)) return;
    const clamped = Math.max(10, Math.min(500, Math.round(percent)));
    const factor = clamped / 100;
    setScalePercent(clamped);
    setDimensionsMm({
      x: Math.max(1, Math.round(baseDimensionsMm.x * factor)),
      y: Math.max(1, Math.round(baseDimensionsMm.y * factor)),
      z: Math.max(1, Math.round(baseDimensionsMm.z * factor)),
    });
  }, [baseDimensionsMm]);

  const updateSupport = useCallback((patch: Partial<ISupportConfig>) => {
    setSupportConfig(prev => ({ ...prev, ...patch }));
  }, []);

  const playSimulation = useCallback(() => {
    if (currentLayer >= estimation.totalLayers) {
      setCurrentLayer(1);
    }
    setIsPlayingSimulation(true);
  }, [currentLayer, estimation.totalLayers]);

  const pauseSimulation = useCallback(() => {
    setIsPlayingSimulation(false);
  }, []);

  const resetSimulation = useCallback(() => {
    setIsPlayingSimulation(false);
    setCurrentLayer(estimation.totalLayers);
  }, [estimation.totalLayers]);

  const seekLayer = useCallback((layer: number) => {
    setCurrentLayer(Math.max(1, Math.min(estimation.totalLayers, layer)));
  }, [estimation.totalLayers]);

  return {
    printers,
    selectedPrinter,
    setPrinter,
    sampleModels: SAMPLE_PRINT_MODELS,
    selectedModelId,
    loadSampleModel,
    customModel,
    isLoadingFile,
    fileError,
    clearFileError,
    loadCustomFile,
    loadCustomUrl,
    clearCustomModel,
    dimensionsMm,
    updateDimension,
    scalePercent,
    updateScale,
    isUniformScale,
    setIsUniformScale,
    supportConfig,
    updateSupport,
    layerHeightMm,
    setLayerHeightMm,
    estimation,
    currentLayer,
    simulationProgressPercent: Math.round((currentLayer / (estimation.totalLayers || 1)) * 100),
    isPlayingSimulation,
    playSimulation,
    pauseSimulation,
    resetSimulation,
    seekLayer,
  };
}
