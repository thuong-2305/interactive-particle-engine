import { useRef } from 'react'
import * as THREE from 'three'

export default function SceneStage() {
  const dirLightRef = useRef<THREE.DirectionalLight>(null)

  return (
    <>
      <ambientLight intensity={0.08} color="#050505" />

      <directionalLight
        ref={dirLightRef}
        position={[5, 8, 5]}
        intensity={0.45}
        color="#2dd4bf"
      />
    </>
  )
}
