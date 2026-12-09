import type { Vec2 } from './vec2';
/** Dark under-stroke remains legible against both bright planets and black space. */
export function drawAimReticle(
  c: CanvasRenderingContext2D,
  at: Vec2,
  progress: number,
  scale: number,
  inView = true,
): void {
  const r = 20 * scale,
    locked = progress >= 1;
  c.save();
  c.translate(at.x, at.y);
  c.globalAlpha = inView ? 1 : 0.85;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const shape = (): void => {
    c.beginPath();
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      c.moveTo(Math.cos(a + 0.18) * r, Math.sin(a + 0.18) * r);
      c.arc(0, 0, r, a + 0.18, a + 1.15);
      c.moveTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5));
      c.lineTo(Math.cos(a) * (r + 12), Math.sin(a) * (r + 12));
    }
    if (locked) c.rect(-r * 0.64, -r * 0.64, r * 1.28, r * 1.28);
    c.moveTo(-5, 0);
    c.lineTo(5, 0);
    c.moveTo(0, -5);
    c.lineTo(0, 5);
  };
  shape();
  c.strokeStyle = '#020711';
  c.lineWidth = 7;
  c.stroke();
  shape();
  c.strokeStyle = locked ? '#ffe3ae' : '#a9efff';
  c.lineWidth = 2.5;
  c.stroke();
  if (progress > 0) {
    c.beginPath();
    c.arc(0, 0, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
    c.strokeStyle = '#020711';
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = locked ? '#ffc881' : '#e7fbff';
    c.lineWidth = 3;
    c.stroke();
    c.font = 'bold 12px Consolas, monospace';
    c.textAlign = 'center';
    const label = locked ? 'LOCKED' : 'ACQUIRING';
    c.strokeStyle = '#020711';
    c.lineWidth = 4;
    c.strokeText(label, 0, -r - 15);
    c.fillStyle = locked ? '#ffe3ae' : '#e7fbff';
    c.fillText(label, 0, -r - 15);
  }
  c.restore();
}
