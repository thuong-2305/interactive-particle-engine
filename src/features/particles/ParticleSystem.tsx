import { useRef, useMemo, useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useControls } from 'leva'
import { GPUComputationRenderer } from 'three/examples/jsm/misc/GPUComputationRenderer.js'
import { PARTICLE_CONFIG } from '../../config/particleConfig'
import { fillPositionTexture, fillVelocityTexture } from './GPUComputation'
import { mapHandLandmarks, detectGesture } from '../../utils/coordinateMapper'
import type { Landmark } from '../../types/mediapipe'
import { INTERACTION_MODE_VALUES, type InteractionMode } from '../../types/interaction'

import positionShader from './shaders/positionShader.glsl'
import velocityShader from './shaders/velocityShader.glsl'
import vertexShader from './shaders/vertexShader.glsl'
import fragmentShader from './shaders/fragmentShader.glsl'

interface ParticleSystemProps {
  handDetected: boolean
  rawLandmarksRef: React.RefObject<Landmark[]>
  interactionMode: InteractionMode
  effectsEnabled: boolean
}

export default function ParticleSystem({
  handDetected,
  rawLandmarksRef,
  interactionMode,
  effectsEnabled,
}: ParticleSystemProps) {
  const { gl, size, camera } = useThree()
  const pointsRef = useRef<THREE.Points>(null)

  const gridSize = PARTICLE_CONFIG.gridSize
  const totalParticles = gridSize * gridSize

  // Keep track of opacity smoothly in a ref to avoid triggering React re-renders on every frame
  const opacityRef = useRef(0.0)

  // Track hand position history trail (16 points buffer)
  const handPath = useMemo(() => {
    return Array.from({ length: 16 }, () => new THREE.Vector3())
  }, [])

  // Keep track of previous hand position to compute velocity
  const prevHandPosRef = useRef(new THREE.Vector3())
  const handVelocityRef = useRef(new THREE.Vector3())

  // 1. Setup Leva controls
  const params = useControls('GPGPU Particles', {
    debugMode: { value: false },
    particleSize: { value: PARTICLE_CONFIG.defaults.particleSize, min: 2.0, max: 20.0, step: 0.5 },
    particleColor1: PARTICLE_CONFIG.defaults.particleColor1,
    particleColor2: PARTICLE_CONFIG.defaults.particleColor2,
    
    // Physics
    noiseFreq: { value: PARTICLE_CONFIG.defaults.noiseFreq, min: 0.1, max: 2.0, step: 0.05 },
    noiseSpeed: { value: PARTICLE_CONFIG.defaults.noiseSpeed, min: 0.0, max: 1.0, step: 0.05 },
    noiseStrength: { value: PARTICLE_CONFIG.defaults.noiseStrength, min: 0.0, max: 2.0, step: 0.05 },
    
    // Hand Interaction
    handRadius: { value: PARTICLE_CONFIG.defaults.handRadius, min: 0.5, max: 5.0, step: 0.1 },
    handStrength: { value: PARTICLE_CONFIG.defaults.handStrength, min: 0.5, max: 10.0, step: 0.1 },
    interactionMode: {
      value: PARTICLE_CONFIG.defaults.interactionMode,
      options: { 'Swirl/Attract': 0, 'Repel (Đẩy)': 1 }
    },
    
    // Morphing / Restoration
    morphSpeed: { value: PARTICLE_CONFIG.defaults.morphSpeed, min: 0.0, max: 4.0, step: 0.1 },
    morphStrength: { value: PARTICLE_CONFIG.defaults.morphStrength, min: 0.0, max: 2.0, step: 0.05 }
  })

  // 2. Initialize GPGPU Computations
  const { gpuCompute, positionVar, velocityVar, referenceTex } = useMemo(() => {
    const gpuCompute = new GPUComputationRenderer(gridSize, gridSize, gl)

    const posTex = gpuCompute.createTexture()
    const velTex = gpuCompute.createTexture()

    fillPositionTexture(posTex, PARTICLE_CONFIG.sphereRadius)
    fillVelocityTexture(velTex)

    const referenceTex = gpuCompute.createTexture()
    if (referenceTex.image.data && posTex.image.data) {
      referenceTex.image.data.set(posTex.image.data as any)
    }

    const positionVar = gpuCompute.addVariable('texturePosition', positionShader, posTex)
    const velocityVar = gpuCompute.addVariable('textureVelocity', velocityShader, velTex)

    gpuCompute.setVariableDependencies(positionVar, [positionVar, velocityVar])
    gpuCompute.setVariableDependencies(velocityVar, [positionVar, velocityVar])

    positionVar.material.uniforms = {
      uDeltaTime: { value: 0.016 },
      uFormationMode: { value: 0.0 },
      uTime: { value: 0.0 },
      uPalm: { value: new THREE.Vector3() }
    }

    velocityVar.material.uniforms = {
      uTime: { value: 0.0 },
      uDeltaTime: { value: 0.016 },
      uNoiseFreq: { value: PARTICLE_CONFIG.defaults.noiseFreq },
      uNoiseSpeed: { value: PARTICLE_CONFIG.defaults.noiseSpeed },
      uNoiseStrength: { value: PARTICLE_CONFIG.defaults.noiseStrength },
      uHandLandmarks: {
        value: Array.from({ length: 21 }, () => new THREE.Vector3())
      },
      uNumHands: { value: 0.0 },
      uHandRadius: { value: PARTICLE_CONFIG.defaults.handRadius },
      uHandStrength: { value: PARTICLE_CONFIG.defaults.handStrength },
      uInteractionMode: { value: PARTICLE_CONFIG.defaults.interactionMode },
      uInteractionsEnabled: { value: 1.0 },
      uFormationMode: { value: 0.0 },
      uGridSize: { value: gridSize },
      uHandPath: {
        value: Array.from({ length: 16 }, () => new THREE.Vector3())
      },
      uHandVelocity: { value: new THREE.Vector3() },
      uReferenceTex: { value: referenceTex },
      uMorphSpeed: { value: PARTICLE_CONFIG.defaults.morphSpeed },
      uMorphStrength: { value: PARTICLE_CONFIG.defaults.morphStrength }
    }

    const error = gpuCompute.init()
    if (error !== null) {
      console.error('GPUComputationRenderer init error:', error)
    }

    return { gpuCompute, positionVar, velocityVar, referenceTex }
  }, [gl, gridSize])

  // 3. Points Geometry with pixel-centered references
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array(totalParticles * 3)
    const references = new Float32Array(totalParticles * 2)

    let idx = 0
    for (let i = 0; i < gridSize; i++) {
      for (let j = 0; j < gridSize; j++) {
        references[idx * 2] = (i + 0.5) / gridSize
        references[idx * 2 + 1] = (j + 0.5) / gridSize
        idx++
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aReference', new THREE.BufferAttribute(references, 2))
    return geo
  }, [gridSize, totalParticles])

  // 4. Custom shader material to draw glowing capsule segment particles
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uPositionTex: { value: null },
        uVelocityTex: { value: null },
        uSize: { value: PARTICLE_CONFIG.defaults.particleSize },
        uOpacity: { value: 0.0 },
        uColor1: { value: new THREE.Color(PARTICLE_CONFIG.defaults.particleColor1) },
        uColor2: { value: new THREE.Color(PARTICLE_CONFIG.defaults.particleColor2) },
        uDebugMode: { value: 0.0 },
        uFormationMode: { value: 0.0 }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  }, [])

  const mappedJoints = useMemo(() => {
    return Array.from({ length: 21 }, () => new THREE.Vector3())
  }, [])

  // 5. GPGPU render loop
  useFrame((_state, delta) => {
    const time = _state.clock.elapsedTime
    const dt = Math.min(delta, 0.05)

    // Smoothly fade in/out particles based on hand presence
    // Actually, we want particles to be always visible! But wait: "Trạng thái mặc định: Vòng tròn giống video. Particle quay liên tục."
    // So particles should always be visible (opacity = 1.0), regardless of hand presence.
    // Let's set opacity to always 1.0!
    opacityRef.current = THREE.MathUtils.lerp(opacityRef.current, 1.0, 0.05)

    if (pointsRef.current) {
      pointsRef.current.visible = opacityRef.current > 0.005
    }

    let activeHands = 0
    let formationMode = 0.0
    if (handDetected && rawLandmarksRef.current && rawLandmarksRef.current.length > 0) {
      const aspect = size.width / size.height
      mapHandLandmarks(rawLandmarksRef.current, camera as THREE.PerspectiveCamera, aspect, mappedJoints)
      activeHands = 1
      
      const currentHandCenter = mappedJoints[9] // Middle finger MCP joint
      
      // Calculate hand swipe velocity
      const rawHandVel = new THREE.Vector3()
        .subVectors(currentHandCenter, prevHandPosRef.current)
        .multiplyScalar(1 / dt)
      
      // Low-pass filter to smooth hand velocity tracking noise
      handVelocityRef.current.lerp(rawHandVel, 0.22)
      prevHandPosRef.current.copy(currentHandCenter)
      
      // Update hand path history queue
      for (let i = 15; i > 0; i--) {
        handPath[i].copy(handPath[i - 1])
      }
      handPath[0].copy(currentHandCenter)

      formationMode = detectGesture(rawLandmarksRef.current)
    } else {
      // Fade out hand velocity when hand is lost
      handVelocityRef.current.set(0, 0, 0)
      
      // Smoothly drift path points back to center
      const targetVec = new THREE.Vector3()
      for (let i = 0; i < 16; i++) {
        handPath[i].lerp(targetVec, 0.1)
      }
    }

    const panelMode = INTERACTION_MODE_VALUES[interactionMode]
    const shaderInteractionMode = panelMode === -1 ? params.interactionMode : panelMode
    const positionFormationMode =
      effectsEnabled && shaderInteractionMode > -0.5 && shaderInteractionMode < 6.0
        ? shaderInteractionMode
        : formationMode

    // Update GPGPU Uniforms
    positionVar.material.uniforms.uDeltaTime.value = dt
    positionVar.material.uniforms.uFormationMode.value = effectsEnabled ? positionFormationMode : 0.0
    positionVar.material.uniforms.uTime.value = time
    positionVar.material.uniforms.uPalm.value.copy(activeHands > 0 ? mappedJoints[9] : new THREE.Vector3())

    velocityVar.material.uniforms.uTime.value = time
    velocityVar.material.uniforms.uDeltaTime.value = dt
    velocityVar.material.uniforms.uNoiseFreq.value = params.noiseFreq
    velocityVar.material.uniforms.uNoiseSpeed.value = params.noiseSpeed
    velocityVar.material.uniforms.uNoiseStrength.value = params.noiseStrength
    velocityVar.material.uniforms.uNumHands.value = activeHands
    velocityVar.material.uniforms.uHandRadius.value = params.handRadius
    velocityVar.material.uniforms.uHandStrength.value = params.handStrength
    velocityVar.material.uniforms.uInteractionMode.value = shaderInteractionMode
    velocityVar.material.uniforms.uInteractionsEnabled.value = effectsEnabled ? 1.0 : 0.0
    velocityVar.material.uniforms.uFormationMode.value = formationMode
    velocityVar.material.uniforms.uGridSize.value = gridSize
    velocityVar.material.uniforms.uHandVelocity.value.copy(handVelocityRef.current)
    
    // Pass updated hand landmarks and hand history path references
    if (activeHands > 0) {
      const arr = velocityVar.material.uniforms.uHandLandmarks.value as THREE.Vector3[]
      for (let i = 0; i < 21; i++) {
        arr[i].copy(mappedJoints[i])
      }
      velocityVar.material.uniforms.uHandLandmarks.value = [...arr]
      
      const pathArr = velocityVar.material.uniforms.uHandPath.value as THREE.Vector3[]
      for (let i = 0; i < 16; i++) {
        pathArr[i].copy(handPath[i])
      }
      velocityVar.material.uniforms.uHandPath.value = [...pathArr]
    }

    velocityVar.material.uniforms.uMorphSpeed.value = params.morphSpeed
    velocityVar.material.uniforms.uMorphStrength.value = params.morphStrength

    // Step GPGPU simulation
    gpuCompute.compute()

    // Bind current render targets to drawing material
    material.uniforms.uPositionTex.value = gpuCompute.getCurrentRenderTarget(positionVar).texture
    material.uniforms.uVelocityTex.value = gpuCompute.getCurrentRenderTarget(velocityVar).texture
    material.uniforms.uSize.value = params.particleSize
    material.uniforms.uOpacity.value = opacityRef.current
    material.uniforms.uColor1.value.set(params.particleColor1)
    material.uniforms.uColor2.value.set(params.particleColor2)
    material.uniforms.uDebugMode.value = params.debugMode ? 1.0 : 0.0
    material.uniforms.uFormationMode.value = effectsEnabled ? positionFormationMode : 0.0
  })

  // Cleanup
  useEffect(() => {
    return () => {
      gpuCompute.dispose()
      geometry.dispose()
      material.dispose()
      referenceTex.dispose()
    }
  }, [gpuCompute, geometry, material, referenceTex])

  return <points ref={pointsRef} geometry={geometry} material={material} />
}
