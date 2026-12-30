import type { AiPose } from '../traffic/aiCar';
import type { RoadNetwork } from '../world/roadNetwork';
import { element } from './element';
import { strings } from './strings';

const PIXELS_PER_METRE = 1.6;
const MINI_SIZE = 184;
const MINI_SCALE = 0.62;

export interface MapState {
  x: number;
  z: number;
  heading: number;
  police: AiPose[];
  waypoint: { x: number; z: number } | null;
}

/** The small map in the corner, and the big one where you click to set a waypoint. */
export class MapView {
  private readonly picture: HTMLCanvasElement;
  private readonly mini = document.createElement('canvas');
  private readonly big = document.createElement('canvas');
  private readonly overlay = element('div', 'big-map');
  private state: MapState | null = null;
  private wait = 0;

  constructor(
    parent: HTMLElement, private readonly bounds: number[], roads: RoadNetwork,
    onWaypoint: (place: { x: number; z: number } | null) => void,
  ) {
    this.picture = drawStreets(bounds, roads);
    this.mini.className = 'mini-map';
    this.mini.width = this.mini.height = MINI_SIZE * 2;
    this.big.width = this.picture.width;
    this.big.height = this.picture.height;
    this.overlay.hidden = true;
    this.overlay.append(this.big, element('p', '', strings.map.hint));
    this.big.addEventListener('click', (event) => {
      const box = this.big.getBoundingClientRect();
      const x = bounds[0]! + ((event.clientX - box.left) / box.width) * (bounds[2]! - bounds[0]!);
      const z = bounds[1]! + ((event.clientY - box.top) / box.height) * (bounds[3]! - bounds[1]!);
      const near = this.state?.waypoint;
      // Clicking the waypoint again removes it.
      onWaypoint(near && Math.hypot(near.x - x, near.z - z) < 25 ? null : { x, z });
    });
    parent.append(this.mini, this.overlay);
  }

  /** Only the co-driver has the map when friends are in the car. */
  setAllowed(allowed: boolean): void {
    this.mini.hidden = !allowed;
    if (!allowed) this.overlay.hidden = true;
  }

  toggle(): void {
    if (!this.mini.hidden) this.overlay.hidden = !this.overlay.hidden;
  }

  update(state: MapState, dt: number): void {
    this.state = state;
    this.wait -= dt;
    if (this.wait > 0 || this.mini.hidden) return;
    this.wait = 1 / 30;
    this.drawMini(state);
    if (!this.overlay.hidden) this.drawBig(state);
  }

  private drawMini(state: MapState): void {
    const context = this.mini.getContext('2d')!;
    const size = this.mini.width;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0d1220';
    context.fillRect(0, 0, size, size);
    // The car sits in the middle and always points up.
    context.translate(size / 2, size * 0.62);
    context.scale(MINI_SCALE * 2, MINI_SCALE * 2);
    context.rotate(state.heading);
    context.translate(-this.toX(state.x), -this.toY(state.z));
    context.drawImage(this.picture, 0, 0);
    this.drawMarks(context, state, 1);
  }

  private drawBig(state: MapState): void {
    const context = this.big.getContext('2d')!;
    context.drawImage(this.picture, 0, 0);
    this.drawMarks(context, state, 1.5);
  }

  private drawMarks(context: CanvasRenderingContext2D, state: MapState, scale: number): void {
    const dot = (x: number, z: number, radius: number, color: string) => {
      context.fillStyle = color;
      context.beginPath();
      context.arc(this.toX(x), this.toY(z), radius * scale, 0, Math.PI * 2);
      context.fill();
    };
    const blink = Math.floor(performance.now() / 220) % 2 === 0;
    for (const { x, z, siren } of state.police) dot(x, z, 6, siren && blink ? '#ff4433' : '#3f8cff');
    if (state.waypoint) {
      dot(state.waypoint.x, state.waypoint.z, 9, '#0d1220');
      dot(state.waypoint.x, state.waypoint.z, 6.5, '#ffb347');
    }
    context.save();
    context.translate(this.toX(state.x), this.toY(state.z));
    context.rotate(-state.heading);
    context.scale(scale, scale);
    context.fillStyle = '#f4efe4';
    context.beginPath();
    context.moveTo(0, -11);
    context.lineTo(7.5, 9);
    context.lineTo(0, 5);
    context.lineTo(-7.5, 9);
    context.fill();
    context.restore();
  }

  private toX(x: number): number {
    return (x - this.bounds[0]!) * PIXELS_PER_METRE;
  }

  private toY(z: number): number {
    return (z - this.bounds[1]!) * PIXELS_PER_METRE;
  }
}

function drawStreets(bounds: number[], network: RoadNetwork): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = (bounds[2]! - bounds[0]!) * PIXELS_PER_METRE;
  canvas.height = (bounds[3]! - bounds[1]!) * PIXELS_PER_METRE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#0d1220';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.lineCap = context.lineJoin = 'round';
  const path = (points: number[]) => {
    context.beginPath();
    for (let i = 0; i < points.length; i += 2) {
      context.lineTo((points[i]! - bounds[0]!) * PIXELS_PER_METRE, (points[i + 1]! - bounds[1]!) * PIXELS_PER_METRE);
    }
  };
  for (const [color, extra] of [['#2a3350', 5], ['#7f8db5', 0]] as const) {
    context.strokeStyle = color;
    for (const road of network.roads) {
      path(road.points);
      context.lineWidth = road.width * 0.75 * PIXELS_PER_METRE + extra;
      context.stroke();
    }
  }
  context.fillStyle = '#f4efe4';
  context.strokeStyle = '#0d1220';
  context.lineWidth = 5;
  context.font = '600 19px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const named = new Set<string>();
  for (const road of [...network.roads].sort((a, b) => b.length * b.width - a.length * a.width)) {
    if (!road.name || named.has(road.name) || named.size > 26 || road.length < 60) continue;
    named.add(road.name);
    const { x, z, heading } = network.pointAt(road, road.length / 2);
    context.save();
    context.translate((x - bounds[0]!) * PIXELS_PER_METRE, (z - bounds[1]!) * PIXELS_PER_METRE);
    let angle = -heading + Math.PI / 2;
    // Never upside down.
    if (Math.cos(angle) < 0) angle += Math.PI;
    context.rotate(angle);
    context.strokeText(road.name, 0, 0);
    context.fillText(road.name, 0, 0);
    context.restore();
  }
  return canvas;
}
