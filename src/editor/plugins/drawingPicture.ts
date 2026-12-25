/* A drawing box as a picture, for other programs: on white paper, with the colours of the White theme, whatever
   theme is on here. */

import { heightOf, paperPath, STEP, strokesOf, UNIT, WIDE, type BoxStroke, type Paper } from '../../shared/ink/box';
import { pathsOf } from '../../shared/ink/draw';

/** How many px wide the picture is made. */
const PX = 1520;

export interface BoxLook {
  height: number;
  paper: Paper;
  ink: BoxStroke[];
}

/** The box as PNG, in a data address. */
export function boxPng(look: BoxLook): string {
  const { paper } = look;
  const [height, ink] = [heightOf(look.height), strokesOf(look.ink)];
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = Math.max(1, Math.round((height * PX) / WIDE));
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(name).trim();
  g.fillStyle = token('--out-paper');
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(PX / WIDE, PX / WIDE);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = token('--out-border');
  g.lineWidth = 0.6;
  g.stroke(new Path2D(paperPath(paper, height)));
  for (const stroke of ink) {
    g.strokeStyle = token(`--out-${stroke.tool === 'pen' ? 'pen' : 'hl'}-${stroke.color}`);
    g.globalAlpha = stroke.tool === 'pen' ? 1 : 0.55;
    for (const path of pathsOf([stroke], UNIT, STEP).paths) {
      g.lineWidth = path.width;
      g.stroke(new Path2D(path.d));
    }
  }
  return canvas.toDataURL('image/png');
}

export function pngBytes(address: string): Uint8Array {
  const raw = atob(address.slice(address.indexOf(',') + 1));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
