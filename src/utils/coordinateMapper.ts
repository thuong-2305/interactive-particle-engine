import * as THREE from 'three'
import type { Landmark } from '../types/mediapipe'

// Stateful smoothing variables
let smoothedHandScale = -1
let smoothedDIndex = -1
let smoothedDMiddle = -1
let smoothedDRing = -1
let smoothedDPinky = -1
let smoothedThumbIndex = -1

// Hysteresis state tracking
let indexWasExtended = false
let middleWasExtended = false
let ringWasExtended = false
let pinkyWasExtended = false
let wasPinching = false

// Debounce state tracking
let lastRawGesture = 0.0
let consecutiveFrameCount = 0
let currentDebouncedGesture = 0.0
const DEBOUNCE_FRAMES = 6

/**
 * Maps normalized coordinates from MediaPipe Hands [0, 1] to 3D Three.js space.
 * Uses camera projection details to calculate the exact viewport scale at a given depth.
 */
export function mapHandLandmark(
  landmark: Landmark,
  camera: THREE.PerspectiveCamera,
  aspect: number,
  target: THREE.Vector3
) {
  // 1. Calculate the distance from camera to the world origin along camera's look direction
  const cameraDirection = new THREE.Vector3()
  camera.getWorldDirection(cameraDirection)
  const cameraToOrigin = new THREE.Vector3().copy(camera.position)
  const distance = Math.max(cameraToOrigin.dot(cameraDirection.negate()), 1.0)

  // 2. Get viewport height and width at this distance using simple trigonometry
  const fovRad = THREE.MathUtils.degToRad(camera.fov)
  const viewportHeight = 2 * Math.tan(fovRad / 2) * distance
  const viewportWidth = viewportHeight * aspect

  // 3. Map coordinates to local camera viewport plane
  const xMirrored = 1.0 - landmark.x
  const xLocal = (xMirrored - 0.5) * viewportWidth
  const yLocal = (0.5 - landmark.y) * viewportHeight
  const zLocal = -distance + (-landmark.z * 4.0)

  // Transform Camera Local coordinates to World space
  target.set(xLocal, yLocal, zLocal)
  target.applyMatrix4(camera.matrixWorld)
}

/**
 * Batch maps an array of 21 landmarks into Three.js Vector3 array.
 */
export function mapHandLandmarks(
  rawLandmarks: Landmark[],
  camera: THREE.PerspectiveCamera,
  aspect: number,
  outputVectors: THREE.Vector3[]
) {
  const count = Math.min(rawLandmarks.length, outputVectors.length)
  for (let i = 0; i < count; i++) {
    if (rawLandmarks[i]) {
      mapHandLandmark(rawLandmarks[i], camera, aspect, outputVectors[i])
    }
  }
}

/**
 * Calculates Euclidean distance between two landmarks.
 */
export function getDistance(a: Landmark, b: Landmark) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  const dz = (a.z || 0) - (b.z || 0)
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}

/**
 * Robust rotation-invariant hand gesture detector with temporal smoothing, hysteresis, and debounce.
 */
export function detectGesture(landmarks: Landmark[]): number {
  if (!landmarks || landmarks.length < 21) {
    // Reset smoothing and debounce when hand is lost
    smoothedHandScale = -1
    consecutiveFrameCount = 0
    currentDebouncedGesture = 0.0
    lastRawGesture = 0.0
    indexWasExtended = false
    middleWasExtended = false
    ringWasExtended = false
    pinkyWasExtended = false
    wasPinching = false
    return 0.0
  }

  // Two-hand detection path: landmarks has 42 points if 2 hands are active
  if (landmarks.length === 42) {
    const wrist1 = landmarks[0]
    const wrist2 = landmarks[21]
    const dTwoHands = getDistance(wrist1, wrist2)
    
    // Palms pressed together or hands clasped near center
    if (dTwoHands < 0.12) {
      let rawGesture = 7.0
      if (rawGesture === lastRawGesture) {
        consecutiveFrameCount++
        if (consecutiveFrameCount >= DEBOUNCE_FRAMES) {
          currentDebouncedGesture = rawGesture
        }
      } else {
        lastRawGesture = rawGesture
        consecutiveFrameCount = 1
      }
      
      console.log(`[GESTURE DEBUG] Two hands clasped! dist: ${dTwoHands.toFixed(3)}, debounced: ${currentDebouncedGesture}`)
      return currentDebouncedGesture
    } else {
      // Hands on screen but not clasped: evaluate first hand only
      return detectGesture(landmarks.slice(0, 21))
    }
  }

  const wrist = landmarks[0]
  const handScale = getDistance(wrist, landmarks[9])
  if (handScale < 0.001) return 0.0

  const dIndex = getDistance(wrist, landmarks[8])
  const dMiddle = getDistance(wrist, landmarks[12])
  const dRing = getDistance(wrist, landmarks[16])
  const dPinky = getDistance(wrist, landmarks[20])
  const thumbIndexDistance = getDistance(landmarks[4], landmarks[8])

  // 1. Exponential Moving Average (EMA) smoothing to filter tracking noise
  const alpha = 0.18
  if (smoothedHandScale < 0) {
    smoothedHandScale = handScale
    smoothedDIndex = dIndex
    smoothedDMiddle = dMiddle
    smoothedDRing = dRing
    smoothedDPinky = dPinky
    smoothedThumbIndex = thumbIndexDistance
  } else {
    smoothedHandScale = smoothedHandScale * (1.0 - alpha) + handScale * alpha
    smoothedDIndex = smoothedDIndex * (1.0 - alpha) + dIndex * alpha
    smoothedDMiddle = smoothedDMiddle * (1.0 - alpha) + dMiddle * alpha
    smoothedDRing = smoothedDRing * (1.0 - alpha) + dRing * alpha
    smoothedDPinky = smoothedDPinky * (1.0 - alpha) + dPinky * alpha
    smoothedThumbIndex = smoothedThumbIndex * (1.0 - alpha) + thumbIndexDistance * alpha
  }

  // 2. Hysteresis thresholds for finger extension state changes
  const indexThresh = smoothedHandScale * (indexWasExtended ? 1.18 : 1.34)
  const indexExtended = smoothedDIndex > indexThresh
  indexWasExtended = indexExtended

  const middleThresh = smoothedHandScale * (middleWasExtended ? 1.18 : 1.34)
  const middleExtended = smoothedDMiddle > middleThresh
  middleWasExtended = middleExtended

  const ringThresh = smoothedHandScale * (ringWasExtended ? 1.18 : 1.34)
  const ringExtended = smoothedDRing > ringThresh
  ringWasExtended = ringExtended

  const pinkyThresh = smoothedHandScale * (pinkyWasExtended ? 1.18 : 1.34)
  const pinkyExtended = smoothedDPinky > pinkyThresh
  pinkyWasExtended = pinkyExtended

  const pinchThresh = smoothedHandScale * (wasPinching ? 0.52 : 0.44)
  const isPinching = smoothedThumbIndex < pinchThresh
  wasPinching = isPinching

  const extendedCount = [indexExtended, middleExtended, ringExtended, pinkyExtended].filter(Boolean).length
  const otherFingersExtended = middleExtended || ringExtended || pinkyExtended

  // 3. Raw classification logic with resolved overlap conditions
  let rawGesture = 0.0

  // Open Hand (all 4 fingers extended) -> Radial Sunburst / Explosion
  if (extendedCount >= 3 && indexExtended && middleExtended && ringExtended && pinkyExtended) {
    rawGesture = 3.0
  }
  // Rock Sign (Index and Pinky extended, Middle and Ring closed) -> Vertical Swarm
  else if (indexExtended && pinkyExtended && !middleExtended && !ringExtended) {
    rawGesture = 4.0
  }
  // Two Fingers / Peace (Index and Middle extended, Ring and Pinky closed) -> Light Rain
  else if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
    rawGesture = 2.0
  }
  // 3-Finger Spread (Index, Middle, Ring extended, Pinky closed) -> Vertical Swarm
  else if (indexExtended && middleExtended && ringExtended && !pinkyExtended) {
    rawGesture = 4.0
  }
  // One Finger / Pointing (Index extended, Middle, Ring and Pinky closed) -> Touch Vortex
  else if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
    rawGesture = 5.0
  }
  // Pinch / fingertip touch -> Touch Vortex (only if middle/ring/pinky are extended, to avoid fist overlap)
  else if (isPinching && otherFingersExtended) {
    rawGesture = 5.0
  }
  // Fist / Closed Hand (all fingers curled) -> Magic Circle / Ring
  else if (extendedCount === 0) {
    rawGesture = 1.0
  }

  // 4. Temporal debounce state machine
  if (rawGesture === lastRawGesture) {
    consecutiveFrameCount++
    if (consecutiveFrameCount >= DEBOUNCE_FRAMES) {
      currentDebouncedGesture = rawGesture
    }
  } else {
    lastRawGesture = rawGesture
    consecutiveFrameCount = 1
  }

  // Debug logging to analyze fist vs vortex conditions
  console.log(
    `[GESTURE DEBUG] rawThumbIndex/handScale: ${(smoothedThumbIndex / smoothedHandScale).toFixed(3)}, ` +
    `isPinching: ${isPinching}, ` +
    `otherExtended: ${otherFingersExtended}, ` +
    `extendedCount: ${extendedCount}, ` +
    `indexRatio: ${(smoothedDIndex / smoothedHandScale).toFixed(3)}, ` +
    `rawGesture: ${rawGesture}, ` +
    `debouncedGesture: ${currentDebouncedGesture}`
  )

  return currentDebouncedGesture
}
