import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createPNG(width: number, height: number, isMaskable: boolean = false): Buffer {
  // RGBA buffer: (width * 4 + 1 filter byte) * height
  const rowSize = width * 4 + 1;
  const rawData = Buffer.alloc(rowSize * height);

  const cx = width / 2;
  const cy = height / 2;
  const radius = isMaskable ? width * 0.4 : width * 0.46; // Safe zone for maskable

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0; // Filter type: None

    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Background
      let r = 7;
      let g = 8;
      let b = 15;
      let a = 255;

      if (dist < radius) {
        // Glowing cyan/pink arcade emblem
        const angle = Math.atan2(dy, dx);
        const ring = Math.sin(dist * 0.1) * 0.5 + 0.5;

        if (dist > radius - 14) {
          // Border glow
          r = 6;
          g = 182;
          b = 212; // Cyan
        } else if (dist < radius * 0.35) {
          // Center core
          r = 236;
          g = 72;
          b = 153; // Magenta
        } else {
          // Cyber gradient body
          r = Math.floor(15 + ring * 35);
          g = Math.floor(23 + ring * 45);
          b = Math.floor(42 + ring * 90);
        }
      }

      rawData[pxOffset] = r;
      rawData[pxOffset + 1] = g;
      rawData[pxOffset + 2] = b;
      rawData[pxOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);

  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR Chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData.writeUInt8(8, 8); // bit depth 8
  ihdrData.writeUInt8(6, 9); // RGBA
  ihdrData.writeUInt8(0, 10); // compression deflate
  ihdrData.writeUInt8(0, 11); // filter 0
  ihdrData.writeUInt8(0, 12); // no interlace

  const ihdrChunk = createChunk('IHDR', ihdrData);
  const idatChunk = createChunk('IDAT', compressed);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i];
    crc ^= byte;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcBuf = Buffer.alloc(4);
  const toCheck = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(toCheck), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Generate files into /public
const publicDir = path.resolve(process.cwd(), 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

// 1. pwa-192x192.png
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), createPNG(192, 192, false));
console.log('✓ Created pwa-192x192.png');

// 2. pwa-512x512.png
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), createPNG(512, 512, false));
console.log('✓ Created pwa-512x512.png');

// 3. pwa-maskable-512x512.png
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), createPNG(512, 512, true));
console.log('✓ Created pwa-maskable-512x512.png');

// 4. apple-touch-icon.png (180x180)
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), createPNG(180, 180, false));
console.log('✓ Created apple-touch-icon.png');

// 5. icon.svg
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect width="512" height="512" rx="128" fill="#07080f"/>
  <rect x="24" y="24" width="464" height="464" rx="104" stroke="#06b6d4" stroke-width="8" stroke-dasharray="16 8"/>
  <circle cx="256" cy="256" r="180" fill="url(#neonG)" fill-opacity="0.15"/>
  <path d="M160 256h192M256 160v192" stroke="#06b6d4" stroke-width="28" stroke-linecap="round"/>
  <path d="M180 180l152 152M332 180L180 332" stroke="#ec4899" stroke-width="24" stroke-linecap="round"/>
  <circle cx="256" cy="256" r="42" fill="#090a10" stroke="#f59e0b" stroke-width="8"/>
  <defs>
    <radialGradient id="neonG" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(256 256) scale(180)">
      <stop stop-color="#06b6d4"/>
      <stop offset="1" stop-color="#ec4899" stop-opacity="0"/>
    </radialGradient>
  </defs>
</svg>`;
fs.writeFileSync(path.join(publicDir, 'icon.svg'), iconSvg);
console.log('✓ Created icon.svg');

// 6. Digital Asset Links for Google Play Store TWA
const wellKnownDir = path.join(publicDir, '.well-known');
if (!fs.existsSync(wellKnownDir)) {
  fs.mkdirSync(wellKnownDir, { recursive: true });
}
const assetLinks = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.arcadeverse.online",
      sha256_cert_fingerprints: [
        "14:6D:E9:7F:0F:5C:CF:86:EB:0F:0E:6E:6A:B2:B3:6D:F9:6A:26:9C:A3:34:6A:F9:C3:57:9F:32:02:4A:A4:44"
      ]
    }
  }
];
fs.writeFileSync(path.join(wellKnownDir, 'assetlinks.json'), JSON.stringify(assetLinks, null, 2));
console.log('✓ Created .well-known/assetlinks.json for Google Play Store');
