import { MAP_HEIGHT, MAP_WIDTH } from './worldCatalog';

export interface DecodedWorldMap {
  width: number;
  height: number;
  countryGrid: Uint16Array;
  terrainGrid: Uint8Array;
  shadeGrid: Uint8Array;
  totalLandPixels: number;
}

/**
 * Decodes public/world-map.bin (OFWM RLE format) into typed arrays.
 * Works in both browser (Uint8Array from ArrayBuffer) and Node.js (Buffer).
 */
export function decodeWorldMapBinary(bytes: Uint8Array): DecodedWorldMap {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic =
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'OFWM') {
    throw new Error(`Invalid world-map.bin header: ${magic}`);
  }

  const width = view.getUint16(4, true);
  const height = view.getUint16(6, true);
  const countryRunCount = view.getUint32(8, true);
  const terrainRunCount = view.getUint32(12, true);

  if (width !== MAP_WIDTH || height !== MAP_HEIGHT) {
    throw new Error(`Unexpected world map dimensions ${width}x${height}`);
  }

  const totalPixels = width * height;
  const countryGrid = new Uint16Array(totalPixels);
  const terrainGrid = new Uint8Array(totalPixels);
  const shadeGrid = new Uint8Array(totalPixels);

  let offset = 16;
  let cursor = 0;
  let totalLandPixels = 0;

  for (let i = 0; i < countryRunCount; i++) {
    const val = view.getUint16(offset, true);
    const count = view.getUint32(offset + 2, true);
    offset += 6;
    if (val !== 0) {
      countryGrid.fill(val, cursor, cursor + count);
      totalLandPixels += count;
    }
    cursor += count;
  }

  cursor = 0;
  for (let i = 0; i < terrainRunCount; i++) {
    const packed = view.getUint16(offset, true);
    const count = view.getUint32(offset + 2, true);
    offset += 6;
    const terrain = (packed >> 4) & 0x0f;
    const shade = (packed & 0x0f) * 16 + 8;
    if (terrain !== 0) {
      terrainGrid.fill(terrain, cursor, cursor + count);
    }
    shadeGrid.fill(shade, cursor, cursor + count);
    cursor += count;
  }

  return {
    width,
    height,
    countryGrid,
    terrainGrid,
    shadeGrid,
    totalLandPixels,
  };
}
