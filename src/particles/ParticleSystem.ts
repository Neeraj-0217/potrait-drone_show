import * as THREE from 'three';
import { config } from '../config';
import type { PortraitPointData } from '../utils/imageToPoints';
import vertexShader from '../shaders/particle.vert.glsl?raw';
import fragmentShader from '../shaders/particle.frag.glsl?raw';

export interface ParticleUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uRise: THREE.IUniform<number>;
  uMorph: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uAngle: THREE.IUniform<number>;
  uSpin: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uStreak: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
  uHold: THREE.IUniform<number>;
  uViewScale: THREE.IUniform<number>;
  uOriginY: THREE.IUniform<number>;
  uOriginHalfWidth: THREE.IUniform<number>;
  uPortraitScale: THREE.IUniform<number>;
  uPortraitOffsetY: THREE.IUniform<number>;
  uPortraitHeight: THREE.IUniform<number>;
  uBottomFade: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
}

export class ParticleSystem {
  readonly count: number;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly points: THREE.Points;
  readonly uniforms: ParticleUniforms;
  private angle = 0;

  constructor(count: number = config.dots.medium) {
    this.count = count;
    this.geometry = new THREE.BufferGeometry();

    const startPositions = new Float32Array(count * 3);
    const spherePositions = new Float32Array(count * 3);
    const targetPositions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const brights = new Float32Array(count);

    // Fibonacci sphere distribution for even coverage without pole clumping
    const radius = config.sphere.radius;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2;
      const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;

      const px = Math.cos(theta) * rAtY * radius;
      const py = y * radius;
      const pz = Math.sin(theta) * rAtY * radius;

      const idx = i * 3;
      // Normalized start positions: x in [-1, 1], small negative y offset behind skyline, random z depth
      startPositions[idx] = Math.random() * 2 - 1;
      startPositions[idx + 1] = -0.15 - Math.random() * 0.3;
      startPositions[idx + 2] = (Math.random() - 0.5) * 2.0;

      spherePositions[idx] = px;
      spherePositions[idx + 1] = py;
      spherePositions[idx + 2] = pz;

      targetPositions[idx] = px;
      targetPositions[idx + 1] = py;
      targetPositions[idx + 2] = pz;

      seeds[i] = Math.random();
      brights[i] = 1.0;
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(spherePositions, 3));
    this.geometry.setAttribute('aStart', new THREE.BufferAttribute(startPositions, 3));
    this.geometry.setAttribute('aSphere', new THREE.BufferAttribute(spherePositions, 3));
    this.geometry.setAttribute('aTarget', new THREE.BufferAttribute(targetPositions, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.geometry.setAttribute('aBright', new THREE.BufferAttribute(brights, 1));

    this.uniforms = {
      uRise: { value: 1.0 },
      uMorph: { value: 0.0 },
      uTime: { value: 0.0 },
      uAngle: { value: 0.0 },
      uSpin: { value: 1.0 },
      uPixelRatio: { value: 1.0 },
      uStreak: { value: 1.0 },
      uSize: { value: 0.075 },
      uHold: { value: 0.0 },
      uViewScale: { value: 500.0 },
      uOriginY: { value: -3.0 },
      uOriginHalfWidth: { value: 6.0 },
      uPortraitScale: { value: 1.0 },
      uPortraitOffsetY: { value: 0.0 },
      uPortraitHeight: { value: config.portrait.heightWorld },
      uBottomFade: { value: config.portrait.bottomFade },
      uColor: { value: new THREE.Color(config.colors.dot) },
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
    this.points.renderOrder = 1;
  }

  setViewportMetrics(
    pixelRatio: number,
    viewScale: number,
    originY: number,
    originHalfWidth: number,
    portraitScale: number,
    portraitOffsetY: number
  ): void {
    this.uniforms.uPixelRatio.value = pixelRatio;
    this.uniforms.uViewScale.value = viewScale;
    this.uniforms.uOriginY.value = originY;
    this.uniforms.uOriginHalfWidth.value = originHalfWidth;
    this.uniforms.uPortraitScale.value = portraitScale;
    this.uniforms.uPortraitOffsetY.value = portraitOffsetY;
  }

  update(delta: number, elapsedTime: number): void {
    this.angle += delta * config.sphere.spinSpeed * this.uniforms.uSpin.value;
    this.uniforms.uAngle.value = this.angle;
    this.uniforms.uTime.value = elapsedTime;
  }

  resetAngle(): void {
    this.angle = 0;
    this.uniforms.uAngle.value = 0;
  }

  setPortrait(points: PortraitPointData): void {
    const targetAttr = this.geometry.getAttribute('aTarget') as THREE.BufferAttribute;
    const brightAttr = this.geometry.getAttribute('aBright') as THREE.BufferAttribute;

    (targetAttr.array as Float32Array).set(points.positions);
    (brightAttr.array as Float32Array).set(points.brightness);

    targetAttr.needsUpdate = true;
    brightAttr.needsUpdate = true;

    this.uniforms.uPortraitHeight.value = points.heightWorld;
  }

  setVisible(visible: boolean): void {
    this.points.visible = visible;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
