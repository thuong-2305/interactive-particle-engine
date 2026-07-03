export interface Landmark {
  x: number
  y: number
  z: number
  visibility?: number
}

export interface HandResults {
  multiHandLandmarks: Landmark[][]
  multiHandedness: Array<{
    index: number
    score: number
    label: 'Left' | 'Right'
  }>
}

export interface HandsOptions {
  maxNumHands?: number
  modelComplexity?: number
  minDetectionConfidence?: number
  minTrackingConfidence?: number
}

export declare class Hands {
  constructor(config: { locateFile: (file: string) => string })
  setOptions(options: HandsOptions): void
  onResults(callback: (results: HandResults) => void): void
  send(config: { image: HTMLVideoElement }): Promise<void>
  close(): Promise<void>
}

export declare class Camera {
  constructor(
    videoElement: HTMLVideoElement,
    config: {
      onFrame: () => Promise<void>
      width: number
      height: number
    }
  )
  start(): Promise<void>
  stop(): Promise<void>
}

declare global {
  interface Window {
    Hands: typeof Hands
    Camera: typeof Camera
  }
}
