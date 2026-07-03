uniform float uTime;
uniform float uDeltaTime;

uniform float uNoiseFreq;
uniform float uNoiseSpeed;
uniform float uNoiseStrength;

uniform vec3 uHandLandmarks[21];
uniform float uNumHands;
uniform float uHandRadius;
uniform float uHandStrength;
uniform float uInteractionMode;
uniform float uInteractionsEnabled;
uniform float uFormationMode;
uniform float uGridSize;
uniform vec3 uHandPath[16];
uniform vec3 uHandVelocity;

uniform sampler2D uReferenceTex;
uniform float uMorphSpeed;
uniform float uMorphStrength;

vec3 safeNormalize(vec3 v) {
  float len = length(v);
  return len > 0.0001 ? v / len : vec3(0.0);
}

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 snoiseVec3(vec3 x) {
  return vec3(
    snoise(x),
    snoise(vec3(x.y - 19.1, x.z + 33.4, x.x + 5.2)),
    snoise(vec3(x.z + 74.2, x.x - 124.5, x.y + 99.4))
  );
}

vec3 curlNoise(vec3 p) {
  const float e = 0.05;
  vec3 dx = vec3(e, 0.0, 0.0);
  vec3 dy = vec3(0.0, e, 0.0);
  vec3 dz = vec3(0.0, 0.0, e);

  vec3 p_x0 = snoiseVec3(p - dx);
  vec3 p_x1 = snoiseVec3(p + dx);
  vec3 p_y0 = snoiseVec3(p - dy);
  vec3 p_y1 = snoiseVec3(p + dy);
  vec3 p_z0 = snoiseVec3(p - dz);
  vec3 p_z1 = snoiseVec3(p + dz);

  float x = p_y1.z - p_y0.z - p_z1.y + p_z0.y;
  float y = p_z1.x - p_z0.x - p_x1.z + p_x0.z;
  float z = p_x1.y - p_x0.y - p_y1.x + p_y0.x;

  return safeNormalize(vec3(x, y, z) / (2.0 * e));
}

float localFalloff(float dist, float radius, float powerValue) {
  float t = clamp(1.0 - dist / max(radius, 0.001), 0.0, 1.0);
  return pow(t, powerValue);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;

  vec3 pos = texture2D(texturePosition, uv).xyz;
  vec3 vel = texture2D(textureVelocity, uv).xyz;
  vec4 refData = texture2D(uReferenceTex, uv);

  vec3 refPos = refData.xyz;
  float radius = length(refPos.xy);
  float baseAngle = atan(refPos.y, refPos.x);

  // 1. Target radius and vortex center selection
  vec3 center = vec3(0.0);
  float targetRadius = radius; // Constant radius for clean circular shape
  float radialStiffness = 8.0; // Strong correction to pull particles onto circular path

  // Extract packed layerIndex (integer part) and phase (fractional part)
  float layerIndexFloat = floor(refData.w);
  float phase = fract(refData.w);

  if (uNumHands > 0.5 && uInteractionsEnabled > 0.5) {
    float mode = uInteractionMode > -0.5 ? uInteractionMode : uFormationMode;
    if (mode > 0.5 && mode < 1.5) {
      // Ring (Fist) Mode: Center the entire magic circle on the palm and make it a tight, perfect circle
      vec3 palm = (uHandLandmarks[0] + uHandLandmarks[5] + uHandLandmarks[9] + uHandLandmarks[13] + uHandLandmarks[17]) * 0.2;
      center = palm;
      targetRadius = radius * 0.72; // Tighten the magic circle around the fist
    }
  }

  // 2. Base vortex flow: combination of orbital and radial adjustment relative to selected center
  vec3 relativePos = pos - center;
  vec3 radialVec = vec3(relativePos.xy, 0.0);
  float currentRadius = length(radialVec.xy);
  vec3 radialDir = currentRadius > 0.001 ? radialVec / currentRadius : vec3(cos(baseAngle), sin(baseAngle), 0.0);
  vec3 tangentDir = vec3(-radialDir.y, radialDir.x, 0.0);

  // Tangential orbital velocity (fluid swirl) with independent rotation per layer
  // Clockwise for even layers, counter-clockwise for odd layers
  float dir = mod(layerIndexFloat, 2.0) == 0.0 ? 1.0 : -1.0;
  // Inner layers swirl faster than outer layers (Keplerian-like shear velocity)
  float baseSpeed = 0.5 + 1.25 * (1.0 - layerIndexFloat / 7.0);
  float speed = (baseSpeed + phase * 0.15) * dir;
  vec3 orbitVel = tangentDir * speed;

  // Radial correction flow: forcefully pull particles back to targetRadius
  vec3 radialVel = radialDir * (targetRadius - currentRadius) * radialStiffness;

  // Z-flow: keep the particles strictly on the Z plane of the center
  vec3 zVel = vec3(0.0, 0.0, (center.z - pos.z) * 6.0);

  // Curl noise: project exclusively along the tangent direction (zero radial jitter)
  vec3 noisePos = pos * uNoiseFreq + vec3(phase * 12.0, uTime * uNoiseSpeed, uTime * 0.05);
  vec3 rawNoise = curlNoise(noisePos);
  float tangentNoise = dot(rawNoise, tangentDir);
  vec3 noiseVel = tangentDir * tangentNoise * uNoiseStrength * 2.0;

  // Combine into a desired flow field velocity
  vec3 desiredVel;
  bool isRay = (layerIndexFloat == 0.0); // Innermost layer acts as radiating light rays
  
  if (isRay && uNumHands < 0.5) {
    // Shoot outwards radially
    desiredVel = radialDir * 2.2 + noiseVel * 0.35 + zVel;
  } else {
    // Standard concentric ring orbit
    desiredVel = orbitVel + radialVel + zVel + noiseVel;
  }

  // 3. Hand Interactions
  if (uNumHands > 0.5 && uInteractionsEnabled > 0.5) {
    vec3 palm = (uHandLandmarks[0] + uHandLandmarks[5] + uHandLandmarks[9] + uHandLandmarks[13] + uHandLandmarks[17]) * 0.2;
    vec3 indexTip = uHandLandmarks[8];
    float mode = uInteractionMode > -0.5 ? uInteractionMode : uFormationMode;

    if (mode > 1.5 && mode < 2.5) {
    // Mode 2.0: Follow Hand Vortex (Two Fingers / Peace Sign)
    // The entire swarm follows the palm center with a smooth trailing delay
    vec3 center = palm;
    
    // Target position: concentric circles around the palm center
    float targetRadius = radius * 0.72;
    float dir = mod(layerIndexFloat, 2.0) == 0.0 ? 1.0 : -1.0;
    float baseSpeed = 0.5 + 1.25 * (1.0 - layerIndexFloat / 7.0);
    float speed = (baseSpeed + phase * 0.15) * dir;
    float angle = baseAngle + uTime * speed;
    
    vec3 targetPos = vec3(center.x + cos(angle) * targetRadius, center.y + sin(angle) * targetRadius, center.z);
    
    // Calculate perfect orbital velocity
    float omega = speed / max(targetRadius, 0.001);
    vec3 relativePos = pos - center;
    vec3 orbitVel = vec3(-relativePos.y * omega, relativePos.x * omega, 0.0);
    
    // Damping follow force: lower stiffness (4.2) creates a longer, more organic trailing tail
    float followStiffness = 4.2;
    desiredVel = orbitVel + (targetPos - pos) * followStiffness + zVel;
  } else if (mode > 2.5 && mode < 3.5) {
      // Blast repel / Explosion: pure radial motion outward from the palm
      // Using each particle's unique baseAngle to ensure perfect 360-degree distribution
      vec3 rayDir = vec3(cos(baseAngle), sin(baseAngle), 0.0);
      
      // Speed varies slightly per particle for a natural organic burst look
      float burstSpeed = uHandStrength * 1.6 * (0.75 + phase * 0.5);
      
      // Desired velocity is purely outward along the ray (no orbital/radial pull back)
      desiredVel = rayDir * burstSpeed + zVel;
    } else if (mode > 4.5 && mode < 5.5) {
    // Mode 5.0: Follow Hand Vortex (Pinch / Pointing)
    // The entire swarm follows the palm center with a smooth trailing delay
    vec3 center = palm;
    
    // Target position: concentric circles around the palm center
    float targetRadius = radius * 0.72;
    float dir = mod(layerIndexFloat, 2.0) == 0.0 ? 1.0 : -1.0;
    float baseSpeed = 0.5 + 1.25 * (1.0 - layerIndexFloat / 7.0);
    float speed = (baseSpeed + phase * 0.15) * dir;
    float angle = baseAngle + uTime * speed;
    
    vec3 targetPos = vec3(center.x + cos(angle) * targetRadius, center.y + sin(angle) * targetRadius, center.z);
    
    // Calculate perfect orbital velocity
    float omega = speed / max(targetRadius, 0.001);
    vec3 relativePos = pos - center;
    vec3 orbitVel = vec3(-relativePos.y * omega, relativePos.x * omega, 0.0);
    
    // Damping follow force: lower stiffness (4.2) creates a longer, more organic trailing tail
    float followStiffness = 4.2;
    desiredVel = orbitVel + (targetPos - pos) * followStiffness + zVel;
  } else if (mode > 3.5 && mode < 4.5) {
      // Mode 4.0: Vertical Swarm (Sword Swarm)
      // Center is palm
      vec3 center = palm;
      
      // 1. Box-Muller transform for a perfect 2D Gaussian/normal distribution
      // u1 and u2 must be independent and uniform in (0, 1]
      float u1 = max(phase, 0.0001); // avoid log(0)
      float u2 = fract(baseAngle / 6.28318 + 0.5);
      if (u2 == 0.0) u2 = 0.9999;
      
      float rGaussian = sqrt(-2.0 * log(u1));
      float z1 = rGaussian * cos(6.28318 * u2); // Standard normal variable N(0, 1)
      float z2 = rGaussian * sin(6.28318 * u2); // Standard normal variable N(0, 1)
      
      // 2. Wide organic spread (centered at 0, no hard box edges)
      float spreadRadiusX = z1 * 3.4;
      float spreadRadiusZ = z2 * 0.8;
      
      // 3. Height falloff depending on distance from center X (bulge in center, taper at sides)
      float dx = abs(spreadRadiusX);
      float heightScale = exp(-dx * 0.28);
      float maxHeighRange = 4.2 * heightScale;
      
      vec3 targetPos;
      targetPos.x = center.x + spreadRadiusX;
      targetPos.z = center.z + spreadRadiusZ;
      targetPos.y = center.y - 1.4 + phase * maxHeighRange; // Staggered and tapered Y height
      
      // 4. Add gentle swaying to make the floating swords look organic and alive
      targetPos.x += sin(uTime * 1.5 + phase * 6.283) * 0.08;
      targetPos.z += cos(uTime * 1.2 + phase * 6.283) * 0.08;
      
      // Staggered rise speed per particle for natural movement
      float riseSpeed = 3.5 + phase * 3.5;
      
      // Smooth eased transition (damp) to targetPos
      desiredVel = (targetPos - pos) * riseSpeed;
    } else if (mode > 6.5 && mode < 7.5) {
      // Mode 7.0: Beating Red Heart (Two Hands Clasped)
      vec3 center = palm;
      
      // 1. Rhythmic double-beat "lub-dub" pulse (69 BPM)
      float pulseTime = mod(uTime * 1.15, 1.0);
      float beat1 = exp(-pow((pulseTime - 0.08) * 12.0, 2.0)) * 0.28;
      float beat2 = exp(-pow((pulseTime - 0.28) * 12.0, 2.0)) * 0.20;
      float scaleFactor = 1.0 + beat1 + beat2;
      
      // 2. Parametric Heart Curve calculation
      float t = baseAngle;
      float hx = 16.0 * pow(sin(t), 3.0);
      float hy = 13.0 * cos(t) - 5.0 * cos(2.0*t) - 2.0 * cos(3.0*t) - cos(4.0*t);
      vec3 baseHeartPos = vec3(hx * 0.12, hy * 0.12, 0.0);
      
      vec3 targetPos;
      float followStiffness = 7.5;
      
      if (phase <= 0.22) {
        // 1. Draw "HELLO" text floating above the beating heart
        float helloPhase = phase / 0.22;
        int letterIdx = int(floor(helloPhase * 5.0));
        float tLetter = fract(helloPhase * 5.0);
        
        float xLocal = 0.0;
        float yLocal = 0.0;
        
        if (letterIdx == 0) { // "H"
          if (tLetter < 0.38) {
            xLocal = -0.16;
            yLocal = -0.25 + (tLetter / 0.38) * 0.5;
          } else if (tLetter < 0.76) {
            xLocal = 0.16;
            yLocal = -0.25 + ((tLetter - 0.38) / 0.38) * 0.5;
          } else {
            xLocal = -0.16 + ((tLetter - 0.76) / 0.24) * 0.32;
            yLocal = 0.0;
          }
        } else if (letterIdx == 1) { // "E"
          if (tLetter < 0.39) {
            xLocal = -0.16;
            yLocal = -0.25 + (tLetter / 0.39) * 0.5;
          } else if (tLetter < 0.61) {
            xLocal = -0.16 + ((tLetter - 0.39) / 0.22) * 0.28;
            yLocal = 0.25;
          } else if (tLetter < 0.78) {
            xLocal = -0.16 + ((tLetter - 0.61) / 0.17) * 0.22;
            yLocal = 0.0;
          } else {
            xLocal = -0.16 + ((tLetter - 0.78) / 0.22) * 0.28;
            yLocal = -0.25;
          }
        } else if (letterIdx == 2 || letterIdx == 3) { // "L"
          if (tLetter < 0.64) {
            xLocal = -0.16;
            yLocal = -0.25 + (tLetter / 0.64) * 0.5;
          } else {
            xLocal = -0.16 + ((tLetter - 0.64) / 0.36) * 0.28;
            yLocal = -0.25;
          }
        } else { // "O"
          float oAngle = tLetter * 6.28318;
          xLocal = cos(oAngle) * 0.16;
          yLocal = sin(oAngle) * 0.25;
        }
        
        float letterSpacing = 0.55;
        float xOffset = (float(letterIdx) - 2.0) * letterSpacing;
        
        targetPos.x = center.x + (xOffset + xLocal) * scaleFactor;
        targetPos.y = center.y + (1.9 + yLocal) * scaleFactor;
        targetPos.z = center.z + sin(uTime * 3.0 + phase * 30.0) * 0.02;
        followStiffness = 9.0; // High stiffness for crisp letters
      } else if (phase <= 0.78) {
        // 2. Inner Core: Perfectly fill the heart interior using square root area distribution
        float normPhase = (phase - 0.22) / 0.56; // 0.0 to 1.0
        float heartScale = 0.05 + 0.95 * sqrt(normPhase);
        targetPos = center + baseHeartPos * heartScale * scaleFactor;
        followStiffness = 7.5;
      } else {
        // 3. Outer Halo / Embers: Propagating embers shooting outward and floating upward to highlight the silhouette
        float tProgress = (phase - 0.78) / 0.22; // 0.0 to 1.0
        
        // Scale out radially
        targetPos = center + baseHeartPos * (1.0 + tProgress * 2.2) * scaleFactor;
        
        // Drift upwards like warm fire embers
        targetPos.y += tProgress * 2.5;
        
        // Organic sway side to side
        targetPos.x += sin(uTime * 3.0 + phase * 15.0) * 0.35;
        targetPos.z += snoise(pos * 2.0 + uTime) * 0.25;
        
        // Lower stiffness for loose, flowing embers
        followStiffness = 3.5;
      }
      
      // Fast, snappy convergence with zero noise during clasp
      desiredVel = (targetPos - pos) * followStiffness + zVel;
    } else if (mode > 0.5 && mode < 1.5) {
      // Fist / Ring Mode: 100% deterministic concentric circle target positions and velocities.
      // This completely bypasses any random forces, curl noise, or distance-based falloffs.
      vec3 center = palm;
      
      float targetRadius = radius * 0.72; // Tighten the magic circle around the fist
      float dir = mod(layerIndexFloat, 2.0) == 0.0 ? 1.0 : -1.0;
      float baseSpeed = 0.5 + 1.25 * (1.0 - layerIndexFloat / 7.0);
      float speed = (baseSpeed + phase * 0.15) * dir;
      float angle = baseAngle + uTime * speed;
      
      // Deterministic target position
      vec3 targetPos = vec3(center.x + cos(angle) * targetRadius, center.y + sin(angle) * targetRadius, center.z);
      
      // Deterministic target velocity: orbital speed + radial convergence force
      float omega = speed / max(targetRadius, 0.001);
      vec3 relativePos = pos - center;
      vec3 orbitVel = vec3(-relativePos.y * omega, relativePos.x * omega, 0.0);
      
      // Force convergence to targetPos smoothly and predictably
      desiredVel = orbitVel + (targetPos - pos) * 7.5 + zVel;
    } else {
      // Swirl attract palm (Mode 0.0 / default)
      vec3 dir = palm - pos;
      float dist = length(dir);
      float factor = localFalloff(dist, uHandRadius * 1.5, 2.0);
      vec3 attract = safeNormalize(dir) * uHandStrength * 1.2;
      vec3 swirl = safeNormalize(vec3(-dir.y, dir.x, 0.0)) * uHandStrength * 2.5;
      desiredVel = mix(desiredVel, attract + swirl, factor);
    }

    // Swipe inertia
    float handSpeed = length(uHandVelocity);
    if (handSpeed > 1.0) {
      vec3 dir = pos - palm;
      float dist = length(dir);
      float factor = localFalloff(dist, uHandRadius * 1.7, 1.35);
      desiredVel += uHandVelocity * 0.8 * factor;
    }
  }

  // 4. Stable velocity integration (first-order relaxation)
  // Instead of second-order spring acceleration, relax current velocity toward desired flow velocity.
  // This completely eliminates high-frequency jitter, bounce, and instability.
  float dt = clamp(uDeltaTime, 0.001, 0.05);
  vel = mix(vel, desiredVel, 1.0 - exp(-7.0 * dt));

  // Cap to avoid extreme speeds
  float maxVel = 7.0;
  float velLen = length(vel);
  if (velLen > maxVel) {
    vel = (vel / velLen) * maxVel;
  }

  gl_FragColor = vec4(vel, 1.0);
}
