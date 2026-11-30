import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import type { ComparisonStatus } from '../../shared-types/src/index.js';

export const MAX_ARTIFACT_BYTES = 20 * 1024 * 1024;
export const MAX_PIXELS = 8_000_000;

export interface Comparison {
  status: ComparisonStatus;
  changed_pixels: number;
  changed_percentage: number;
  diff?: Buffer;
  error?: string;
}

export function readPng(bytes: Buffer): PNG {
  if (bytes.length < 24 || bytes.length > MAX_ARTIFACT_BYTES || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Artifact must be a size-limited PNG');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width * height > MAX_PIXELS || width > 4096 || height > 16384) {
    throw new Error('PNG dimensions exceed limits');
  }
  return PNG.sync.read(bytes, { checkCRC: true });
}

/** threshold is the allowed changed percentage (0–100), not pixelmatch sensitivity. */
export function comparePng(currentBytes: Buffer, baselineBytes: Buffer | null, threshold: number): Comparison {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) throw new Error('Invalid threshold');
  const current = readPng(currentBytes);
  if (!baselineBytes) return { status: 'NEW', changed_pixels: 0, changed_percentage: 0 };
  const baseline = readPng(baselineBytes);
  if (current.width !== baseline.width || current.height !== baseline.height) {
    return { status: 'ERROR', changed_pixels: 0, changed_percentage: 0, error: 'Screenshot dimensions differ from the approved baseline' };
  }
  const diff = new PNG({ width: current.width, height: current.height });
  const changedPixels = pixelmatch(baseline.data, current.data, diff.data, current.width, current.height, {
    threshold: 0.1,
    includeAA: false,
    alpha: 0.4,
    diffColor: [240, 51, 94],
  });
  const changedPercentage = (changedPixels / (current.width * current.height)) * 100;
  return {
    status: changedPercentage > threshold ? 'CHANGED' : 'UNCHANGED',
    changed_pixels: changedPixels,
    changed_percentage: changedPercentage,
    diff: PNG.sync.write(diff),
  };
}
