uniform vec3 uColor1;
uniform vec3 uColor2;
uniform float uOpacity;
uniform float uDebugMode;
uniform float uFormationMode;

varying float vSpeed;
varying vec2 vVelDir;
varying float vRadius;
varying float vPhase;
varying float vLayerProgress;

// Signed distance field for a line segment
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  // 1. Core-to-outer concentric color gradient (from orange/gold to yellow to green)
  // Derived directly from pre-packed layer progress for translation-independent stable color.
  float radiusProgress = vLayerProgress;
  
  vec3 coreColor = vec3(0.96, 0.38, 0.02);    // Intense orange core
  vec3 midColor = vec3(0.94, 0.76, 0.05);    // Gold/yellow mid rings
  vec3 outerColor = vec3(0.08, 0.85, 0.28);  // Vibrant green outer rings
  
  vec3 baseColor;
  if (uFormationMode > 3.5 && uFormationMode < 4.5) {
    // 3-finger spread gesture: Vertical Swarm mode
    // Decouple color from culling by using a pseudo-random hash of vPhase
    float colorHash = fract(sin(vPhase * 12.9898) * 43758.5453);
    vec3 swordGreen = vec3(0.08, 0.85, 0.28);
    vec3 swordGold = vec3(0.95, 0.72, 0.05);
    baseColor = (colorHash < 0.7) ? swordGreen : swordGold;
  } else if (uFormationMode > 6.5 && uFormationMode < 7.5) {
    // Two-hand gesture: Heart mode
    // Interpolate from deep crimson red (outer layers) to bright fiery red/pink (inner core)
    vec3 deepCrimson = vec3(0.72, 0.03, 0.08);
    vec3 brightRed = vec3(1.0, 0.18, 0.24);
    baseColor = mix(deepCrimson, brightRed, radiusProgress);
  } else {
    // Standard concentric layers color gradient
    if (radiusProgress < 0.35) {
      baseColor = mix(coreColor, midColor, radiusProgress / 0.35);
    } else {
      baseColor = mix(midColor, outerColor, (radiusProgress - 0.35) / 0.65);
    }
  }

  // Debug rendering: draw small solid dots in debugMode
  if (uDebugMode > 0.5) {
    float distToCenter = length(gl_PointCoord - vec2(0.5));
    if (distToCenter > 0.4) discard;
    gl_FragColor = vec4(baseColor, 1.0);
    return;
  }

  // Local coordinate inside point sprite in range [-0.5, 0.5]
  vec2 p = gl_PointCoord - vec2(0.5);

  float d;
  float opacityMultiplier = 0.32;
  float alpha_core;
  float alpha_glow;

  if (uFormationMode > 3.5 && uFormationMode < 4.5) {
    // Render as a glowing sword silhouette shape
    // Tip at top (Y = -0.46), hilt at bottom (Y = 0.46). No screen-space speed rotation (swords stand vertical)
    float d_blade = sdSegment(p, vec2(0.0, -0.46), vec2(0.0, 0.20)) - 0.011;
    float d_guard = sdSegment(p, vec2(-0.16, 0.20), vec2(0.16, 0.20)) - 0.011;
    float d_hilt = sdSegment(p, vec2(0.0, 0.20), vec2(0.0, 0.46)) - 0.011;
    d = min(d_blade, min(d_guard, d_hilt));
    
    alpha_core = smoothstep(0.008, 0.0, d);
    alpha_glow = exp(-d * 25.0) * 0.45;
    opacityMultiplier = 0.52; // Balance brightness to prevent over-exposure while remaining glowing
  } else {
    // Standard capsule/streak shape: rotate coordinate space along vVelDir
    vec2 perpDir = vec2(-vVelDir.y, vVelDir.x);
    float along = dot(p, vVelDir);
    float perp = dot(p, perpDir);
    vec2 localPos = vec2(perp, along);

    // Elongate based on speed: faster particles form longer dashes (spikes)
    float halfLen = 0.16 + clamp((vSpeed - 1.1) * 0.1, 0.0, 0.32);
    float radius = 0.036; // Bolder and thicker capsule shapes

    d = sdSegment(localPos, vec2(0.0, -halfLen), vec2(0.0, halfLen)) - radius;
    alpha_core = smoothstep(0.012, 0.0, d);
    alpha_glow = exp(-d * 35.0) * 0.28;
  }

  float alpha = max(alpha_core, alpha_glow);
  if (alpha < 0.015) discard;

  // 2. Volumetric glow and speed brightness boost
  float speedFactor = clamp((vSpeed - 1.5) / 2.0, 0.0, 1.0);

  // Overlay white-hot core for volumetric light effect (reduced to avoid over-exposure)
  // Lower white core factor to 0.02 in Vertical Swarm, 0.05 in Heart to preserve color and prevent white blowout
  float whiteCoreFactor = 0.25;
  if (uFormationMode > 3.5 && uFormationMode < 4.5) whiteCoreFactor = 0.02;
  else if (uFormationMode > 6.5 && uFormationMode < 7.5) whiteCoreFactor = 0.05;

  vec3 finalColor = mix(baseColor, vec3(1.0, 0.98, 0.9), alpha_core * whiteCoreFactor);
  
  float speedBoost = 0.15;
  if (uFormationMode > 3.5 && uFormationMode < 4.5) speedBoost = 0.05;
  else if (uFormationMode > 6.5 && uFormationMode < 7.5) speedBoost = 0.05;
  
  finalColor += baseColor * speedFactor * speedBoost;

  float currentOpacityMultiplier = 0.32;
  if (uFormationMode > 3.5 && uFormationMode < 4.5) currentOpacityMultiplier = 0.52;
  else if (uFormationMode > 6.5 && uFormationMode < 7.5) currentOpacityMultiplier = 0.45;

  gl_FragColor = vec4(finalColor, alpha * currentOpacityMultiplier * uOpacity);
}
