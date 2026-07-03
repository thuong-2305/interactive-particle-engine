attribute vec2 aReference;

uniform sampler2D uPositionTex;
uniform sampler2D uVelocityTex;
uniform float uSize;
uniform float uDebugMode;
uniform float uFormationMode;

varying float vSpeed;
varying vec2 vVelDir;
varying float vRadius;
varying float vPhase;
varying float vLayerProgress;

void main() {
  // 1. Fetch current position and velocity from computed FBO textures
  vec4 posData = texture2D(uPositionTex, aReference);
  vec4 velData = texture2D(uVelocityTex, aReference);
  
  vec3 pos = posData.xyz;
  vec3 vel = velData.xyz;
  vSpeed = length(vel);
  vRadius = length(pos.xy);
  vPhase = fract(posData.w);
  vLayerProgress = floor(posData.w) / 7.0;

  // Performance Optimization: Cull 40% of the particles dynamically during Vertical Swarm
  // to prevent overdraw / overexposure and restore high FPS.
  if (uFormationMode > 3.5 && uFormationMode < 4.5 && vPhase > 0.6) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // 2. Transform to projection space
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // 3. Project 3D velocity direction to 2D view space (screen space parallel)
  // This avoids dividing by gl_Position.w which can be close to 0 or negative
  // when particles go behind the camera, causing NaN coordinate errors.
  vec3 viewVel = mat3(modelViewMatrix) * vel;
  float viewSpeed = length(viewVel.xy);
  
  // Screen-space velocity direction vector for particle rotation
  vVelDir = viewSpeed > 0.0001 ? viewVel.xy / viewSpeed : vec2(0.0, 1.0);

  // 4. Point size attenuation / Debug mode
  if (uDebugMode > 0.5) {
    gl_PointSize = 6.0; // Render as small, uniform dots in debug mode
    vVelDir = vec2(0.0, 1.0);
    vSpeed = 0.0;
  } else {
    // Standard size scale based on speed
    float speedScale = 1.0 + clamp(vSpeed * 0.15, 0.0, 1.0);
    
    // Boost particle size by 2.5x in Vertical Swarm (mode = 4.0) to make swords significantly larger/bolder
    float sizeMultiplier = (uFormationMode > 3.5 && uFormationMode < 4.5) ? 2.5 : 1.0;
    
    gl_PointSize = uSize * speedScale * sizeMultiplier * (38.0 / max(-mvPosition.z, 1.0));
    
    // Set boundaries for the point sprite viewport box (expanded maximum up to 80.0 for massive swords)
    gl_PointSize = clamp(gl_PointSize, 2.5, 80.0);
  }
}
