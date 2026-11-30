import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import * as topojson from 'topojson-client';
import { geoEquirectangular, geoPath, geoStream } from 'd3-geo';

const require = createRequire(import.meta.url);
const worldAtlas = require('world-atlas/countries-50m.json');

const WIDTH = 2064;
const HEIGHT = 1090;

// Curated list of 130 OpenFront-style regional & frontier tribes
const TRIBE_NAMES = [
  'Oakholt', 'Fableguard', 'Brightfen', 'Saltfolk', 'Frostkin', 'Driftmarch',
  'Tidelanders', 'Windward', 'Thornreach', 'Emberfen', 'Ironfolk', 'Opalreach',
  'Glassmen', 'Mistkin', 'Oakriders', 'Amberfolk', 'Dunemen', 'Galemen',
  'Miatites', 'Stormfolk', 'Briarfen', 'Larkwood', 'Valekin', 'Brinehold',
  'Ravenkin', 'Glassites', 'Quillani', 'Elderwood', 'Norilsk', 'Surgut',
  'Vorkuta', 'Arkhangelsk', 'Kazan', 'Omsk', 'Astana', 'Almaty',
  'Kashgar', 'Hovd', 'Bratsk', 'Chita', 'Yakutsk', 'Tiksi',
  'Whitehorse', 'Yellowknife', 'Montreal', 'Halifax', 'Nuuk', 'Denver',
  'Chicago', 'Atlanta', 'Phoenix', 'Lhasa', 'Chengdu', 'Kunming',
  'Delhi', 'Mumbai', 'Wrenshead', 'Jadefen', 'Griffith', 'Kindlefen',
  'Larkites', 'Umberfen', 'Cragwatch', 'Stonehelm', 'Ashford', 'Mossguard',
  'Siltborn', 'Reedwalkers', 'Steppe Riders', 'Taiga Pact', 'Tundra Clan', 'Boreal Watch',
  'Caspian Guard', 'Ural Kin', 'Altai Tribe', 'Baikal Folk', 'Lena Wardens', 'Kolyma Clan',
  'Yukon Pact', 'Mackenzie Kin', 'Keewatin', 'Ungava Guard', 'Labrador Folk', 'Appalachia',
  'Ozark Clan', 'Sonora Watch', 'Yucatan Kin', 'Orinoco Folk', 'Tapajos Clan', 'Xingu Pact',
  'Pantanal Kin', 'Pampas Riders', 'Patagon Guard', 'Atacama Folk', 'Altiplano', 'Sahel Nomads',
  'Hoggar Clan', 'Tibesti Kin', 'Fezzan Guard', 'Nubian Watch', 'Darfur Folk', 'Kalahari Kin',
  'Karoo Guard', 'Okavango', 'Zambezi Clan', 'Rift Wardens', 'Horn Nomads', 'Hejaz Folk',
  'Najd Riders', 'Rub al-Khali', 'Zagros Kin', 'Khorasan', 'Pamir Guard', 'Taklamakan',
  'Gobi Riders', 'Ordos Clan', 'Manchu Pact', 'Amur Wardens', 'Kamchatka', 'Chukchi Kin',
  'Pilbara Folk', 'Kimberley', 'Nullarbor', 'Barkly Clan', 'Arnhem Guard', 'Simpson Kin',
  'Vistula Kin', 'Carpathia', 'Anatolia Clan', 'Caucasus Pact'
];

// Deterministic 2D hash & FBM noise for topography
function hash2(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

// Convert TopoJSON to GeoJSON features
const countriesGeo = topojson.feature(worldAtlas, worldAtlas.objects.countries);

// Projection: Equirectangular covering full world [-180..180, -86..84] into [0..WIDTH, 0..HEIGHT]
const projection = geoEquirectangular()
  .fitExtent([[4, 4], [WIDTH - 4, HEIGHT - 4]], countriesGeo);

// Pure JS scanline polygon rasterizer using d3-geo's stream (handles antimeridian clipping!)
function rasterizeFeature(feature, countryId, ownerGrid) {
  let currentRing = [];
  const rings = [];

  const sink = {
    polygonStart() {},
    polygonEnd() {},
    lineStart() {
      currentRing = [];
    },
    lineEnd() {
      if (currentRing.length >= 3) {
        rings.push(currentRing);
      }
    },
    point(x, y) {
      currentRing.push([x, y]);
    },
    sphere() {}
  };

  geoStream(feature, projection.stream(sink));

  if (rings.length === 0) return 0;

  // Compute bounding box
  let minY = HEIGHT, maxY = 0;
  for (const ring of rings) {
    for (const [, y] of ring) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(HEIGHT - 1, Math.ceil(maxY));

  let pixelsFilled = 0;
  const intersections = [];

  for (let y = yStart; y <= yEnd; y++) {
    const sy = y + 0.5;
    intersections.length = 0;

    for (const ring of rings) {
      const len = ring.length;
      for (let i = 0, j = len - 1; i < len; j = i++) {
        const x1 = ring[i][0], y1 = ring[i][1];
        const x2 = ring[j][0], y2 = ring[j][1];
        if ((y1 <= sy && y2 > sy) || (y2 <= sy && y1 > sy)) {
          const ix = x1 + ((sy - y1) * (x2 - x1)) / (y2 - y1);
          intersections.push(ix);
        }
      }
    }

    if (intersections.length < 2) continue;
    intersections.sort((a, b) => a - b);

    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const x0 = Math.max(0, Math.floor(intersections[k] + 0.5));
      const x1 = Math.min(WIDTH - 1, Math.floor(intersections[k + 1] - 0.5));
      const rowOffset = y * WIDTH;
      for (let x = x0; x <= x1; x++) {
        ownerGrid[rowOffset + x] = countryId;
        pixelsFilled++;
      }
    }
  }
  return pixelsFilled;
}

console.log('Rasterizing', countriesGeo.features.length, 'countries at', WIDTH, 'x', HEIGHT);
const countryGrid = new Uint16Array(WIDTH * HEIGHT);
const countriesMeta = [];

// Skip tiny uninhabited rock dependencies so all real sovereign states & major regions shine
const SKIP_TERRITORIES = new Set([
  'S. Geo. and the Is.',
  'Br. Indian Ocean Ter.',
  'Fr. S. Antarctic Lands',
  'Heard I. and McDonald Is.',
  'Ashmore and Cartier Is.',
  'Siachen Glacier',
  'Indian Ocean Ter.'
]);

let validId = 0;
for (let i = 0; i < countriesGeo.features.length; i++) {
  const feat = countriesGeo.features[i];
  const name = feat.properties?.name || `Territory ${i + 1}`;
  if (SKIP_TERRITORIES.has(name)) continue;

  validId++;
  const pxCount = rasterizeFeature(feat, validId, countryGrid);

  // Compute centroid via d3 geoPath.centroid or pixel average
  let sumX = 0, sumY = 0, count = 0;
  if (pxCount > 0) {
    for (let y = 0; y < HEIGHT; y++) {
      const row = y * WIDTH;
      for (let x = 0; x < WIDTH; x++) {
        if (countryGrid[row + x] === validId) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }
  } else {
    // Micro-state smaller than 1px: stamp a small 2px-radius island at its projected centroid
    const c = geoPath(projection).centroid(feat);
    if (c && Number.isFinite(c[0]) && Number.isFinite(c[1])) {
      const cx = Math.max(2, Math.min(WIDTH - 3, Math.round(c[0])));
      const cy = Math.max(2, Math.min(HEIGHT - 3, Math.round(c[1])));
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy <= 5) {
            const idx = (cy + dy) * WIDTH + (cx + dx);
            if (countryGrid[idx] === 0) {
              countryGrid[idx] = validId;
              sumX += cx + dx;
              sumY += cy + dy;
              count++;
            }
          }
        }
      }
    }
  }

  if (count > 0) {
    // Pick an interior seed pixel closest to centroid (handles C-shaped or multi-island countries like USA/Indonesia)
    const avgX = sumX / count;
    const avgY = sumY / count;
    let bestX = Math.round(avgX);
    let bestY = Math.round(avgY);
    let bestDist = Infinity;
    for (let y = 0; y < HEIGHT; y += 2) {
      const row = y * WIDTH;
      for (let x = 0; x < WIDTH; x += 2) {
        if (countryGrid[row + x] === validId) {
          const d = (x - avgX) * (x - avgX) + (y - avgY) * (y - avgY);
          if (d < bestDist) {
            bestDist = d;
            bestX = x;
            bestY = y;
          }
        }
      }
    }
    countriesMeta.push({
      id: validId,
      name,
      pixels: count,
      seedX: bestX,
      seedY: bestY,
      isAntarctica: name === 'Antarctica'
    });
  }
}

console.log('Valid countries/territories rasterized:', countriesMeta.length);

// Generate terrain grid (0 = ocean, 1 = plains, 2 = forest, 3 = desert, 4 = highland/mountain, 5 = ice/tundra)
// Also generate coastal distance / hillshade byte for realistic OpenFront topography
const terrainGrid = new Uint8Array(WIDTH * HEIGHT);
const shadeGrid = new Uint8Array(WIDTH * HEIGHT);

// Compute elevation + biome from latitude, longitude, and multi-octave FBM noise
for (let y = 0; y < HEIGHT; y++) {
  const latNorm = Math.abs((y / HEIGHT) * 2 - 1); // 0 equator .. 1 poles
  const isNorth = y < HEIGHT / 2;
  const row = y * WIDTH;
  for (let x = 0; x < WIDTH; x++) {
    const idx = row + x;
    const cid = countryGrid[idx];
    if (cid === 0) {
      terrainGrid[idx] = 0;
      shadeGrid[idx] = 128;
      continue;
    }

    const n1 = fbm(x * 0.012, y * 0.012, 4);
    const n2 = fbm(x * 0.045 + 100, y * 0.045 + 50, 3);
    const ridge = 1 - Math.abs(n2 * 2 - 1);
    const elev = n1 * 0.65 + ridge * 0.35;

    // Hillshade derivative
    const nx = fbm((x + 2) * 0.025, y * 0.025, 3);
    const ny = fbm(x * 0.025, (y + 2) * 0.025, 3);
    const slope = (n1 - nx) * 2.2 + (n1 - ny) * 2.2;
    shadeGrid[idx] = Math.max(40, Math.min(240, Math.round(140 + slope * 260)));

    // Biome heuristics by latitude & geography
    const lonNorm = (x / WIDTH) * 360 - 180;
    const latDeg = 85 - (y / HEIGHT) * 169;

    let biome = 1; // plains
    if (latDeg < -62 || latDeg > 67 || (latDeg > 58 && lonNorm > -60 && lonNorm < -15)) {
      biome = 5; // ice/tundra (Antarctica, Greenland, High Arctic)
    } else if (elev > 0.69) {
      biome = 4; // mountain/highland
    } else if (
      // Sahara, Arabia, Central Asia, Outback, SW USA, Atacama
      (latDeg > 13 && latDeg < 34 && lonNorm > -17 && lonNorm < 62 && n1 > 0.36) ||
      (latDeg > 35 && latDeg < 46 && lonNorm > 52 && lonNorm < 105 && n1 > 0.43) ||
      (latDeg < -18 && latDeg > -32 && lonNorm > 114 && lonNorm < 142 && n1 > 0.38) ||
      (latDeg > 23 && latDeg < 37 && lonNorm > -118 && lonNorm < -102 && n1 > 0.44)
    ) {
      biome = 3; // desert/arid
    } else if (n1 > 0.48 && latDeg > -50 && latDeg < 64) {
      biome = 2; // forest/lush
    } else {
      biome = 1; // plains
    }
    terrainGrid[idx] = biome;
  }
}

// Generate 130 distributed Tribe spawn points across land (including Antarctica & vast continents)
// Use farthest-point / weighted grid sampling away from small state centroids
const tribes = [];
const takenPoints = countriesMeta
  .filter(c => !c.isAntarctica)
  .map(c => ({ x: c.seedX, y: c.seedY, weight: c.pixels < 200 ? 12 : 22 }));

// Collect candidate land pixels on a 12px stride
const candidates = [];
for (let y = 16; y < HEIGHT - 16; y += 10) {
  for (let x = 16; x < WIDTH - 16; x += 10) {
    const cid = countryGrid[y * WIDTH + x];
    if (cid !== 0) {
      // Ensure not single-pixel coastal edge
      if (
        countryGrid[(y - 2) * WIDTH + x] !== 0 &&
        countryGrid[(y + 2) * WIDTH + x] !== 0 &&
        countryGrid[y * WIDTH + (x - 2)] !== 0 &&
        countryGrid[y * WIDTH + (x + 2)] !== 0
      ) {
        candidates.push({ x, y });
      }
    }
  }
}

for (let t = 0; t < TRIBE_NAMES.length && candidates.length > 0; t++) {
  let bestIdx = -1;
  let bestMinDist = -1;
  // Sample 180 candidates deterministically per tribe for fast farthest-point distribution
  for (let s = 0; s < 220; s++) {
    const ci = Math.floor(hash2(t * 97 + s, s * 31 + t) * candidates.length);
    const cand = candidates[ci];
    let minDist = Infinity;
    for (const p of takenPoints) {
      const dx = cand.x - p.x;
      const dy = cand.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) - (p.weight || 0);
      if (d < minDist) minDist = d;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestIdx = ci;
    }
  }
  if (bestIdx >= 0) {
    const chosen = candidates[bestIdx];
    takenPoints.push({ x: chosen.x, y: chosen.y, weight: 8 });
    tribes.push({
      id: t + 1,
      name: TRIBE_NAMES[t],
      seedX: chosen.x,
      seedY: chosen.y,
      countryId: countryGrid[chosen.y * WIDTH + chosen.x]
    });
  }
}

console.log('Generated tribes:', tribes.length);

// RLE encode countryGrid and terrainGrid into a compact binary file public/world-map.bin
// Format:
// Header: magic 'OFWM' (4 bytes), width (uint16), height (uint16), countryRunCount (uint32), terrainRunCount (uint32)
// Country runs: [value: uint16, count: uint32] * countryRunCount (6 bytes per run)
// Terrain+Shade packed runs: value = (terrain << 8) | shade, [value: uint16, count: uint32] (quantize shade to 4 bits to compress super well!)
function rleEncodeUint16(arr) {
  const runs = [];
  let cur = arr[0];
  let count = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === cur) {
      count++;
    } else {
      runs.push([cur, count]);
      cur = arr[i];
      count = 1;
    }
  }
  runs.push([cur, count]);
  return runs;
}

const packedTerrain = new Uint16Array(WIDTH * HEIGHT);
for (let i = 0; i < packedTerrain.length; i++) {
  const qShade = shadeGrid[i] >> 4; // 0..15
  packedTerrain[i] = (terrainGrid[i] << 4) | qShade;
}

const countryRuns = rleEncodeUint16(countryGrid);
const terrainRuns = rleEncodeUint16(packedTerrain);

const headerBytes = 16;
const totalBytes = headerBytes + countryRuns.length * 6 + terrainRuns.length * 6;
const buf = Buffer.allocUnsafe(totalBytes);
buf.write('OFWM', 0, 'ascii');
buf.writeUInt16LE(WIDTH, 4);
buf.writeUInt16LE(HEIGHT, 6);
buf.writeUInt32LE(countryRuns.length, 8);
buf.writeUInt32LE(terrainRuns.length, 12);

let offset = headerBytes;
for (const [val, cnt] of countryRuns) {
  buf.writeUInt16LE(val, offset);
  buf.writeUInt32LE(cnt, offset + 2);
  offset += 6;
}
for (const [val, cnt] of terrainRuns) {
  buf.writeUInt16LE(val, offset);
  buf.writeUInt32LE(cnt, offset + 2);
  offset += 6;
}

fs.mkdirSync(path.resolve('public'), { recursive: true });
fs.writeFileSync(path.resolve('public/world-map.bin'), buf);
console.log('Wrote public/world-map.bin:', (buf.length / 1024).toFixed(1), 'KB');

// Write src/shared/worldCatalog.ts
const statesOnly = countriesMeta.filter(c => !c.isAntarctica);
const catalogTs = `// Auto-generated real-world states & tribes catalog for OpenFront World (2064 x 1090)
export const MAP_WIDTH = ${WIDTH};
export const MAP_HEIGHT = ${HEIGHT};

export interface WorldStateDef {
  id: number;
  name: string;
  pixels: number;
  seedX: number;
  seedY: number;
}

export interface WorldTribeDef {
  id: number;
  name: string;
  seedX: number;
  seedY: number;
  countryId: number;
}

export const REAL_WORLD_STATES: WorldStateDef[] = ${JSON.stringify(statesOnly, null, 2)};

export const WORLD_TRIBES: WorldTribeDef[] = ${JSON.stringify(tribes, null, 2)};
`;

fs.mkdirSync(path.resolve('src/shared'), { recursive: true });
fs.writeFileSync(path.resolve('src/shared/worldCatalog.ts'), catalogTs);
console.log('Wrote src/shared/worldCatalog.ts with', statesOnly.length, 'states and', tribes.length, 'tribes.');
