import { useCallback, useRef, useState } from 'react';
import {
  Play,
  RotateCw,
  DoorOpen,
  Ruler,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Camera,
} from 'lucide-react';
import {
  LabSimulationCanvas,
  LabSimulationHandle,
  SimulationStats,
  CameraPreset,
} from './scene/LabSimulationCanvas';

export default function App() {
  const simRef = useRef<LabSimulationHandle>(null);

  const [woodOnEdge, setWoodOnEdge] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [activeCam, setActiveCam] = useState<CameraPreset>('default');

  const [stats, setStats] = useState<SimulationStats>({
    woodDistCm: 0,
    carDistCm: 0,
    woodSpeedCmS: 0,
    carSpeedCmS: 0,
    pullBackPercent: 0,
    isPullingBack: false,
    isAnimating: false,
  });

  const handleStatsChange = useCallback((next: SimulationStats) => {
    setStats((prev) => {
      if (
        prev.woodDistCm === next.woodDistCm &&
        prev.carDistCm === next.carDistCm &&
        prev.pullBackPercent === next.pullBackPercent &&
        prev.isPullingBack === next.isPullingBack &&
        prev.isAnimating === next.isAnimating
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const handlePushBoth = () => {
    simRef.current?.pushBoth();
  };

  const handleReset = () => {
    setWoodOnEdge(false);
    setDoorsOpen(false);
    setActiveCam('default');
    simRef.current?.resetAll();
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    setActiveCam(preset);
    simRef.current?.setCameraPreset(preset);
  };

  const contactArea = woodOnEdge ? 36 : 72;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#edf1f5] text-slate-900">
      {/* Full-viewport 3D PBR Simulation Canvas */}
      <LabSimulationCanvas
        ref={simRef}
        woodOnEdge={woodOnEdge}
        doorsOpen={doorsOpen}
        showDimensions={showDimensions}
        onStatsChange={handleStatsChange}
      />

      {/* Minimal Top-Left Title & Unboxed Live Comparison Readout */}
      <header className="pointer-events-none fixed top-4 left-5 z-20 max-w-[min(92vw,760px)]">
        <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
          Mô Phỏng Thí Nghiệm 3D · Tỷ lệ 1 cm
        </h1>
        <p className="mt-0.5 text-xs text-slate-600">
          Xoay, thu phóng tự do · Kéo lùi xe Rolls-Royce 1:20 trên mặt bàn rồi thả để chạy cót
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-700 bg-white/85 border border-slate-300/80 rounded-lg px-3 py-1.5 shadow-sm">
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-xs bg-amber-600" aria-hidden="true" />
            <span className="font-sans font-medium text-slate-800">Khối gỗ (12×6×3 cm):</span>
            <span className="font-semibold text-amber-900">{stats.woodDistCm.toFixed(1)} cm</span>
            <span className="text-slate-400">·</span>
            <span className="font-sans text-slate-600">S = {contactArea} cm²</span>
          </div>

          <span className="hidden sm:inline text-slate-300">|</span>

          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-xs bg-slate-900" aria-hidden="true" />
            <span className="font-sans font-medium text-slate-800">
              Rolls-Royce 1:20 (27×10×8 cm · ~700 g):
            </span>
            <span className="font-semibold text-slate-900">{stats.carDistCm.toFixed(1)} cm</span>
            {stats.isPullingBack && (
              <>
                <span className="text-slate-400">·</span>
                <span className="font-sans font-semibold text-amber-700">
                  Cót {stats.pullBackPercent}%
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Collapsible Floating Bottom Pill Bar */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center transition-transform duration-200 ease-out max-w-[96vw] ${
          hudCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={() => setHudCollapsed((v) => !v)}
          aria-label={hudCollapsed ? 'Mở thanh điều khiển' : 'Thu gọn thanh điều khiển'}
          className="mb-1.5 px-3 py-0.5 rounded-full bg-slate-900/90 text-slate-200 hover:text-white border border-white/15 text-[11px] font-medium flex items-center gap-1 shadow-md cursor-pointer whitespace-nowrap shrink-0"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Điều khiển</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Thu gọn</span>
            </>
          )}
        </button>

        {/* Main Floating Pill Control Bar */}
        <nav
          aria-label="Thanh điều khiển thí nghiệm"
          className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 p-1.5 rounded-2xl sm:rounded-full bg-slate-900/95 border border-white/15 shadow-xl text-slate-100"
        >
          {/* 1. Push Both Objects */}
          <button
            type="button"
            onClick={handlePushBoth}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Đẩy thử 2 vật</span>
          </button>

          <div className="hidden sm:block w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />

          {/* 2. Rotate Wood Block Contact Face */}
          <button
            type="button"
            onClick={() => setWoodOnEdge((v) => !v)}
            aria-pressed={woodOnEdge}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              woodOnEdge
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                : 'bg-white/8 hover:bg-white/14 text-slate-100 border border-transparent'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Xoay mặt khối gỗ ({woodOnEdge ? '36 cm²' : '72 cm²'})</span>
          </button>

          {/* 3. Open / Close Coach Doors */}
          <button
            type="button"
            onClick={() => setDoorsOpen((v) => !v)}
            aria-pressed={doorsOpen}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              doorsOpen
                ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                : 'bg-white/8 hover:bg-white/14 text-slate-100 border border-transparent'
            }`}
          >
            <DoorOpen className="w-3.5 h-3.5" />
            <span>{doorsOpen ? 'Đóng 4 cửa xe' : 'Mở 4 cửa xe'}</span>
          </button>

          {/* 4. Toggle Dimensions */}
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            aria-pressed={showDimensions}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showDimensions
                ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                : 'bg-white/8 hover:bg-white/14 text-slate-100 border border-transparent'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>{showDimensions ? 'Ẩn kích thước' : 'Hiện kích thước'}</span>
          </button>

          {/* Camera quick views */}
          <div className="hidden md:flex items-center gap-1 bg-white/6 rounded-full p-0.5 border border-white/10">
            <Camera className="w-3.5 h-3.5 text-slate-400 ml-2 mr-0.5 shrink-0" />
            {(
              [
                ['default', '3/4'],
                ['top', 'Trên'],
                ['side', 'Ngang'],
              ] as [CameraPreset, string][]
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleCameraPreset(preset)}
                className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCam === preset
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="hidden sm:block w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />

          {/* 6. Reset */}
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/18 text-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
