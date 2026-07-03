import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { HandResults, Landmark } from '../types/mediapipe'
import { detectGesture } from '../utils/coordinateMapper'

export function useHandTracking() {
  const [handDetected, setHandDetected] = useState(false)
  const [gesture, setGesture] = useState<string>('None')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  
  // Storing landmarks in a Ref to allow the 3D loop to read them at 60fps without React re-renders
  const landmarksRef = useRef<THREE.Vector3[]>(
    Array.from({ length: 21 }, () => new THREE.Vector3())
  )
  
  // Track raw landmark data for coordinates mapping
  const rawLandmarksRef = useRef<Landmark[]>([])

  const isInitializingRef = useRef(false)
  const isDestroyedRef = useRef(false)
  const lastHandDetectedRef = useRef(false)
  const lastGestureRef = useRef('None')

  // Use refs to keep track of instances across async cycles for safe unmounting cleanup
  const cameraRef = useRef<any>(null)
  const handsRef = useRef<any>(null)

  useEffect(() => {
    isDestroyedRef.current = false
    if (isInitializingRef.current) return
    isInitializingRef.current = true

    // 1. Create hidden video element if it doesn't exist
    let video = videoRef.current
    if (!video) {
      video = document.createElement('video')
      video.style.display = 'none'
      video.autoplay = true
      video.playsInline = true
      videoRef.current = video
      document.body.appendChild(video)
    }

    let retryCount = 0
    const maxRetries = 15

    const initTracking = async () => {
      if (isDestroyedRef.current) return

      if (!window.Hands || !window.Camera) {
        retryCount++
        if (retryCount > maxRetries) {
          console.warn('MediaPipe scripts failed to load after max retries. Hand tracking disabled.')
          return
        }
        console.warn(`MediaPipe script tags not loaded yet, retry ${retryCount}/${maxRetries}...`)
        setTimeout(initTracking, 1000)
        return
      }

      try {
        // 2. Initialize MediaPipe Hands
        const handsInstance = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        })
        handsRef.current = handsInstance

        handsInstance.setOptions({
          maxNumHands: 2, // Allow tracking of both hands for two-hand gestures
          modelComplexity: 1,
          minDetectionConfidence: 0.62,
          minTrackingConfidence: 0.62,
        })

        // 3. Callback on detection results
        handsInstance.onResults((results: HandResults) => {
          if (isDestroyedRef.current) return

          const hasHand = results.multiHandLandmarks && results.multiHandLandmarks.length > 0
          if (lastHandDetectedRef.current !== hasHand) {
            lastHandDetectedRef.current = hasHand
            setHandDetected(hasHand)
          }

          if (hasHand) {
            const rawList1 = results.multiHandLandmarks[0]
            const hasTwoHands = results.multiHandLandmarks.length === 2
            
            if (hasTwoHands) {
              const rawList2 = results.multiHandLandmarks[1]
              rawLandmarksRef.current = [...rawList1, ...rawList2]
            } else {
              rawLandmarksRef.current = rawList1
            }
            
            // Detect gesture name for UI
            const gMode = detectGesture(rawLandmarksRef.current)
            let gName = 'Flow / Swirl'
            if (gMode === 1.0) gName = 'Ring (Fist)'
            else if (gMode === 2.0) gName = 'Follow Swarm (Two Fingers)'
            else if (gMode === 3.0) gName = 'Explosion (Open Hand)'
            else if (gMode === 4.0) gName = 'Vertical Swarm'
            else if (gMode === 5.0) gName = 'Touch Vortex'
            else if (gMode === 7.0) gName = 'Heart (Two Hands)'
            if (lastGestureRef.current !== gName) {
              lastGestureRef.current = gName
              setGesture(gName)
            }
            
            for (let i = 0; i < 21; i++) {
              if (rawList1[i]) {
                landmarksRef.current[i].set(
                  rawList1[i].x,
                  rawList1[i].y,
                  rawList1[i].z || 0
                )
              }
            }
          } else {
            rawLandmarksRef.current = []
            if (lastGestureRef.current !== 'None') {
              lastGestureRef.current = 'None'
              setGesture('None')
            }
          }
        })

        if (isDestroyedRef.current) {
          handsInstance.close().catch(console.error)
          handsRef.current = null
          return
        }

        // 4. Initialize webcam camera utility
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: 640,
            height: 480,
            facingMode: 'user',
          },
          audio: false,
        })
        
        if (isDestroyedRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          handsInstance.close().catch(console.error)
          handsRef.current = null
          return
        }

        if (video) {
          video.srcObject = stream
          video.onloadedmetadata = () => {
            if (!isDestroyedRef.current) {
              video?.play()
            }
          }
        }

        const cameraInstance = new window.Camera(video!, {
          onFrame: async () => {
            if (!isDestroyedRef.current && video && handsRef.current) {
              if (video.videoWidth > 0 && video.videoHeight > 0) {
                try {
                  await handsRef.current.send({ image: video })
                } catch {
                  // Catch errors if frames send during unmount transitions
                }
              }
            }
          },
          width: 640,
          height: 480,
        })
        cameraRef.current = cameraInstance

        await cameraInstance.start()

        // Double check after starting camera to prevent leakage
        if (isDestroyedRef.current) {
          if (cameraRef.current) {
            cameraRef.current.stop().catch(console.error)
            cameraRef.current = null
          }
          if (handsRef.current) {
            handsRef.current.close().catch(console.error)
            handsRef.current = null
          }
        }
      } catch (err) {
        console.error('Failed to initialize webcam hand tracking:', err)
      }
    }

    initTracking()

    return () => {
      isDestroyedRef.current = true
      isInitializingRef.current = false
      if (cameraRef.current) {
        cameraRef.current.stop().catch(console.error)
        cameraRef.current = null
      }
      if (handsRef.current) {
        handsRef.current.close().catch(console.error)
        handsRef.current = null
      }
      if (video) {
        const stream = video.srcObject as MediaStream
        if (stream) {
          stream.getTracks().forEach((track) => track.stop())
        }
        video.remove()
        videoRef.current = null
      }
    }
  }, [])

  return {
    handDetected,
    gesture,
    landmarksRef,
    rawLandmarksRef,
  }
}
export type HandTrackingData = ReturnType<typeof useHandTracking>
