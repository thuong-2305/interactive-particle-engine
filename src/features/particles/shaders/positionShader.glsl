uniform float uDeltaTime;
uniform float uFormationMode;
uniform float uTime;
uniform vec3 uPalm;

float hash(float n) {
  return fract(sin(n) * 43758.5453123);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  
  vec4 tmpPos = texture2D(texturePosition, uv);
  vec4 tmpVel = texture2D(textureVelocity, uv);
  
  vec3 pos = tmpPos.xyz;
  vec3 vel = tmpVel.xyz;
  
  float dt = clamp(uDeltaTime, 0.001, 0.05);
  pos += vel * dt;
  
  // 1. Y-wrap logic in LIGHT RAIN mode (uFormationMode == 2.0)
  if (uFormationMode > 1.5 && uFormationMode < 2.5) {
    if (pos.y < -5.5) {
      pos.y = 5.5;
      
      // Calculate a unique seed per particle (grid-size independent)
      float id = uv.x * 12.9898 + uv.y * 78.233;
      float randX = hash(id + uTime * 0.13);
      float randZ = hash(id * 2.3 + uTime * 0.27);
      
      pos.x = (randX - 0.5) * 10.0;
      pos.z = (randZ - 0.5) * 2.0;
    }
  }
  
  // 2. Radial wrap logic for innermost layer (layerIndex = 0) light rays
  float layerIndexFloat = floor(tmpPos.w);
  if (layerIndexFloat == 0.0 && uFormationMode < 1.5) {
    float currentRadius = length(pos.xy);
    if (currentRadius > 2.05) {
      // Reset back to a tiny circle near center
      float id = uv.x * 12.9898 + uv.y * 78.233;
      float randAngle = hash(id + uTime * 0.17) * 6.28318;
      pos.x = cos(randAngle) * 0.05;
      pos.y = sin(randAngle) * 0.05;
      pos.z = 0.0;
    }
  }

  // 3. Radial wrap/reset logic in EXPLOSION/BLAST mode (uFormationMode == 3.0)
  if (uFormationMode > 2.5 && uFormationMode < 3.5) {
    vec3 relativePos = pos - uPalm;
    float currentRadius = length(relativePos.xy);
    if (currentRadius > 2.8) {
      // Reset back to the palm position with a unique random angle
      float id = uv.x * 12.9898 + uv.y * 78.233;
      float randAngle = hash(id + uTime * 0.23) * 6.28318;
      pos.x = uPalm.x + cos(randAngle) * 0.05;
      pos.y = uPalm.y + sin(randAngle) * 0.05;
      pos.z = uPalm.z;
    }
  }
  
  gl_FragColor = vec4(pos, tmpPos.w);
}
