precision highp float;

uniform vec3 uColor;

varying float vAlpha;

void main() {
  if (vAlpha <= 0.001) {
    discard;
  }

  vec2 p = gl_PointCoord - vec2(0.5);
  float d = length(p) * 2.0;

  if (d >= 1.0) {
    discard;
  }

  float edgeFade = 1.0 - smoothstep(0.0, 1.0, d);
  float core = exp(-d * d * 8.0);
  float halo = pow(edgeFade, 2.4) * 0.35;
  float glow = clamp((core * 0.85 + halo) * smoothstep(1.0, 0.82, d), 0.0, 1.0) * vAlpha;

  gl_FragColor = vec4(uColor * glow, glow);
}
