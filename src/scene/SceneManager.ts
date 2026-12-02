import * as THREE from 'three';
import { config } from '../config';

export interface SceneMetrics {
  width: number;
  height: number;
  aspect: number;
  pixelRatio: number;
  viewHeightWorld: number;
  viewWidthWorld: number;
  viewScale: number;
  originY: number;
  originHalfWidth: number;
  portraitScale: number;
  portraitOffsetY: number;
}

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly formationGroup: THREE.Group;

  private readonly container: HTMLElement;
  private maxPixelRatio = 1.5;
  private portraitWidthWorld = config.portrait.heightWorld * 0.85;
  private portraitHeightWorld = config.portrait.heightWorld;
  private metrics: SceneMetrics;
  private readonly resizeListeners = new Set<(metrics: SceneMetrics) => void>();
  private readonly onResizeBound: () => void;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.formationGroup = new THREE.Group();
    this.scene.add(this.formationGroup);

    this.camera = new THREE.PerspectiveCamera(config.camera.fov, 1, 0.1, 200);

    this.container.appendChild(this.renderer.domElement);

    this.metrics = this.updateLayout();
    this.onResizeBound = () => {
      this.metrics = this.updateLayout();
      for (const listener of this.resizeListeners) {
        listener(this.metrics);
      }
    };
    window.addEventListener('resize', this.onResizeBound);
  }

  onResize(listener: (metrics: SceneMetrics) => void): () => void {
    this.resizeListeners.add(listener);
    return () => {
      this.resizeListeners.delete(listener);
    };
  }

  getMetrics(): SceneMetrics {
    return this.metrics;
  }

  setMaxPixelRatio(ratio: number): void {
    this.maxPixelRatio = ratio;
    this.metrics = this.updateLayout();
    for (const listener of this.resizeListeners) {
      listener(this.metrics);
    }
  }

  setPortraitSize(widthWorld: number, heightWorld: number): void {
    if (widthWorld <= 0 || heightWorld <= 0) return;
    this.portraitWidthWorld = widthWorld;
    this.portraitHeightWorld = heightWorld;
    this.metrics = this.updateLayout();
    for (const listener of this.resizeListeners) {
      listener(this.metrics);
    }
  }

  getPixelRatio(): number {
    return this.metrics.pixelRatio;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private updateLayout(): SceneMetrics {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const aspect = width / height;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);

    this.camera.fov = config.camera.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const fovRad = THREE.MathUtils.degToRad(config.camera.fov);
    const halfTan = Math.tan(fovRad * 0.5);

    const formationHeight = config.portrait.heightWorld;
    const formationWidth = Math.max(config.sphere.radius * 2, formationHeight);

    const distForHeight = formationHeight / (2 * config.camera.formationScreenHeight * halfTan);
    const maxWidthFraction = 0.85;
    const distForWidth = formationWidth / (2 * maxWidthFraction * aspect * halfTan);
    const distance = Math.max(distForHeight, distForWidth);

    this.camera.position.set(0, 0, distance);
    this.camera.lookAt(0, 0, 0);

    const viewHeightWorld = 2 * distance * halfTan;
    const viewWidthWorld = viewHeightWorld * aspect;

    // Position the formation center at formationCenterFromBottom of the viewport height.
    const centerOffsetFraction = config.camera.formationCenterFromBottom - 0.5;
    this.formationGroup.position.set(0, centerOffsetFraction * viewHeightWorld, 0);

    // World coordinates inside formationGroup for the top of the skyline.
    const originY = (config.skyline.heightFraction - config.camera.formationCenterFromBottom) * viewHeightWorld;
    const originHalfWidth = viewWidthWorld * 0.5;
    const viewScale = height / (2 * halfTan);

    // Portrait framing decoupled from sphere framing using real baked dimensions
    const scaleForHeight =
      (viewHeightWorld * config.portrait.screenHeight) / Math.max(this.portraitHeightWorld, 0.001);
    const scaleForWidth =
      (viewWidthWorld * config.portrait.maxWidthFraction) /
      Math.max(this.portraitWidthWorld, 0.001);
    const portraitScale = Math.min(scaleForHeight, scaleForWidth);
    const portraitOffsetY =
      (config.portrait.centerFromBottom - config.camera.formationCenterFromBottom) * viewHeightWorld;

    return {
      width,
      height,
      aspect,
      pixelRatio,
      viewHeightWorld,
      viewWidthWorld,
      viewScale,
      originY,
      originHalfWidth,
      portraitScale,
      portraitOffsetY,
    };
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    this.resizeListeners.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
