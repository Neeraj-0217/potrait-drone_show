attribute vec3 aStart;
attribute vec3 aTarget;
attribute float aSeed;
attribute float aOrderX;

uniform float uText;
uniform float uTime;
uniform float uHold;
uniform float uPixelRatio;
uniform float uViewScale;
uniform float uTextHeight;
uniform float uTextCenterY;
uniform float uSize;

varying float vAlpha;

float easeOutCubic(float t) {
  float inv = 1.0 - t;
  return 1.0 - inv * inv * inv;
}

void main() {
  // Left-to-right cohesive reveal with subtle per-dot organic delay
  float delay = aOrderX * 0.52 + aSeed * 0.14;
  float duration = 1.0 - 0.66; // 0.34 normalized window per dot -> all finish by uText = 1.0
  float localT = clamp((uText - delay) / duration, 0.0, 1.0);
  float eased = easeOutCubic(localT);

  vec3 startWorld = vec3(
    aStart.x * uTextHeight,
    uTextCenterY + aStart.y * uTextHeight,
    aStart.z * uTextHeight
  );
  vec3 targetWorld = vec3(
    aTarget.x * uTextHeight,
    uTextCenterY + aTarget.y * uTextHeight,
    aTarget.z * uTextHeight
  );

  vec3 pos = mix(startWorld, targetWorld, eased);

  // Subtle ribbon wave perpendicular to travel that settles cleanly to 0
  float wave = sin(3.14159265 * eased) * (1.0 - step(1.0, eased));
  pos.y += sin(aOrderX * 8.0 + aSeed * 6.2831853) * 0.06 * uTextHeight * wave;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float fadeIn = smoothstep(0.0, 0.25, localT);
  vAlpha = fadeIn;

  // Match portrait warm-white shimmer once settled
  float shimmer = 1.0 + 0.14 * uHold * sin(uTime * (1.8 + aSeed * 3.2) + aSeed * 12.56637);
  float bloom = 1.0 + 0.22 * wave;

  if (localT <= 0.001) {
    gl_PointSize = 0.0;
  } else {
    float dist = max(-mvPosition.z, 0.1);
    gl_PointSize = uSize * bloom * shimmer * fadeIn * uPixelRatio * uViewScale / dist;
  }
}
