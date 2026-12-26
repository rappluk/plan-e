import sharp from 'sharp';
import type { SymbolImageFormat } from './types.js';

export interface ProcessImageOptions {
  targetFormat: 'webp' | 'png' | 'svg';
  sourceExt: SymbolImageFormat;
  maxDimension?: number;
  webpQuality?: number;
}

/**
 * Transcodes raster images to 500px WebP (default) for fast tablet/TV decoding
 * and compact disk footprint while keeping crisp detail on 4K displays.
 * SVG inputs are kept as-is when targetFormat is 'svg', or rasterized cleanly to WebP/PNG.
 */
export async function processSymbolImage(
  inputBuffer: Buffer,
  options: ProcessImageOptions
): Promise<{ buffer: Buffer; ext: SymbolImageFormat }> {
  const maxDimension = options.maxDimension ?? 500;
  const webpQuality = options.webpQuality ?? 88;

  if (options.targetFormat === 'svg' && options.sourceExt === 'svg') {
    return { buffer: inputBuffer, ext: 'svg' };
  }

  if (options.targetFormat === 'png' && options.sourceExt === 'png') {
    return { buffer: inputBuffer, ext: 'png' };
  }

  if (options.targetFormat === 'webp' && options.sourceExt === 'webp') {
    return { buffer: inputBuffer, ext: 'webp' };
  }

  const pipeline = sharp(inputBuffer).resize(maxDimension, maxDimension, {
    fit: 'inside',
    withoutEnlargement: true,
  });

  if (options.targetFormat === 'png') {
    const buffer = await pipeline.png({ compressionLevel: 9 }).toBuffer();
    return { buffer, ext: 'png' };
  }

  const buffer = await pipeline.webp({ quality: webpQuality, effort: 4 }).toBuffer();
  return { buffer, ext: 'webp' };
}

/**
 * Convenience helper for converting any PNG/JPG/SVG buffer into 500px WebP.
 */
export async function convertToWebp500(inputBuffer: Buffer): Promise<Buffer> {
  return sharp(inputBuffer)
    .resize(500, 500, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 88, effort: 4 })
    .toBuffer();
}
