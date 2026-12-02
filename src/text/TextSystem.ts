import * as THREE from 'three';
import { config, type QualityTier } from '../config';
import { textToPoints } from '../utils/textToPoints';
import vertexShader from '../shaders/text.vert.glsl?raw';
import fragmentShader from '../shaders/text.frag.glsl?raw';

export interface TextUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uText: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uHold: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
  uViewScale: THREE.IUniform<number>;
  uTextHeight: THREE.IUniform<number>;
  uTextCenterY: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
}

export class TextSystem {
  readonly count: number;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly points: THREE.Points;
  readonly uniforms: TextUniforms;

  private aspectRatio = 1.0;
  private hasText = false;
  private lastPixelRatio = 1.0;
  private lastViewScale = 500.0;
  private lastViewWidthWorld = 10.0;
  private lastViewHeightWorld = 8.0;

  constructor(tier: QualityTier) {
    this.count = config.text.dotCount[tier];

    const targets = new Float32Array(this.count * 3);
    const starts = new Float32Array(this.count * 3);
    const seeds = new Float32Array(this.count);
    const orderX = new Float32Array(this.count);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(targets, 3));
    this.geometry.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
    this.geometry.setAttribute('aTarget', new THREE.BufferAttribute(targets, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.geometry.setAttribute('aOrderX', new THREE.BufferAttribute(orderX, 1));

    this.uniforms = {
      uText: { value: 0.0 },
      uTime: { value: 0.0 },
      uHold: { value: 0.0 },
      uPixelRatio: { value: 1.0 },
      uViewScale: { value: 500.0 },
      uTextHeight: { value: 0.5 },
      uTextCenterY: { value: -2.0 },
      uSize: { value: config.text.dotSize },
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
    this.points.renderOrder = 2;
    this.points.visible = false;
  }

  hasActiveText(): boolean {
    return this.hasText;
  }

  setText(rawText: string): boolean {
    const trimmed = rawText.trim().slice(0, config.text.maxLength);
    if (!trimmed) {
      this.hasText = false;
      this.uniforms.uText.value = 0.0;
      this.points.visible = false;
      return false;
    }

    const data = textToPoints(trimmed, this.count);
    this.aspectRatio = data.aspectRatio;
    this.hasText = true;

    const targetAttr = this.geometry.getAttribute('aTarget') as THREE.BufferAttribute;
    const startAttr = this.geometry.getAttribute('aStart') as THREE.BufferAttribute;
    const seedAttr = this.geometry.getAttribute('aSeed') as THREE.BufferAttribute;
    const orderAttr = this.geometry.getAttribute('aOrderX') as THREE.BufferAttribute;

    (targetAttr.array as Float32Array).set(data.targets);
    (startAttr.array as Float32Array).set(data.starts);
    (seedAttr.array as Float32Array).set(data.seeds);
    (orderAttr.array as Float32Array).set(data.orderX);

    targetAttr.needsUpdate = true;
    startAttr.needsUpdate = true;
    seedAttr.needsUpdate = true;
    orderAttr.needsUpdate = true;

    this.applyViewportMetrics();
    return true;
  }

  setViewportMetrics(
    pixelRatio: number,
    viewScale: number,
    viewWidthWorld: number,
    viewHeightWorld: number
  ): void {
    this.lastPixelRatio = pixelRatio;
    this.lastViewScale = viewScale;
    this.lastViewWidthWorld = viewWidthWorld;
    this.lastViewHeightWorld = viewHeightWorld;
    this.applyViewportMetrics();
  }

  private applyViewportMetrics(): void {
    const maxHeightFromHeight = this.lastViewHeightWorld * config.text.heightFraction;
    const maxHeightFromWidth =
      (this.lastViewWidthWorld * config.text.maxWidthFraction) /
      Math.max(this.aspectRatio, 0.1);
    const textHeight = Math.min(maxHeightFromHeight, maxHeightFromWidth);

    this.uniforms.uPixelRatio.value = this.lastPixelRatio;
    this.uniforms.uViewScale.value = this.lastViewScale;
    this.uniforms.uTextHeight.value = textHeight;
    this.uniforms.uTextCenterY.value =
      (config.text.centerFromBottom - 0.5) * this.lastViewHeightWorld;
  }

  update(elapsedTime: number, hold: number): void {
    this.uniforms.uTime.value = elapsedTime;
    this.uniforms.uHold.value = hold;
  }

  setVisible(visible: boolean): void {
    this.points.visible = visible && this.hasText;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
