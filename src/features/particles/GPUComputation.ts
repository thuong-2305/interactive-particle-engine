import * as THREE from 'three'

/**
 * Helper functions to initialize the GPGPU simulation textures.
 */

// Distribute particles into 8 concentric ring layers with even angular spacing per ring.
export function fillPositionTexture(texture: THREE.DataTexture, radius = 2.0) {
  const data = texture.image.data as Float32Array
  const len = data.length
  const totalParticles = len / 4
  const numLayers = 8 // 8 concentric rings
  const particlesPerLayer = totalParticles / numLayers

  for (let i = 0; i < len; i += 4) {
    const idx = i / 4
    const layerIndex = idx % numLayers
    const indexInLayer = Math.floor(idx / numLayers)

    // Radius of this concentric ring layer (from 0.35 to radius)
    const minRadius = 0.35
    const layerProgress = numLayers <= 1 ? 0 : layerIndex / (numLayers - 1)
    const ringRadius = minRadius + layerProgress * (radius - minRadius)

    // Even angular spacing within this ring layer
    const angle = (indexInLayer / particlesPerLayer) * Math.PI * 2

    data[i] = ringRadius * Math.cos(angle)
    data[i + 1] = ringRadius * Math.sin(angle)
    data[i + 2] = 0.0 // Strictly flat Z plane
    // Pack layerIndex (integer part) and random phase (fractional part)
    data[i + 3] = layerIndex + Math.random() * 0.99
  }
}

// Distribute particles in a cube/grid layout
export function fillPositionTextureGrid(texture: THREE.DataTexture, size = 3.0) {
  const data = texture.image.data as Float32Array
  const len = data.length
  const totalParticles = len / 4
  const gridSize = Math.round(Math.pow(totalParticles, 1 / 3))

  let index = 0
  for (let x = 0; x < gridSize; x++) {
    for (let y = 0; y < gridSize; y++) {
      for (let z = 0; z < gridSize; z++) {
        if (index >= len) break

        const px = ((x / gridSize) - 0.5) * size
        const py = ((y / gridSize) - 0.5) * size
        const pz = ((z / gridSize) - 0.5) * size

        data[index] = px
        data[index + 1] = py
        data[index + 2] = pz
        data[index + 3] = Math.random()

        index += 4
      }
    }
  }

  // Fill remaining pixels if any (due to rounding)
  while (index < len) {
    data[index] = (Math.random() - 0.5) * size
    data[index + 1] = (Math.random() - 0.5) * size
    data[index + 2] = (Math.random() - 0.5) * size
    data[index + 3] = Math.random()
    index += 4
  }
}

// Initialize velocity texture with zeros or small random perturbations
export function fillVelocityTexture(texture: THREE.DataTexture) {
  const data = texture.image.data as Float32Array
  const len = data.length

  for (let i = 0; i < len; i += 4) {
    data[i] = 0
    data[i + 1] = 0
    data[i + 2] = 0
    data[i + 3] = 0 // Extra metadata (can be used for lifetime/friction)
  }
}
