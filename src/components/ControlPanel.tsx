interface ControlPanelProps {
  handDetected: boolean
  fps: number
  gesture: string
}

export default function ControlPanel({ handDetected, fps, gesture }: ControlPanelProps) {
  return (
    <div className="absolute inset-0 pointer-events-none z-20 p-4 sm:p-6 select-none">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 bg-black/45 backdrop-blur-sm border border-white/10 rounded-lg px-3 py-2 flex items-center gap-3">
        <div className="min-w-14">
          <div className="text-[9px] text-neutral-500 uppercase tracking-widest">FPS</div>
          <div className="font-mono text-base font-bold text-emerald-300 leading-none">{fps}</div>
        </div>

        <div className="w-px h-8 bg-white/10" />

        <div className="min-w-28">
          <div className="text-[9px] text-neutral-500 uppercase tracking-widest">Tracking</div>
          <div className={`text-xs font-bold transition-colors ${handDetected ? 'text-lime-300' : 'text-neutral-400 animate-pulse'}`}>
            {handDetected ? 'HAND DETECTED' : 'SEARCHING'}
          </div>
          <div className="text-[10px] text-neutral-600 truncate max-w-36">{gesture}</div>
        </div>
      </div>
    </div>
  )
}
