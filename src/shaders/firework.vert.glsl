attribute vec2 aBurstOrigin;
attribute vec3 aColor;
attribute float aLaunchAt;
attribute vec3 aDir;
attribute float aSpeed;
attribute float aSeed;
attribute float aRadius;
attribute float aDroop;
attribute float aKind; // 0.0 = launch streak, 1.0 = spark, 2.0 = flash

uniform float uFxTime;
uniform float uTime;
uniform float uPixelRatio;
uniform float uViewScale;
uniform float uViewHalfWidth;
uniform float uViewHalfHeight;
uniform float uOriginY;
uniform float uLaunchDuration;
uniform float uBurstLife;
uniform float uPeakIntensity;
uniform float uGravity;
uniform float uDrag;
uniform float uSparkSize;

varying vec3 vColor;
varying float vAlpha;
varying float vStreak;
varying float vKind;

float easeOutCubic(float t) {
  float inv = 1.0 - t;
  return 1.0 - inv * inv * inv;
}

void main() {
  vColor = aColor;
  vKind = aKind;
  vStreak = 0.0;
  vAlpha = 0.0;

  float burstX = (aBurstOrigin.x - 0.5) * 2.0 * uViewHalfWidth;
  float burstY = (aBurstOrigin.y - 0.5) * 2.0 * uViewHalfHeight;
  float burstZ = -0.6;

  vec3 pos = vec3(0.0, -999.0, -10.0);
  float pointSize = 0.0;

  float tFromLaunch = uFxTime - aLaunchAt;

  if (aKind < 0.5) {
    // Launch streak: rises from just above skyline to burst origin
    if (tFromLaunch >= 0.0 && tFromLaunch <= uLaunchDuration) {
      float p = clamp(tFromLaunch / max(uLaunchDuration, 0.001), 0.0, 1.0);
      float eased = easeOutCubic(p);

      float startY = uOriginY + 0.02;
      pos = vec3(
        burstX + (aSeed - 0.5) * 0.06 * (1.0 - eased),
        mix(startY, burstY, eased),
        burstZ
      );

      float fadeIn = smoothstep(0.0, 0.08, p);
      float fadeOut = 1.0 - smoothstep(0.75, 1.0, p);
      vAlpha = uPeakIntensity * 0.95 * fadeIn * fadeOut;
      vStreak = mix(0.95, 0.25, eased);
      pointSize = uSparkSize * 1.15 * (1.0 + vStreak * 2.5);
    }
  } else if (aKind < 1.5) {
    // Explosion sparks: spherical shell with exponential drag and gravity droop
    float tBurst = tFromLaunch - uLaunchDuration;
    if (tBurst >= 0.0 && tBurst <= uBurstLife) {
      float life = clamp(tBurst / max(uBurstLife, 0.001), 0.0, 1.0);

      float maxTravel = aRadius * (uViewHalfHeight * 2.0);
      float maxDragDenom = max(1.0 - exp(-uDrag * uBurstLife), 0.001);
      float dragFactor = (1.0 - exp(-uDrag * tBurst)) / maxDragDenom;

      vec3 offset = aDir * (maxTravel * aSpeed * dragFactor);
      offset.y -= 0.5 * uGravity * aDroop * (tBurst * tBurst) * (uViewHalfHeight * 2.0 * 0.14);

      pos = vec3(burstX, burstY, burstZ) + offset;

      float fadeIn = smoothstep(0.0, 0.04, life);
      float fadeOut = pow(1.0 - life, 1.45);
      float twinklePhase = uTime * (15.0 + aSeed * 18.0) + aSeed * 43.0;
      float twinkle = mix(1.0, 0.58 + 0.42 * sin(twinklePhase), smoothstep(0.42, 0.88, life));

      vAlpha = uPeakIntensity * fadeIn * fadeOut * twinkle;
      float shrink = mix(1.0, 0.28, life);
      pointSize = uSparkSize * (0.72 + 0.52 * aSeed) * shrink * twinkle;
    }
  } else {
    // Brief soft explosion flash
    float flashDuration = 0.36;
    float tBurst = tFromLaunch - uLaunchDuration;
    if (tBurst >= 0.0 && tBurst <= flashDuration) {
      float p = clamp(tBurst / flashDuration, 0.0, 1.0);
      pos = vec3(burstX, burstY, burstZ);
      float fade = (1.0 - p);
      vAlpha = uPeakIntensity * 0.38 * fade * fade;
      pointSize = uSparkSize * 4.2 * (0.8 + 0.6 * p);
    }
  }

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  if (pointSize <= 0.0 || vAlpha <= 0.001) {
    gl_PointSize = 0.0;
  } else {
    float dist = max(-mvPosition.z, 0.1);
    gl_PointSize = pointSize * uPixelRatio * uViewScale / dist;
  }
}
