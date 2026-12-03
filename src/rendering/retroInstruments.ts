/** Original monochrome instrument artwork. Small software raster, no external assets or live canvas. */
import * as THREE from 'three';
import type { BridgeInstrument } from '../content/shipLayout';

const FONT: Record<string, string> = {
  B: '110101110101110',
  A: '010101111101101',
  C: '111100100100111',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '111100101101111',
  H: '101101111101101',
  I: '111010010010111',
  L: '100100100100111',
  M: '101111111101101',
  N: '101111111111101',
  O: '111101101101111',
  P: '110101110100100',
  R: '110101110101101',
  S: '111100111001111',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
  W: '101101111111101',
  Y: '101101010010010',
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '110001111100111',
  '3': '110001111001110',
  '4': '101101111001001',
  '5': '111100110001110',
  '6': '111100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001111',
  '.': '000000000000010',
  '-': '000000111000000',
};

export function retroInstrumentPixels(
  instrument: BridgeInstrument,
  phosphor = 0xa8ca75,
): Uint8Array {
  const width = 256,
    height = 128;
  const r = (phosphor >>> 16) & 255,
    g = (phosphor >>> 8) & 255,
    b = phosphor & 255;
  const data = new Uint8Array(width * height * 4);
  const pixel = (x: number, y: number, level: number): void => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const i = ((height - 1 - y) * width + x) * 4;
    // Green phosphor with a little warm spill; alternate lines are dimmer.
    const k = level * (y % 2 === 0 ? 0.88 : 1);
    data[i] = Math.round(r * k);
    data[i + 1] = Math.round(g * k);
    data[i + 2] = Math.round(b * k);
    data[i + 3] = 255;
  };
  const rect = (x: number, y: number, w: number, h: number, level: number): void => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixel(i, j, level);
  };
  const text = (label: string, x: number, y: number, scale = 1): void => {
    for (const char of label) {
      const glyph = FONT[char];
      if (glyph)
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < 3; i++) {
            if (glyph[j * 3 + i] === '1') rect(x + i * scale, y + j * scale, scale, scale, 0.9);
          }
      x += 4 * scale;
    }
  };
  rect(0, 0, width, height, 0.018);
  text(
    instrument === 'helm' ? 'HELM - NAV' : instrument === 'power' ? 'POWER' : 'COMMS',
    12,
    10,
    2,
  );
  rect(12, 26, 232, 1, 0.55);
  text('DRIFT', 208, 12);
  if (instrument === 'helm') {
    const cx = 174,
      cy = 76;
    for (const radius of [18, 34, 44])
      for (let angle = 0; angle < 360; angle++) {
        const a = (angle * Math.PI) / 180;
        pixel(
          Math.round(cx + Math.cos(a) * radius),
          Math.round(cy + Math.sin(a) * radius * 0.75),
          0.55,
        );
      }
    rect(128, cy, 92, 1, 0.3);
    rect(cx, 40, 1, 71, 0.3);
    for (let step = 0; step < 31; step++) rect(cx + step, cy - step, 2, 2, 0.8);
    rect(189, 57, 3, 3, 1);
    text('HEADING', 12, 42);
    text('000', 12, 54, 3);
    text('AUTOPILOT', 12, 83);
    text('ONLINE', 12, 96, 2);
  } else if (instrument === 'power') {
    for (let i = 0; i < 4; i++) {
      const y = 41 + i * 18;
      text(['CORE', 'CABIN', 'DRIVE', 'CRYO'][i]!, 12, y + 2);
      rect(69, y, 171, 10, 0.12);
      rect(71, y + 2, [155, 112, 138, 161][i]!, 6, 0.7);
    }
    text('SYSTEMS NOMINAL', 12, 116);
  } else {
    for (let x = 12; x < 244; x++) {
      const wave = Math.sin(x * 0.19) * Math.sin(x * 0.043) * 22;
      rect(x, Math.round(67 + wave), 1, 2, 0.85);
    }
    rect(12, 94, 232, 1, 0.3);
    text('DEEP SPACE RELAY', 12, 104);
    text('SIGNAL 087.4', 12, 116);
  }
  return data;
}

/** Owned by the prop, released with its ship world. No global theme cache. */
export function retroInstrumentTexture(
  instrument: BridgeInstrument,
  phosphor: number,
): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    retroInstrumentPixels(instrument, phosphor),
    256,
    128,
    THREE.RGBAFormat,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
