import * as THREE from 'three';

/** Where the big number sits in the dashboard picture, in pixels. */
const NUMBER = { x: 600, y: 118, width: 190, height: 118 };

/** Redraws the speed on the car's own screen. */
export class Dashboard {
  private readonly context: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private shown = -1;

  constructor(material: THREE.MeshStandardMaterial) {
    const original = material.emissiveMap!;
    const image = original.image as CanvasImageSource & { width: number; height: number };
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is not available');
    context.drawImage(image, 0, 0);
    this.context = context;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.flipY = original.flipY;
    this.texture.colorSpace = original.colorSpace;
    this.texture.channel = original.channel;
    this.texture.offset.copy(original.offset);
    this.texture.repeat.copy(original.repeat);
    this.texture.rotation = original.rotation;
    this.texture.wrapS = original.wrapS;
    this.texture.wrapT = original.wrapT;
    material.emissiveMap = this.texture;
  }

  show(kmh: number): void {
    if (kmh === this.shown) return;
    this.shown = kmh;
    const { context } = this;
    const { x, y, width, height } = NUMBER;
    context.fillStyle = '#000';
    context.fillRect(x - width / 2, y - height / 2, width, height);
    context.fillStyle = '#fff';
    context.font = 'bold 104px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(kmh), x, y + 4, width);
    this.texture.needsUpdate = true;
  }
}
