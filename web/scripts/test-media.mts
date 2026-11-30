// Sanity check for the sharp pipeline: EXIF rotation, resize, metadata stripping.
//   npm run test:media
import sharp from "sharp";
import assert from "node:assert/strict";
import { processImage } from "../lib/media.ts";

// 4000×3000 landscape JPEG tagged "rotate 90° CW" (orientation 6) with GPS-ish EXIF.
const input = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#e88" } })
  .jpeg()
  .withMetadata({ orientation: 6 })
  .withExif({ IFD0: { Make: "TestCam", Model: "Secret Phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "22/1 34/1 0/1" } })
  .toBuffer();

const before = await sharp(input).metadata();
assert.equal(before.orientation, 6);
assert.ok(before.exif, "fixture should carry EXIF");

const out = await processImage(input, { maxWidth: 1080, maxHeight: 1920 });
const meta = await sharp(out.full).metadata();

assert.equal(meta.format, "jpeg");
assert.equal(out.width, 1080, "rotated to portrait then fit to 1080 wide");
assert.equal(out.height, 1440);
assert.equal(meta.exif, undefined, "EXIF (incl. GPS) must be stripped");
assert.equal(meta.orientation, undefined);
assert.match(out.sha256, /^[0-9a-f]{64}$/);

const thumb = await sharp(out.thumb).metadata();
assert.ok(thumb.width! <= 400 && thumb.height! <= 400);
assert.equal(thumb.exif, undefined);

// Small images are never upscaled.
const small = await processImage(await sharp({ create: { width: 300, height: 200, channels: 3, background: "#fff" } }).png().toBuffer(), { maxWidth: 1080, maxHeight: 1920 });
assert.equal(small.width, 300);

console.log("media pipeline OK", { full: `${out.width}x${out.height}`, bytes: out.full.length, thumb: `${thumb.width}x${thumb.height}` });
