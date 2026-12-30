import * as THREE from 'three';
import { createRandom } from '../random';
import { colorTexture } from '../textures';

/** Every facade texture shows this many windows across and floors up. */
export const FACADE_CELLS = 8;
const CELL_PIXELS = 128;
const SIZE = FACADE_CELLS * CELL_PIXELS;

/** Light from different homes: warm bulbs, white tubes, a blue television. */
const LIT_COLORS = ['#ffca7a', '#ffb659', '#ffe2b0', '#ffd591', '#cfe0ff', '#7fa8ff'];

type Context = CanvasRenderingContext2D;
type DrawCell = (color: Context, glow: Context, x: number, y: number, lit: string | null, random: () => number) => void;

export type FacadeKind = 'flats' | 'office' | 'neoclassical' | 'shops';

export function createFacadeMaterials(): Record<FacadeKind, THREE.MeshLambertMaterial> {
  return {
    flats: createFacade(11, 0.34, 0.9, '#c9c4b8', drawFlat),
    office: createFacade(12, 0.42, 0.75, '#9aa3ad', drawOffice),
    neoclassical: createFacade(13, 0.3, 0.9, '#d6cdbb', drawNeoclassical),
    shops: createFacade(14, 0.6, 1.25, '#8d8880', drawShop),
  };
}

function createFacade(
  seed: number, litShare: number, strength: number, wall: string, drawCell: DrawCell,
): THREE.MeshLambertMaterial {
  const random = createRandom(seed);
  let glowContext: Context | null = null;
  const glow = colorTexture(SIZE, SIZE, (context) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, SIZE, SIZE);
    glowContext = context;
  });
  const map = colorTexture(SIZE, SIZE, (context) => {
    context.fillStyle = wall;
    context.fillRect(0, 0, SIZE, SIZE);
    for (let row = 0; row < FACADE_CELLS; row++) {
      for (let column = 0; column < FACADE_CELLS; column++) {
        const lit = random() < litShare ? LIT_COLORS[Math.floor(random() * LIT_COLORS.length)]! : null;
        drawCell(context, glowContext!, column * CELL_PIXELS, row * CELL_PIXELS, lit, random);
      }
    }
  });
  return new THREE.MeshLambertMaterial({
    map, vertexColors: true, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: strength,
  });
}

/** Paints the same rectangle on the wall picture and, when lit, on the light picture. */
function pane(color: Context, glow: Context, x: number, y: number, w: number, h: number, lit: string | null): void {
  color.fillStyle = lit ?? '#1a2029';
  color.fillRect(x, y, w, h);
  if (!lit) return;
  const fade = glow.createLinearGradient(0, y, 0, y + h);
  fade.addColorStop(0, lit);
  fade.addColorStop(1, '#5a3c1c');
  glow.fillStyle = fade;
  glow.fillRect(x, y, w, h);
}

/** Polykatoikia: a balcony door with roller shutters, and a line for the floor. */
const drawFlat: DrawCell = (color, glow, x, y, lit, random) => {
  color.fillStyle = '#0002';
  color.fillRect(x, y + 118, CELL_PIXELS, 10);
  const wide = random() < 0.55;
  const w = wide ? 78 : 46;
  const left = x + (CELL_PIXELS - w) / 2;
  color.fillStyle = '#8b8578';
  color.fillRect(left - 5, y + 22, w + 10, 96);
  pane(color, glow, left, y + 27, w, 91, lit);
  // Roller shutters, more or less pulled down.
  const shutter = random() < 0.5 ? random() * 80 : 12;
  color.fillStyle = '#a59d8c';
  color.fillRect(left, y + 27, w, shutter);
  color.fillStyle = '#0002';
  for (let line = 0; line < shutter; line += 6) color.fillRect(left, y + 27 + line, w, 2);
  glow.fillStyle = '#000';
  glow.fillRect(left, y + 27, w, shutter);
  color.fillStyle = '#6d675b';
  color.fillRect(left + w / 2 - 2, y + 27, 4, 91);
  glow.fillRect(left + w / 2 - 2, y + 27, 4, 91);
  if (random() < 0.3) {
    // Air conditioner.
    color.fillStyle = '#d8d6cf';
    color.fillRect(x + 6, y + 90, 22, 16);
    color.fillStyle = '#777';
    color.fillRect(x + 9, y + 93, 11, 10);
  }
};

const drawOffice: DrawCell = (color, glow, x, y, lit) => {
  color.fillStyle = '#3a424c';
  color.fillRect(x, y + 24, CELL_PIXELS, 84);
  for (let i = 0; i < 2; i++) pane(color, glow, x + 4 + i * 62, y + 28, 58, 76, lit);
};

const drawNeoclassical: DrawCell = (color, glow, x, y, lit, random) => {
  color.fillStyle = '#efe8d8';
  color.fillRect(x, y + 112, CELL_PIXELS, 8);
  color.fillRect(x + 32, y + 14, 64, 98);
  // Small pediment above the window.
  color.beginPath();
  color.moveTo(x + 26, y + 18);
  color.lineTo(x + 64, y + 4);
  color.lineTo(x + 102, y + 18);
  color.fill();
  pane(color, glow, x + 42, y + 26, 44, 82, lit);
  color.fillStyle = '#efe8d8';
  color.fillRect(x + 62, y + 26, 4, 82);
  if (random() < 0.7) {
    // Wooden shutters folded to the sides.
    color.fillStyle = '#3f5a4c';
    color.fillRect(x + 14, y + 26, 20, 82);
    color.fillRect(x + 94, y + 26, 20, 82);
  }
};

/** Ground floor: lit shop windows, or closed metal shutters with graffiti. */
const drawShop: DrawCell = (color, glow, x, y, lit, random) => {
  color.fillStyle = '#4b4843';
  color.fillRect(x, y, CELL_PIXELS, CELL_PIXELS);
  if (lit) {
    pane(color, glow, x + 8, y + 40, 112, 80, lit);
    const sign = ['#ff5a4f', '#4fd1ff', '#7dff9a', '#ffd34f', '#ff7ad9'][Math.floor(random() * 5)]!;
    color.fillStyle = glow.fillStyle = sign;
    color.fillRect(x + 14, y + 14, 100, 15);
    glow.fillRect(x + 14, y + 14, 100, 15);
    color.fillStyle = glow.fillStyle = '#1b1510';
    for (let i = 0; i < 5; i++) {
      const height = 14 + random() * 30;
      color.fillRect(x + 14 + i * 21, y + 120 - height, 13, height);
      glow.fillRect(x + 14 + i * 21, y + 120 - height, 13, height);
    }
    return;
  }
  color.fillStyle = '#7d8084';
  color.fillRect(x + 6, y + 30, 116, 92);
  color.fillStyle = '#0003';
  for (let line = 0; line < 92; line += 7) color.fillRect(x + 6, y + 30 + line, 116, 2);
  color.lineWidth = 5;
  color.strokeStyle = `hsl(${random() * 360} 60% 55%)`;
  color.beginPath();
  color.moveTo(x + 20, y + 90);
  for (let i = 1; i < 6; i++) {
    color.quadraticCurveTo(x + 10 + i * 17, y + 50 + random() * 20, x + 20 + i * 16, y + 70 + random() * 35);
  }
  color.stroke();
};
