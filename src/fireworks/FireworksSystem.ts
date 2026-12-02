import * as THREE from 'three';
import { config, type QualityTier } from '../config';
import vertexShader from '../shaders/firework.vert.glsl?raw';
import fragmentShader from '../shaders/firework.frag.glsl?raw';

export interface FireworkUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uFxTime: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uViewScale: THREE.IUniform<number>;
  uViewHalfWidth: THREE.IUniform<number>;
  uViewHalfHeight: THREE.IUniform<number>;
  uOriginY: THREE.IUniform<number>;
  uLaunchDuration: THREE.IUniform<number>;
  uBurstLife: THREE.IUniform<number>;
  uPeakIntensity: THREE.IUniform<number>;
  uGravity: THREE.IUniform<number>;
  uDrag: THREE.IUniform<number>;
  uSparkSize: THREE.IUniform<number>;
}

export class FireworksSystem {
  readonly totalParticles: number;
  readonly totalDuration: number;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly points: THREE.Points;
  readonly uniforms: FireworkUniforms;

  constructor(tier: QualityTier) {
    const bursts = config.fireworks.bursts;
    const sparksPerBurst = config.fireworks.particlesPerBurst[tier];
    // Per burst: 1 launch streak + sparksPerBurst sparks + 1 flash
    const perBurstTotal = 1 + sparksPerBurst + 1;
    this.totalParticles = bursts.length * perBurstTotal;

    let maxEnd = 0;
    for (let i = 0; i < bursts.length; i++) {
      const end =
        bursts[i].launchAt + config.fireworks.launchDuration + config.fireworks.burstLife;
      if (end > maxEnd) maxEnd = end;
    }
    this.totalDuration = maxEnd;

    const positions = new Float32Array(this.totalParticles * 3);
    const origins = new Float32Array(this.totalParticles * 2);
    const colors = new Float32Array(this.totalParticles * 3);
    const launchAts = new Float32Array(this.totalParticles);
    const dirs = new Float32Array(this.totalParticles * 3);
    const speeds = new Float32Array(this.totalParticles);
    const seeds = new Float32Array(this.totalParticles);
    const radii = new Float32Array(this.totalParticles);
    const droops = new Float32Array(this.totalParticles);
    const kinds = new Float32Array(this.totalParticles);

    const paletteColors = {
      purple: new THREE.Color(config.fireworks.palette.purple),
      lightBlue: new THREE.Color(config.fireworks.palette.lightBlue),
      yellow: new THREE.Color(config.fireworks.palette.yellow),
    };

    let pIdx = 0;
    const writeParticle = (
      ox: number,
      oy: number,
      color: THREE.Color,
      launchAt: number,
      dx: number,
      dy: number,
      dz: number,
      speed: number,
      seed: number,
      radius: number,
      droop: number,
      kind: number
    ): void => {
      const i2 = pIdx * 2;
      const i3 = pIdx * 3;
      positions[i3] = 0;
      positions[i3 + 1] = 0;
      positions[i3 + 2] = 0;

      origins[i2] = ox;
      origins[i2 + 1] = oy;

      colors[i3] = color.r;
      colors[i3 + 1] = color.g;
      colors[i3 + 2] = color.b;

      launchAts[pIdx] = launchAt;

      dirs[i3] = dx;
      dirs[i3 + 1] = dy;
      dirs[i3 + 2] = dz;

      speeds[pIdx] = speed;
      seeds[pIdx] = seed;
      radii[pIdx] = radius;
      droops[pIdx] = droop;
      kinds[pIdx] = kind;
      pIdx += 1;
    };

    for (let b = 0; b < bursts.length; b++) {
      const burst = bursts[b];
      const baseColor = paletteColors[burst.color];

      // 0: Launch streak
      writeParticle(
        burst.x,
        burst.y,
        baseColor,
        burst.launchAt,
        0,
        1,
        0,
        1,
        Math.random(),
        burst.radius,
        burst.droop,
        0.0
      );

      // 1: Spherical shell sparks
      for (let s = 0; s < sparksPerBurst; s++) {
        // Uniform unit sphere direction
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const rPlane = Math.sqrt(Math.max(0, 1 - u * u));
        const dx = Math.cos(theta) * rPlane;
        const dy = u;
        const dz = Math.sin(theta) * rPlane;

        // Emphasize outer shell with a subtle inner spread
        const speed = 0.55 + Math.pow(Math.random(), 0.55) * 0.55;
        writeParticle(
          burst.x,
          burst.y,
          baseColor,
          burst.launchAt,
          dx,
          dy,
          dz,
          speed,
          Math.random(),
          burst.radius,
          burst.droop,
          1.0
        );
      }

      // 2: Brief explosion flash
      writeParticle(
        burst.x,
        burst.y,
        baseColor,
        burst.launchAt,
        0,
        0,
        0,
        0,
        Math.random(),
        burst.radius,
        burst.droop,
        2.0
      );
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aBurstOrigin', new THREE.BufferAttribute(origins, 2));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this.geometry.setAttribute('aLaunchAt', new THREE.BufferAttribute(launchAts, 1));
    this.geometry.setAttribute('aDir', new THREE.BufferAttribute(dirs, 3));
    this.geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.geometry.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    this.geometry.setAttribute('aDroop', new THREE.BufferAttribute(droops, 1));
    this.geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    this.uniforms = {
      uFxTime: { value: 0.0 },
      uTime: { value: 0.0 },
      uPixelRatio: { value: 1.0 },
      uViewScale: { value: 500.0 },
      uViewHalfWidth: { value: 7.0 },
      uViewHalfHeight: { value: 4.0 },
      uOriginY: { value: -2.8 },
      uLaunchDuration: { value: config.fireworks.launchDuration },
      uBurstLife: { value: config.fireworks.burstLife },
      uPeakIntensity: { value: config.fireworks.peakIntensity },
      uGravity: { value: config.fireworks.gravity },
      uDrag: { value: config.fireworks.drag },
      uSparkSize: { value: 0.056 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      premultipliedAlpha: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 0;
    this.points.visible = false;
  }

  setViewportMetrics(
    pixelRatio: number,
    viewScale: number,
    viewWidthWorld: number,
    viewHeightWorld: number
  ): void {
    this.uniforms.uPixelRatio.value = pixelRatio;
    this.uniforms.uViewScale.value = viewScale;
    this.uniforms.uViewHalfWidth.value = viewWidthWorld * 0.5;
    this.uniforms.uViewHalfHeight.value = viewHeightWorld * 0.5;
    this.uniforms.uOriginY.value = (config.skyline.heightFraction - 0.5) * viewHeightWorld;
  }

  setVisible(visible: boolean): void {
    this.points.visible = visible;
  }

  update(elapsedTime: number): void {
    this.uniforms.uTime.value = elapsedTime;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
