attribute vec3 aStart;
attribute vec3 aSphere;
attribute vec3 aTarget;
attribute float aSeed;
attribute float aBright;

uniform float uRise;
uniform float uMorph;
uniform float uTime;
uniform float uAngle;
uniform float uSpin;
uniform float uPixelRatio;
uniform float uStreak;
uniform float uSize;
uniform float uHold;
uniform float uViewScale;
uniform float uOriginY;
uniform float uOriginHalfWidth;
uniform float uPortraitScale;
uniform float uPortraitOffsetY;
uniform float uPortraitHeight;
uniform float uBottomFade;

varying float vStreak;
varying float vAlpha;

float easeOutCubic(float t) {
  float inv = 1.0 - t;
  return 1.0 - inv * inv * inv;
}

float easeInOutCubic(float t) {
  if (t < 0.5) {
    return 4.0 * t * t * t;
  }
  float inv = -2.0 * t + 2.0;
  return 1.0 - (inv * inv * inv) * 0.5;
}

vec3 rotateY(vec3 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

vec3 rotateZ(vec3 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
}

void main() {
  float seed2 = fract(sin(aSeed * 127.1) * 43758.5453);
  float seed3 = fract(sin(aSeed * 269.5) * 18432.1731);

  // Rise phase: per-particle delay (up to 35%) and speed variation
  float riseDelay = aSeed * 0.35;
  float riseDuration = mix(0.42, 1.0 - riseDelay, seed2);
  float riseT = clamp((uRise - riseDelay) / max(riseDuration, 0.001), 0.0, 1.0);
  float easedRise = easeOutCubic(riseT);

  vec3 startPos = vec3(
    aStart.x * uOriginHalfWidth,
    uOriginY + aStart.y,
    aStart.z
  );
  vec3 rotatedSphere = rotateY(aSphere, uAngle);
  vec3 risePos = mix(startPos, rotatedSphere, easedRise);

  // Gentle sideways sway on the way up that fades to 0 on arrival
  float swayFade = (1.0 - easedRise) * smoothstep(0.0, 0.12, riseT);
  float swayPhase = riseT * 6.2831853 * (1.0 + seed2) + aSeed * 6.2831853;
  risePos.x += sin(swayPhase) * 0.18 * swayFade;

  // Morph phase: cohesive sweeping peel + unified helical ribbon into the portrait
  float waveFactor = clamp(0.5 - aSphere.y * 0.25, 0.0, 1.0);
  float maxMorphDelay = 0.48;
  float morphDelay = mix(waveFactor, aSeed, 0.38) * maxMorphDelay;
  float morphDuration = mix(0.82, 1.0, seed2) * (1.0 - maxMorphDelay);
  float morphT = clamp((uMorph - morphDelay) / max(morphDuration, 0.001), 0.0, 1.0);
  float easedMorph = easeInOutCubic(morphT);

  vec3 targetPos = aTarget * uPortraitScale + vec3(0.0, uPortraitOffsetY, 0.0);
  vec3 pos = mix(risePos, targetPos, easedMorph);

  // Unified helical swirl (same sweep direction so drones flow like a ribbon)
  float arc = sin(3.14159265 * easedMorph) * (1.0 - step(1.0, easedMorph));
  float swirlStrength = 0.8 + 0.4 * seed3;
  float zSwirlAngle = 0.72 * swirlStrength * arc;
  float ySwirlAngle = 0.48 * swirlStrength * arc;

  pos = rotateZ(pos, zSwirlAngle);
  pos = rotateY(pos, ySwirlAngle);

  // Gentle outward 3D breathing arc mid-flight, scaled with portrait size
  float flightScale = mix(1.0, uPortraitScale, easedMorph);
  vec3 radialDir = normalize(vec3(pos.xy, 0.35) + vec3(0.0001));
  pos += radialDir * (0.38 * flightScale * swirlStrength * arc);
  pos.z += (seed2 - 0.3) * 0.55 * flightScale * arc;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float streak = uStreak * (1.0 - easedRise) * (1.0 - easedMorph) * smoothstep(0.0, 0.05, riseT);
  vStreak = streak;

  // Bottom fade across lowest portrait.bottomFade fraction
  float portraitV = clamp((aTarget.y / max(uPortraitHeight, 0.001)) + 0.5, 0.0, 1.0);
  float bottomFadeAlpha = smoothstep(0.0, max(uBottomFade, 0.0001), portraitV);
  vAlpha = mix(1.0, bottomFadeAlpha, easedMorph);

  float riseVisibility = mix(smoothstep(0.0, 0.04, riseT), 1.0, easedMorph);
  float portraitDotScale = aBright * min(uPortraitScale, 1.32) * bottomFadeAlpha;
  float dotScale = mix(1.0, portraitDotScale, easedMorph) * (1.0 + 0.12 * arc);
  float sphereShimmer = 0.12 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 6.2831853);
  float portraitShimmer = 0.14 * uHold * sin(uTime * (1.8 + aSeed * 3.2) + aSeed * 12.56637);
  float shimmer = 1.0 + mix(sphereShimmer, portraitShimmer, easedMorph);
  float dist = max(-mvPosition.z, 0.1);
  float basePointSize = uSize * dotScale * shimmer * uPixelRatio * uViewScale / dist;

  gl_PointSize = basePointSize * riseVisibility * (1.0 + streak * 2.5);
}
