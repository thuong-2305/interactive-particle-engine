import { useState, useEffect } from 'react'
import { Leva } from 'leva'
import ParticleCanvas from '../components/ParticleCanvas'
import ControlPanel from '../components/ControlPanel'
import { useHandTracking } from '../hooks/useHandTracking'
import type { InteractionMode } from '../types/interaction'

export default function App() {
  const { handDetected, gesture, rawLandmarksRef } = useHandTracking()
  const [fps, setFps] = useState(60)
  const [errors, setErrors] = useState<string[]>([])
  const interactionMode: InteractionMode = 'auto'
  const effectsEnabled = true

  // Capture console.error and window errors for visual debugging
  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      setErrors((prev) => [...prev, `[Window Error] ${event.message}`])
    }
    const handleRejection = (event: PromiseRejectionEvent) => {
      setErrors((prev) => [...prev, `[Promise Rejection] ${event.reason}`])
    }

    const originalConsoleError = console.error
    console.error = (...args: any[]) => {
      const msg = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : String(arg)).join(' ')
      setErrors((prev) => [...prev, `[Console Error] ${msg}`])
      originalConsoleError.apply(console, args)
    }

    window.addEventListener('error', handleWindowError)
    window.addEventListener('unhandledrejection', handleRejection)

    return () => {
      window.removeEventListener('error', handleWindowError)
      window.removeEventListener('unhandledrejection', handleRejection)
      console.error = originalConsoleError
    }
  }, [])

  // Simple clean CPU-based FPS counter for UI overlay
  useEffect(() => {
    let lastTime = performance.now()
    let frameCount = 0
    let animationFrameId: number

    const tick = () => {
      frameCount++
      const now = performance.now()
      if (now >= lastTime + 1000) {
        setFps(Math.round((frameCount * 1000) / (now - lastTime)))
        frameCount = 0
        lastTime = now
      }
      animationFrameId = requestAnimationFrame(tick)
    }

    animationFrameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animationFrameId)
  }, [])

  return (
    <main className="w-screen h-screen relative bg-neutral-950 text-white overflow-hidden select-none">
      {/* Customize Leva panel theme for premium styling and hide it */}
      <Leva
        hidden={true}
        collapsed={false}
        flat={false}
        oneLineLabels={true}
        theme={{
          colors: {
            elevation1: '#171717', // neutral-900
            elevation2: '#0a0a0a', // neutral-950
            elevation3: '#262626', // neutral-800
            accent1: '#22c55e', // green-500
            accent2: '#16a34a', // green-600
            accent3: '#15803d', // green-700
            highlight1: '#ffffff',
            highlight2: '#a3a3a3',
            highlight3: '#737373',
            vivid1: '#f59e0b', // amber-500
          },
          sizes: {
            rootWidth: '280px',
            controlWidth: '140px',
          },
          fontSizes: {
            root: '11px',
          },
        }}
      />

      {/* Header overlay */}
      <div className="absolute top-6 left-6 z-10 pointer-events-none">
        <h1 className="text-xl font-extrabold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400">
          GPGPU PARTICLE SYSTEM
        </h1>
        <p className="text-[9px] text-neutral-500 mt-0.5 uppercase tracking-widest">
          Hand Tracking & GPU Simulation
        </p>
      </div>

      {/* Main 3D Canvas */}
      <ParticleCanvas
        handDetected={handDetected}
        rawLandmarksRef={rawLandmarksRef}
        interactionMode={interactionMode}
        effectsEnabled={effectsEnabled}
      />

      {/* Control overlay */}
      <ControlPanel
        handDetected={handDetected}
        fps={fps}
        gesture={gesture}
      />

      {/* Errors overlay for diagnostic view */}
      {errors.length > 0 && (
        <div className="absolute bottom-6 left-6 max-w-lg max-h-40 overflow-y-auto bg-red-950/80 backdrop-blur-md border border-red-500/40 rounded-lg p-3 z-30 pointer-events-auto select-text">
          <div className="text-xs font-bold text-red-400 mb-1 flex justify-between items-center">
            <span>[DIAGNOSTICS] {errors.length} errors caught</span>
            <button onClick={() => setErrors([])} className="hover:underline text-[10px] cursor-pointer">Clear</button>
          </div>
          <div className="flex flex-col gap-1 font-mono text-[9px] text-red-300">
            {errors.map((err, i) => (
              <div key={i} className="border-b border-red-900/30 pb-1 last:border-0">{err}</div>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}
