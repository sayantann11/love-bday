// Tiles screenshots into one small JPEG and prints it as base64 between SHEET-BEGIN/SHEET-END,
// so the emulator test's pictures can be read straight from the job log.
//   node e2e/contact-sheet.mjs <dir>
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const dir = process.argv[2];
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
if (!files.length) process.exit(0);
const W = 200, H = 444, COLS = 6;
const rows = Math.ceil(files.length / COLS);
const tiles = await Promise.all(
  files.map(async (f, i) => ({
    input: await sharp(path.join(dir, f)).resize(W, H, { fit: "contain", background: "#222" }).toBuffer(),
    left: (i % COLS) * (W + 4),
    top: Math.floor(i / COLS) * (H + 4),
  })),
);
const sheet = await sharp({ create: { width: COLS * (W + 4), height: rows * (H + 4), channels: 3, background: "#000" } })
  .composite(tiles)
  .jpeg({ quality: 65 })
  .toBuffer();
console.log("FILES " + files.join(" "));
console.log("SHEET-BEGIN");
console.log(sheet.toString("base64"));
console.log("SHEET-END");
