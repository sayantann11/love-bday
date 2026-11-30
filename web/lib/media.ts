import sharp from "sharp";
import { createHash } from "node:crypto";

export type ProcessedImage = {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
};

export type ImageLimits = { maxWidth: number; maxHeight: number };

/**
 * Shared pipeline for every photo (dashboard and, later, Telegram):
 * EXIF auto-rotate → fit inside the frame's screen → JPEG q82.
 * sharp drops all metadata (EXIF, GPS, ICC comments) unless asked to keep it.
 */
export async function processImage(input: Buffer, limits: ImageLimits): Promise<ProcessedImage> {
  const base = sharp(input, { failOn: "error", limitInputPixels: 100_000_000 }).rotate();

  const { data: full, info } = await base
    .clone()
    .resize({ width: limits.maxWidth, height: limits.maxHeight, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  const thumb = await base
    .clone()
    .resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();

  return {
    full,
    thumb,
    width: info.width,
    height: info.height,
    sha256: createHash("sha256").update(full).digest("hex"),
  };
}
