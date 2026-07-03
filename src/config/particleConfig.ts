export const PARTICLE_CONFIG = {
  // 64 * 64 = 4096 particles. Dense enough for a solid vortex ring.
  gridSize: 64,

  // Distribution radius.
  sphereRadius: 2.0,

  defaults: {
    particleSize: 3.2,
    particleColor1: '#22c55e', // Green (slow)
    particleColor2: '#facc15', // Yellow/amber (fast)

    noiseFreq: 0.40,
    noiseSpeed: 0.10,
    noiseStrength: 0.22,

    handRadius: 1.65,
    handStrength: 6.2,
    interactionMode: -1,

    morphSpeed: 2.8,
    morphStrength: 1.0,
  }
} as const
