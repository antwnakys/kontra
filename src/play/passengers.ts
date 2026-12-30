import * as THREE from 'three';
import { SEAT_EYES } from '../camera/cameraRig';
import type { Seated } from '../net/seats';
import { merge } from '../world/athens/propModels';
import { paintTexture } from '../world/textures';

const SHIRTS = [0x2f6db5, 0xd98a29, 0x3f9b62, 0xa34a9e];
const HAIR = [0x2a1c14, 0x15120f, 0x7a4a24, 0x3a3f4a];
const EMOTE_TIME = 3;
export const EMOTES = ['😂', '😱', '🔥', '👏', '🙈', '❤️'];

interface Figure {
  id: string | null;
  group: THREE.Group;
  head: THREE.Group;
  label: THREE.Sprite;
  bubble: THREE.Sprite;
  bubbleTime: number;
  /** Where the head should turn to. */
  look: { yaw: number; pitch: number };
}

/** The people in the car: simple figures whose heads follow where each friend looks. */
export class Passengers {
  readonly group = new THREE.Group();
  private readonly figures: Figure[];
  private time = 0;

  constructor() {
    this.figures = SEAT_EYES.map((eye, seat) => this.createFigure(eye, seat));
  }

  /** Alone, only the driver is shown. */
  setMembers(seated: Seated[]): void {
    this.figures.forEach((figure, seat) => {
      const member = seated.find((candidate) => candidate.seat === seat);
      const id = member?.id ?? (seat === 0 && seated.length === 0 ? 'me' : null);
      if (figure.id !== id) figure.look.yaw = figure.look.pitch = 0;
      figure.id = id;
      figure.group.visible = id !== null;
      figure.label.visible = Boolean(member);
      if (member) setSpriteText(figure.label, member.name, 'bold 44px system-ui, sans-serif', true);
    });
  }

  setLook(id: string, yaw: number, pitch: number): void {
    const figure = this.figures.find((candidate) => candidate.id === id);
    if (figure) figure.look = { yaw, pitch };
  }

  showEmote(id: string, emote: number): void {
    const figure = this.figures.find((candidate) => candidate.id === id);
    const text = EMOTES[emote];
    if (!figure || !text) return;
    setSpriteText(figure.bubble, text, '84px system-ui, sans-serif', false);
    figure.bubbleTime = EMOTE_TIME;
  }

  /** `hiddenSeat`: your own body would block the cockpit view. */
  update(hiddenSeat: number | null, lean: number, dt: number): void {
    this.time += dt;
    this.figures.forEach((figure, seat) => {
      const { group, head, look, bubble, label } = figure;
      group.visible = figure.id !== null && seat !== hiddenSeat;
      head.rotation.y = THREE.MathUtils.damp(head.rotation.y, look.yaw, 9, dt);
      head.rotation.x = THREE.MathUtils.damp(head.rotation.x, look.pitch, 9, dt);
      // Everybody leans out of the corner.
      group.rotation.z = THREE.MathUtils.damp(group.rotation.z, lean, 5, dt);
      figure.bubbleTime = Math.max(0, figure.bubbleTime - dt);
      bubble.visible = figure.bubbleTime > 0;
      const pop = Math.min(1, (EMOTE_TIME - figure.bubbleTime) * 6);
      bubble.scale.setScalar(0.34 * pop);
      bubble.position.y = 0.34 + Math.sin(this.time * 4) * 0.015;
      label.material.opacity = figure.bubbleTime > 0 ? 0 : 0.9;
      // Inside, small above the head; from outside, larger and visible through the roof.
      const inside = hiddenSeat !== null;
      label.scale.set(inside ? 0.2 : 0.62, inside ? 0.05 : 0.155, 1);
      label.position.y = inside ? 0.155 : 0.42 + (seat % 2) * 0.16;
      label.material.depthTest = bubble.material.depthTest = inside;
      bubble.position.y += inside ? 0 : 0.3;
      bubble.scale.multiplyScalar(inside ? 0.6 : 1.5);
    });
  }

  private createFigure(eye: THREE.Vector3, seat: number): Figure {
    const skin = [0xd9a47c, 0xc58a62, 0xe3b591, 0xb87b55][seat]!;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.03 });
    const group = new THREE.Group();
    group.position.set(eye.x, eye.y - 0.07, eye.z + 0.07);
    const arms = seat === 0
      ? [-1, 1].map((side) => new THREE.CapsuleGeometry(0.035, 0.3, 3, 8).rotateX(-1.15).translate(side * 0.13, -0.28, -0.32))
      : [-1, 1].map((side) => new THREE.CapsuleGeometry(0.035, 0.24, 3, 8).rotateX(-0.5).translate(side * 0.17, -0.36, -0.2));
    const body = merge([
      [new THREE.CapsuleGeometry(0.125, 0.2, 4, 12).scale(1.2, 1, 0.7).rotateX(0.22).translate(0, -0.35, -0.12), SHIRTS[seat]!],
      ...arms.map((arm): [THREE.BufferGeometry, number] => [arm, SHIRTS[seat]!]),
      [new THREE.CylinderGeometry(0.045, 0.05, 0.14, 8).rotateX(0.4).translate(0, -0.13, -0.03), skin],
    ]);
    const head = new THREE.Group();
    const face = merge([
      [new THREE.SphereGeometry(0.098, 16, 12).scale(0.9, 1.12, 1), skin],
      [new THREE.SphereGeometry(0.106, 14, 8, 0, Math.PI * 2, 0, 1.35).rotateX(0.35).translate(0, 0.02, 0.006), HAIR[seat]!],
      [new THREE.SphereGeometry(0.014, 6, 5).translate(-0.034, 0.012, -0.093), 0x111111],
      [new THREE.SphereGeometry(0.014, 6, 5).translate(0.034, 0.012, -0.093), 0x111111],
      [new THREE.ConeGeometry(0.014, 0.035, 5).rotateX(-1.3).translate(0, -0.016, -0.1), skin],
    ]);
    head.add(new THREE.Mesh(face, material));
    const label = createSprite();
    const bubble = createSprite();
    group.add(new THREE.Mesh(body, material), head, label, bubble);
    this.group.add(group);
    return { id: null, group, head, label, bubble, bubbleTime: 0, look: { yaw: 0, pitch: 0 } };
  }
}

function createSprite(): THREE.Sprite {
  return new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, opacity: 0.9 }));
}

function setSpriteText(sprite: THREE.Sprite, text: string, font: string, isLabel: boolean): void {
  if (sprite.userData.text === text) return;
  sprite.userData.text = text;
  sprite.material.map?.dispose();
  sprite.material.map = paintTexture(isLabel ? 256 : 128, isLabel ? 64 : 128, (context) => {
    const { width, height } = context.canvas;
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 9;
    context.strokeStyle = '#0b1020';
    if (isLabel) context.strokeText(text, width / 2, height / 2, width - 12);
    context.fillStyle = '#f4efe4';
    context.fillText(text, width / 2, height / 2 + 4, width - 12);
  });
  sprite.material.map.colorSpace = THREE.SRGBColorSpace;
  sprite.material.needsUpdate = true;
}
