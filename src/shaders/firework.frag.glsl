precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vStreak;
varying float vKind;

void main() {
  if (vAlpha <= 0.001) {
    discard;
  }

  vec2 p = gl_PointCoord - vec2(0.5);
  float stretch = 1.0 + vStreak * 2.5;
  vec2 scaledP = vec2(p.x * stretch, p.y);
  float d = length(scaledP) * 2.0;

  if (d >= 1.0) {
    discard;
  }

  float edgeFade = 1.0 - smoothstep(0.0, 1.0, d);
  float glow = 0.0;
  vec3 finalColor = vColor;

  if (vKind > 1.5) {
    // Soft wide flash halo
    glow = exp(-d * d * 4.2) * smoothstep(1.0, 0.72, d) * vAlpha;
    finalColor = mix(vColor, vec3(1.0, 0.98, 0.94), 0.35);
  } else {
    float core = exp(-d * d * 10.0);
    float halo = pow(edgeFade, 2.3) * 0.42;
    float headBias = mix(1.0, clamp(0.75 - p.y * 1.2, 0.12, 1.35), clamp(vStreak, 0.0, 1.0));
    glow = clamp((core * 0.9 + halo) * headBias * smoothstep(1.0, 0.82, d), 0.0, 1.0) * vAlpha;

    // Slightly whiter core fading into burst color
    finalColor = mix(vColor, vec3(1.0, 0.98, 0.95), core * 0.72);
  }

  gl_FragColor = vec4(finalColor * glow, glow);
}
