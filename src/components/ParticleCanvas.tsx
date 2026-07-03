import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import SceneStage from './SceneStage'
import ParticleSystem from '../features/particles/ParticleSystem'
import type { Landmark } from '../types/mediapipe'
import type { InteractionMode } from '../types/interaction'

interface ParticleCanvasProps {
  handDetected: boolean
  rawLandmarksRef: React.RefObject<Landmark[]>
  interactionMode: InteractionMode
  effectsEnabled: boolean
}

export default function ParticleCanvas({
  handDetected,
  rawLandmarksRef,
  interactionMode,
  effectsEnabled,
}: ParticleCanvasProps) {
  return (
    <div className="w-full h-full min-h-screen bg-neutral-950 relative overflow-hidden">
      <Canvas
        camera={{ position: [0, 0, 7], fov: 60 }}
        gl={{ antialias: true, alpha: false }}
        className="w-full h-full"
      >
        <color attach="background" args={['#050505']} />
        
        <SceneStage />
        
        <ParticleSystem
          handDetected={handDetected}
          rawLandmarksRef={rawLandmarksRef}
          interactionMode={interactionMode}
          effectsEnabled={effectsEnabled}
        />

        {/* Lock camera perspective by disabling all user orbit/pan/zoom actions */}
        <OrbitControls makeDefault enableRotate={false} enableZoom={false} enablePan={false} />

        <EffectComposer>
          <Bloom
            intensity={0.45}
            luminanceThreshold={0.6}
            luminanceSmoothing={0.3}
            mipmapBlur
          />
        </EffectComposer>
      </Canvas>
    </div>
  )
}
