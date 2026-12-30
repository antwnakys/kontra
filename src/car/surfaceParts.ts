import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void;

interface PatchPlace {
  position: [number, number, number];
  /** Width, height and how deep it searches for the surface. */
  size: [number, number, number];
  facing: 'front' | 'rear';
}

export interface SurfaceParts {
  group: THREE.Group;
  rearLights: THREE.MeshStandardMaterial;
  reverseLights: THREE.MeshStandardMaterial;
}

/**
 * Grille and rear lights. Each one is cut from the bodywork's own triangles and
 * laid on top, so it follows the curves exactly.
 */
export function addSurfaceParts(parent: THREE.Group, bodywork: THREE.Mesh): SurfaceParts {
  const group = new THREE.Group();
  parent.add(group);
  const add = (material: THREE.Material, { position, size, facing }: PatchPlace) => {
    const orientation = new THREE.Euler(0, facing === 'front' ? Math.PI : 0, 0);
    const geometry = new DecalGeometry(
      bodywork, new THREE.Vector3(...position), orientation, new THREE.Vector3(...size),
    );
    group.add(new THREE.Mesh(geometry, material));
  };

  add(createPatchMaterial(1024, 256, drawGrille, { roughness: 0.5 }), {
    position: [0, -0.39, -2.05], size: [1.24, 0.27, 0.7], facing: 'front',
  });

  const housing = createPatchMaterial(1024, 128, drawLightHousing, { roughness: 0.12 });
  const rear: PatchPlace = { position: [0, 0.03, 1.75], size: [1.62, 0.17, 0.7], facing: 'rear' };
  add(housing, rear);
  const rearLights = createPatchMaterial(1024, 128, drawLightBar, {
    color: 0x300000, emissive: 0xff0004, roughness: 0.2, polygonOffsetFactor: -8,
  });
  add(rearLights, rear);
  const reverseLights = createPatchMaterial(1024, 128, drawReverseLights, {
    color: 0x9a9a9a, roughness: 0.2, polygonOffsetFactor: -8,
  });
  add(reverseLights, rear);
  return { group, rearLights, reverseLights };
}

/** A material that is only visible where `draw` paints something. */
function createPatchMaterial(
  width: number,
  height: number,
  draw: Draw,
  options: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  draw(context, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    // Pulls the patch slightly towards the camera so it does not flicker.
    polygonOffset: true,
    polygonOffsetFactor: -4,
    ...options,
  });
}

const drawGrille: Draw = (context, width, height) => {
  const outline = new Path2D();
  outline.moveTo(width * 0.06, height * 0.12);
  outline.quadraticCurveTo(width * 0.5, height * 0.02, width * 0.94, height * 0.12);
  outline.quadraticCurveTo(width * 0.99, height * 0.14, width * 0.97, height * 0.3);
  outline.lineTo(width * 0.86, height * 0.9);
  outline.quadraticCurveTo(width * 0.5, height * 0.99, width * 0.14, height * 0.9);
  outline.lineTo(width * 0.03, height * 0.3);
  outline.quadraticCurveTo(width * 0.01, height * 0.14, width * 0.06, height * 0.12);
  context.fillStyle = '#020203';
  context.fill(outline);

  context.save();
  context.clip(outline);
  context.strokeStyle = '#33373f';
  context.lineWidth = 4;
  const radius = 15;
  const stepX = radius * Math.sqrt(3);
  for (let row = 0; row * radius * 1.5 < height + radius; row++) {
    for (let x = row % 2 ? stepX / 2 : 0; x < width + radius; x += stepX) {
      context.beginPath();
      for (let corner = 0; corner < 6; corner++) {
        const angle = Math.PI / 6 + (corner * Math.PI) / 3;
        context.lineTo(x + radius * Math.cos(angle), row * radius * 1.5 + radius * Math.sin(angle));
      }
      context.closePath();
      context.stroke();
    }
  }
  context.restore();
  context.strokeStyle = '#15171b';
  context.lineWidth = 12;
  context.stroke(outline);
};

const drawLightHousing: Draw = (context, width, height) => {
  context.fillStyle = '#050506';
  context.beginPath();
  context.roundRect(6, height * 0.1, width - 12, height * 0.8, height * 0.36);
  context.fill();
};

const drawLightBar: Draw = (context, width, height) => {
  context.fillStyle = '#ffffff';
  // A thin line across the car that opens into three slanted blocks on each side.
  context.fillRect(width * 0.05, height * 0.24, width * 0.9, height * 0.12);
  for (const mirror of [false, true]) {
    context.save();
    if (mirror) {
      context.translate(width, 0);
      context.scale(-1, 1);
    }
    for (let i = 0; i < 3; i++) {
      const x = width * (0.045 + i * 0.066);
      context.beginPath();
      context.moveTo(x, height * 0.46);
      context.lineTo(x + width * 0.053, height * 0.46);
      context.lineTo(x + width * 0.066, height * 0.76);
      context.lineTo(x + width * 0.013, height * 0.76);
      context.fill();
    }
    context.restore();
  }
};

const drawReverseLights: Draw = (context, width, height) => {
  context.fillStyle = '#ffffff';
  for (const x of [0.27, 0.67]) {
    context.beginPath();
    context.roundRect(width * x, height * 0.5, width * 0.06, height * 0.2, 8);
    context.fill();
  }
};
