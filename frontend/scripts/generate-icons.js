/**
 * Generates PWA icons from icon.svg.
 * Run: node scripts/generate-icons.js
 * Called automatically by `npm run build`.
 */
import sharp from 'sharp';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
const svgPath = join(publicDir, 'icon.svg');

if (!existsSync(svgPath)) {
  console.error('icon.svg not found in public/');
  process.exit(1);
}

const svgBuffer = readFileSync(svgPath);

const sizes = [
  { name: 'icon-192.png',       size: 192 },
  { name: 'icon-512.png',       size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },  // iOS home screen
  { name: 'icon-maskable-192.png', size: 192, pad: true },
  { name: 'icon-maskable-512.png', size: 512, pad: true },
];

for (const { name, size, pad } of sizes) {
  const outPath = join(publicDir, name);
  let pipeline = sharp(svgBuffer);

  if (pad) {
    // Maskable icons need ~10% padding (safe zone) so the icon doesn't get clipped
    const inner = Math.round(size * 0.8);
    pipeline = pipeline
      .resize(inner, inner, { fit: 'contain', background: { r: 245, g: 230, b: 66, alpha: 1 } })
      .extend({
        top:    Math.floor((size - inner) / 2),
        bottom: Math.ceil((size - inner) / 2),
        left:   Math.floor((size - inner) / 2),
        right:  Math.ceil((size - inner) / 2),
        background: { r: 245, g: 230, b: 66, alpha: 1 },
      });
  } else {
    pipeline = pipeline.resize(size, size, {
      fit: 'contain',
      background: { r: 245, g: 230, b: 66, alpha: 1 },
    });
  }

  await pipeline.png().toFile(outPath);
  console.log(`Generated ${name} (${size}x${size})`);
}

console.log('PWA icons generated successfully.');
