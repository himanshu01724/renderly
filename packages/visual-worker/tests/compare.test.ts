import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { comparePng, readPng } from '../src/compare.js';

function image(width = 20, height = 20, color = 255): Buffer {
  const png = new PNG({ width, height });
  png.data.fill(color);
  for (let index = 3; index < png.data.length; index += 4) png.data[index] = 255;
  return PNG.sync.write(png);
}

describe('PNG comparison', () => {
  it('classifies an initial capture as NEW without a baseline', () => {
    expect(comparePng(image(), null, 0).status).toBe('NEW');
  });
  it('returns an immutable diff for identical images and counts zero changes', () => {
    const bytes = image();
    const result = comparePng(bytes, bytes, 0);
    expect(result).toMatchObject({ status: 'UNCHANGED', changed_pixels: 0, changed_percentage: 0 });
    expect(readPng(result.diff!)).toMatchObject({ width: 20, height: 20 });
  });
  it('counts changed pixels and uses the project percentage threshold', () => {
    const baseline = image();
    const changed = PNG.sync.read(baseline);
    for (let index = 0; index < 4 * 100; index += 4) {
      changed.data[index] = changed.data[index + 1] = changed.data[index + 2] = 0;
    }
    const bytes = PNG.sync.write(changed);
    expect(comparePng(bytes, baseline, 24)).toMatchObject({ status: 'CHANGED', changed_pixels: 100, changed_percentage: 25 });
    expect(comparePng(bytes, baseline, 25).status).toBe('UNCHANGED');
  });
  it('reports dimensions explicitly instead of silently padding or cropping', () => {
    expect(comparePng(image(10, 10), image(), 0)).toMatchObject({ status: 'ERROR', changed_pixels: 0 });
  });
  it('rejects malformed images, oversized headers, and invalid thresholds', () => {
    expect(() => comparePng(Buffer.from('not png'), null, 0)).toThrow('PNG');
    const corrupt = image();
    corrupt.writeUInt32BE(100000, 16);
    expect(() => readPng(corrupt)).toThrow('dimensions');
    expect(() => comparePng(image(), null, Number.NaN)).toThrow('threshold');
  });
});
