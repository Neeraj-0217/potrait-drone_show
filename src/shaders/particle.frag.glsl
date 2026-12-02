precision highp float;

uniform vec3 uColor;

varying float vStreak;
varying float vAlpha;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);

  float stretch = 1.0 + vStreak * 2.5;
  vec2 scaledP = vec2(p.x * stretch, p.y);
  float d = length(scaledP) * 2.0;

  if (d >= 1.0 || vAlpha <= 0.001) {
    discard;
  }

  float edgeFade = 1.0 - smoothstep(0.0, 1.0, d);
  float core = exp(-d * d * 8.0);
  float halo = pow(edgeFade, 2.4) * 0.35;

  // When streaking upward, brighten the top head and fade the trailing tail
  float headBias = mix(1.0, clamp(0.75 - p.y * 1.2, 0.12, 1.35), clamp(vStreak, 0.0, 1.0));
  float glow = clamp((core * 0.85 + halo) * headBias * smoothstep(1.0, 0.82, d), 0.0, 1.0);
  glow *= vAlpha;

  gl_FragColor = vec4(uColor * glow, glow);
}
