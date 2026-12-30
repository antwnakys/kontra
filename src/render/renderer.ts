import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: Quality[] = ['low', 'medium', 'high'];

interface QualityLevel {
  pixelRatio: number;
  bloom: boolean;
  shadows: boolean;
  /** Smooths edges when bloom is on. */
  samples: number;
}

const LEVELS: Record<Quality, QualityLevel> = {
  low: { pixelRatio: 1, bloom: false, shadows: false, samples: 0 },
  medium: { pixelRatio: 1.25, bloom: true, shadows: true, samples: 2 },
  high: { pixelRatio: 2, bloom: true, shadows: true, samples: 4 },
};

/** Draws the picture: tone mapping always, bloom and shadows depending on quality. */
export class GameRenderer {
  readonly webgl: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private level = LEVELS.medium;

  constructor(canvas: HTMLCanvasElement, private readonly scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    this.webgl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Film-like colours: bright lights roll off softly instead of clipping.
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.15;
    this.webgl.shadowMap.enabled = true;
  }

  setQuality(quality: Quality): void {
    this.level = LEVELS[quality];
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) object.castShadow = this.level.shadows;
    });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, this.level.pixelRatio));
    this.composer?.dispose();
    this.composer = this.level.bloom ? this.createComposer() : null;
    this.resize();
  }

  resize(): void {
    const { innerWidth: width, innerHeight: height } = window;
    this.webgl.setSize(width, height, false);
    this.composer?.setPixelRatio(this.webgl.getPixelRatio());
    this.composer?.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.webgl.render(this.scene, this.camera);
  }

  private createComposer(): EffectComposer {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, samples: this.level.samples,
    });
    const composer = new EffectComposer(this.webgl, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    // strength, radius, threshold: only real light sources should glow.
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.95));
    composer.addPass(new OutputPass());
    return composer;
  }
}
