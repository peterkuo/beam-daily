// Original Beam Daily app icon artwork: RGB beams meeting a 45-degree prism mirror on an obsidian bench.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2));
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

function addGlow(rgb, d, coreR, glowR, color, strength = 1) {
  const core = Math.max(0, Math.min(1, 1 - (d - coreR) / 0.015));
  const halo = Math.exp(-(d * d) / (glowR * glowR)) * 0.72;
  const a = (core * 0.95 + halo) * strength;
  rgb[0] += color[0] * a;
  rgb[1] += color[1] * a;
  rgb[2] += color[2] * a;
}

mkdirSync('icons', { recursive: true });

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    const ny = (y + 0.5) / n;
    const rowOff = y * (n * 3 + 1) + 1;
    for (let x = 0; x < n; x++) {
      const nx = (x + 0.5) / n;
      // Subtle obsidian optical bench gradient
      const rad = Math.hypot(nx - 0.5, ny - 0.5);
      const rgb = [
        11 + Math.max(0, 1 - rad * 1.5) * 10,
        15 + Math.max(0, 1 - rad * 1.5) * 13,
        24 + Math.max(0, 1 - rad * 1.5) * 18
      ];

      // Subtle hairline grid lines
      const gx = Math.abs(((nx * 4) % 1) - 0.5);
      const gy = Math.abs(((ny * 4) % 1) - 0.5);
      if (gx > 0.486 || gy > 0.486) {
        rgb[0] += 8;
        rgb[1] += 11;
        rgb[2] += 17;
      }

      // Red beam from left to center
      addGlow(rgb, segDist(nx, ny, 0.08, 0.5, 0.5, 0.5), 0.018, 0.085, [255, 62, 102]);
      // Green beam from bottom to center
      addGlow(rgb, segDist(nx, ny, 0.5, 0.92, 0.5, 0.5), 0.018, 0.085, [44, 235, 140]);
      // Blue beam from top to center
      addGlow(rgb, segDist(nx, ny, 0.5, 0.08, 0.5, 0.5), 0.018, 0.085, [62, 165, 255]);
      // Mixed white/yellow beam escaping right
      addGlow(rgb, segDist(nx, ny, 0.5, 0.5, 0.92, 0.5), 0.02, 0.095, [255, 224, 128]);

      // Central 45-degree prism mirror bar '/'
      const dMirror = segDist(nx, ny, 0.34, 0.66, 0.66, 0.34);
      if (dMirror < 0.036) {
        const edge = Math.max(0, 1 - dMirror / 0.036);
        rgb[0] += 140 * edge + 60;
        rgb[1] += 165 * edge + 70;
        rgb[2] += 205 * edge + 85;
      }

      // Diamond gem core at center (additive convergence)
      const diamond = Math.abs(nx - 0.5) + Math.abs(ny - 0.5);
      addGlow(rgb, Math.max(0, diamond - 0.03), 0.045, 0.095, [255, 255, 255], 0.9);

      const off = rowOff + x * 3;
      data[off] = Math.max(0, Math.min(255, Math.round(rgb[0])));
      data[off + 1] = Math.max(0, Math.min(255, Math.round(rgb[1])));
      data[off + 2] = Math.max(0, Math.min(255, Math.round(rgb[2])));
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated Beam Daily icons (180, 192, 512)');
