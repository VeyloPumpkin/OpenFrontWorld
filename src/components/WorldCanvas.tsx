import React, { useEffect, useRef } from 'react';
import {
  BuildOrWeaponKey,
  GameSnapshot,
  PlayerEntity,
  StructureItem,
} from '../shared/types';
import { DecodedWorldMap } from '../shared/worldBinary';
import { MAP_HEIGHT, MAP_WIDTH } from '../shared/worldCatalog';
import {
  drawAirportVisualPlane,
  drawBomberSprite,
  drawCargoPlaneSprite,
  drawCarrierSprite,
  drawFalloutZone,
  drawFighterJetSprite,
  drawMissileSprite,
  drawOpenFrontExplosion,
  drawRailroadTrack,
  drawStructureBadge,
  drawTransportSprite,
  drawWarshipSprite,
} from './canvasTextures';

const MAX_AIRPORT_PLANE_VISUALS = 10;

interface WorldCanvasProps {
  worldMap: DecodedWorldMap | null;
  ownerGridRef: React.MutableRefObject<Uint16Array | null>;
  dirtyPixelsRef: React.MutableRefObject<number[]>;
  fullRedrawSignal: number;
  snapshot: GameSnapshot | null;
  myPlayerId: number;
  activeBuildTool: BuildOrWeaponKey | null;
  pendingTarget?: { x: number; y: number; item: BuildOrWeaponKey } | null;
  selectedStructure?: StructureItem | null;
  isMainMenuBg?: boolean;
  zoomControlSignal?: { action: 'in' | 'out' | 'fit'; nonce: number } | null;
  onMapClick: (worldX: number, worldY: number, button: number, shiftKey: boolean) => void;
  onMapHover: (worldX: number, worldY: number) => void;
}

function hexToRgbaTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 120;
  const g = parseInt(clean.slice(2, 4), 16) || 120;
  const b = parseInt(clean.slice(4, 6), 16) || 120;
  return [r, g, b];
}

function packAbgr(r: number, g: number, b: number, a: number): number {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

export function formatCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(2).replace(/\.00$/, '')}K`;
  return `${Math.round(n)}`;
}

export const WorldCanvas: React.FC<WorldCanvasProps> = ({
  worldMap,
  ownerGridRef,
  dirtyPixelsRef,
  fullRedrawSignal,
  snapshot,
  myPlayerId,
  activeBuildTool,
  pendingTarget,
  selectedStructure,
  isMainMenuBg = false,
  zoomControlSignal,
  onMapClick,
  onMapHover,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseTerrainImageDataRef = useRef<ImageData | null>(null);
  const paintedCraterCountRef = useRef<number>(0);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayImageDataRef = useRef<ImageData | null>(null);
  const overlayBuf32Ref = useRef<Uint32Array | null>(null);
  const colorCacheRef = useRef<Map<number, { fill: number; border: number }>>(new Map());
  const aircraftTrailRef = useRef<Map<number, { x: number; y: number }[]>>(new Map());
  const lastShiftPlaceWorldRef = useRef<{ x: number; y: number } | null>(null);
  const playerRenderCacheRef = useRef<{
    players: PlayerEntity[];
    myPlayerId: number;
    byId: Map<number, PlayerEntity>;
    labelOrder: PlayerEntity[];
  } | null>(null);
  const railroadRouteCacheRef = useRef<{
    structures: StructureItem[];
    count: number;
    lastId: number;
    factories: StructureItem[];
    routes: Map<number, StructureItem[]>;
  } | null>(null);

  // Smooth camera state
  const camRef = useRef({
    x: MAP_WIDTH / 2,
    y: MAP_HEIGHT / 2,
    zoom: 0.62,
    targetX: MAP_WIDTH / 2,
    targetY: MAP_HEIGHT / 2,
    targetZoom: 0.62,
    initialized: false,
  });

  const dragRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    movedDist: 0,
  });

  const hoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const snapshotRef = useRef<GameSnapshot | null>(snapshot);
  snapshotRef.current = snapshot;
  const activeToolRef = useRef<BuildOrWeaponKey | null>(activeBuildTool);
  activeToolRef.current = activeBuildTool;
  const pendingTargetRef = useRef<{ x: number; y: number; item: BuildOrWeaponKey } | null>(pendingTarget || null);
  pendingTargetRef.current = pendingTarget || null;
  const selectedStructureRef = useRef<StructureItem | null>(selectedStructure || null);
  selectedStructureRef.current = selectedStructure || null;
  const myIdRef = useRef<number>(myPlayerId);
  myIdRef.current = myPlayerId;
  const keysRef = useRef<Set<string>>(new Set());

  // Compute initial zoomed-out fit so full 2064x1090 map sits centered like Screenshot 1
  const fitMapToViewport = (instant = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const padX = isMainMenuBg ? 0 : 96;
    const padY = isMainMenuBg ? 0 : 124;
    const availW = Math.max(320, rect.width - padX);
    const availH = Math.max(240, rect.height - padY);
    const fitZoom = isMainMenuBg
      ? Math.max(rect.width / MAP_WIDTH, rect.height / MAP_HEIGHT) * 1.25
      : Math.min(availW / MAP_WIDTH, availH / MAP_HEIGHT);
    const c = camRef.current;
    c.targetX = isMainMenuBg ? MAP_WIDTH * 0.52 : MAP_WIDTH / 2;
    c.targetY = isMainMenuBg ? MAP_HEIGHT * 0.44 : MAP_HEIGHT / 2 + 12;
    c.targetZoom = Math.max(0.32, Math.min(2.2, fitZoom));
    if (instant) {
      c.x = c.targetX;
      c.y = c.targetY;
      c.zoom = c.targetZoom;
      c.initialized = true;
    }
  };

  useEffect(() => {
    fitMapToViewport(true);
    const onResize = () => {
      if (!camRef.current.initialized) fitMapToViewport(true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isMainMenuBg]);

  useEffect(() => {
    if (!zoomControlSignal) return;
    const c = camRef.current;
    if (zoomControlSignal.action === 'in') {
      c.targetZoom = Math.min(10, c.targetZoom * 1.35);
    } else if (zoomControlSignal.action === 'out') {
      c.targetZoom = Math.max(0.32, c.targetZoom / 1.35);
    } else {
      fitMapToViewport(false);
    }
  }, [zoomControlSignal]);

  // Build static 2064x1090 terrain canvas + overlay buffer once when worldMap loads
  useEffect(() => {
    if (!worldMap) return;

    const tCanvas = document.createElement('canvas');
    tCanvas.width = MAP_WIDTH;
    tCanvas.height = MAP_HEIGHT;
    const tCtx = tCanvas.getContext('2d')!;
    const img = tCtx.createImageData(MAP_WIDTH, MAP_HEIGHT);
    const buf32 = new Uint32Array(img.data.buffer);

    // Smooth deterministic 2D noise + Voronoi province cells for crisp OpenFront topography
    const hash2 = (x: number, y: number) => {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    const vNoise = (x: number, y: number) => {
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
    };
    const smoothFbm = (x: number, y: number) =>
      0.55 * vNoise(x, y) +
      0.28 * vNoise(x * 2.03 + 11.7, y * 2.03 + 5.1) +
      0.17 * vNoise(x * 4.11 + 31.2, y * 4.11 + 19.4);

    // Compute subtle Worley/Voronoi border intensity at (x, y)
    const voronoiEdge = (x: number, y: number): boolean => {
      const scale = 0.036;
      const sx = x * scale;
      const sy = y * scale;
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      let d1 = 99;
      let d2 = 99;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = ix + dx;
          const cy = iy + dy;
          const px = cx + 0.15 + hash2(cx, cy) * 0.7;
          const py = cy + 0.15 + hash2(cx + 913, cy + 417) * 0.7;
          const dist = Math.hypot(sx - px, sy - py);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }
      return d2 - d1 < 0.045;
    };

    const { countryGrid, terrainGrid } = worldMap;

    const biomeRgb: [number, number, number][] = [
      [44, 108, 166],  // 0 ocean
      [168, 184, 128], // 1 plains (OpenFront sage-olive)
      [137, 160, 108], // 2 forest
      [204, 189, 139], // 3 desert
      [156, 152, 128], // 4 mountain
      [216, 220, 222], // 5 tundra/ice
    ];

    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = y * MAP_WIDTH;
      for (let x = 0; x < MAP_WIDTH; x++) {
        const idx = row + x;
        const terr = terrainGrid[idx];

        if (terr === 0) {
          // Clean OpenFront cerulean ocean with crisp 2px coastal shelf glow
          let coastDist = 4;
          if (
            (x > 0 && terrainGrid[idx - 1] !== 0) ||
            (x < MAP_WIDTH - 1 && terrainGrid[idx + 1] !== 0) ||
            (y > 0 && terrainGrid[idx - MAP_WIDTH] !== 0) ||
            (y < MAP_HEIGHT - 1 && terrainGrid[idx + MAP_WIDTH] !== 0)
          ) {
            coastDist = 1;
          } else if (
            (x > 1 && terrainGrid[idx - 2] !== 0) ||
            (x < MAP_WIDTH - 2 && terrainGrid[idx + 2] !== 0) ||
            (y > 1 && terrainGrid[idx - MAP_WIDTH * 2] !== 0) ||
            (y < MAP_HEIGHT - 2 && terrainGrid[idx + MAP_WIDTH * 2] !== 0)
          ) {
            coastDist = 2;
          }
          const latShift = Math.sin((y / MAP_HEIGHT) * Math.PI) * 7;
          const coastBoost = coastDist === 1 ? 18 : coastDist === 2 ? 9 : 0;
          const r = Math.round(40 + latShift * 0.45 + coastBoost * 0.75);
          const g = Math.round(104 + latShift * 0.75 + coastBoost * 0.9);
          const b = Math.round(164 + latShift * 0.65 + coastBoost);
          buf32[idx] = packAbgr(r, g, b, 255);
          continue;
        }

        const [br, bg, bb] = biomeRgb[terr] || biomeRgb[1];
        // Continuous floating-point NW hillshade relief (zero 4-bit blockiness)
        const e0 = smoothFbm(x * 0.026, y * 0.026);
        const ex = smoothFbm((x + 1.5) * 0.026, y * 0.026);
        const ey = smoothFbm(x * 0.026, (y + 1.5) * 0.026);
        const hill = ((e0 - ex) + (e0 - ey)) * 118 + (e0 - 0.5) * 24;

        let r = Math.max(24, Math.min(242, br + hill));
        let g = Math.max(24, Math.min(242, bg + hill));
        let b = Math.max(24, Math.min(242, bb + hill));

        // Crisp dark shoreline edge where land meets ocean
        const isCoast =
          x === 0 ||
          x === MAP_WIDTH - 1 ||
          y === 0 ||
          y === MAP_HEIGHT - 1 ||
          terrainGrid[idx - 1] === 0 ||
          terrainGrid[idx + 1] === 0 ||
          terrainGrid[idx - MAP_WIDTH] === 0 ||
          terrainGrid[idx + MAP_WIDTH] === 0;

        if (isCoast) {
          r *= 0.62;
          g *= 0.65;
          b *= 0.7;
        } else {
          // Subtle country outline + delicate Voronoi province borders on unclaimed terrain
          const cid = countryGrid[idx];
          const isCountryBorder =
            countryGrid[idx - 1] !== cid || countryGrid[idx - MAP_WIDTH] !== cid;
          if (isCountryBorder) {
            r *= 0.8;
            g *= 0.8;
            b *= 0.8;
          } else if (voronoiEdge(x, y)) {
            r *= 0.91;
            g *= 0.91;
            b *= 0.91;
          }
        }

        buf32[idx] = packAbgr(r, g, b, 255);
      }
    }

    tCtx.putImageData(img, 0, 0);
    terrainCanvasRef.current = tCanvas;
    baseTerrainImageDataRef.current = new ImageData(
      new Uint8ClampedArray(img.data),
      MAP_WIDTH,
      MAP_HEIGHT
    );
    paintedCraterCountRef.current = 0;

    const oCanvas = document.createElement('canvas');
    oCanvas.width = MAP_WIDTH;
    oCanvas.height = MAP_HEIGHT;
    const oCtx = oCanvas.getContext('2d')!;
    const oImg = oCtx.createImageData(MAP_WIDTH, MAP_HEIGHT);
    overlayCanvasRef.current = oCanvas;
    overlayImageDataRef.current = oImg;
    overlayBuf32Ref.current = new Uint32Array(oImg.data.buffer);
  }, [worldMap]);

  const syncColorCache = (snap: GameSnapshot | null, clearFirst = false) => {
    const cache = colorCacheRef.current;
    if (clearFirst) cache.clear();
    if (!snap) return;
    for (const p of snap.players) {
      const [r, g, b] = hexToRgbaTuple(p.color);
      const fill = packAbgr(r, g, b, 190);
      const border = packAbgr(
        Math.max(10, Math.round(r * 0.5)),
        Math.max(10, Math.round(g * 0.5)),
        Math.max(10, Math.round(b * 0.5)),
        248
      );
      cache.set(p.id, { fill, border });
    }
  };

  // Sync player color cache from snapshot
  useEffect(() => {
    syncColorCache(snapshot, false);
  }, [snapshot]);

  // Full overlay & base terrain repaint when match initializes or reconnects
  useEffect(() => {
    const tCanvas = terrainCanvasRef.current;
    const baseTerrain = baseTerrainImageDataRef.current;
    if (tCanvas && baseTerrain) {
      tCanvas.getContext('2d')!.putImageData(baseTerrain, 0, 0);
      paintedCraterCountRef.current = 0;
    }

    const ownerGrid = ownerGridRef.current;
    const buf32 = overlayBuf32Ref.current;
    const oCanvas = overlayCanvasRef.current;
    const oImg = overlayImageDataRef.current;
    if (!ownerGrid || !buf32 || !oCanvas || !oImg) return;

    syncColorCache(snapshotRef.current, true);

    const cache = colorCacheRef.current;
    for (let y = 0; y < MAP_HEIGHT; y++) {
      const row = y * MAP_WIDTH;
      for (let x = 0; x < MAP_WIDTH; x++) {
        const idx = row + x;
        const oid = ownerGrid[idx];
        if (oid === 0) {
          buf32[idx] = 0;
          continue;
        }
        const col = cache.get(oid);
        if (!col) {
          buf32[idx] = 0;
          continue;
        }
        const isEdge =
          x === 0 ||
          x === MAP_WIDTH - 1 ||
          y === 0 ||
          y === MAP_HEIGHT - 1 ||
          ownerGrid[idx - 1] !== oid ||
          ownerGrid[idx + 1] !== oid ||
          ownerGrid[idx - MAP_WIDTH] !== oid ||
          ownerGrid[idx + MAP_WIDTH] !== oid;
        buf32[idx] = isEdge ? col.border : col.fill;
      }
    }
    oCanvas.getContext('2d')!.putImageData(oImg, 0, 0);
  }, [fullRedrawSignal, worldMap]);

  // Keyboard panning (WASD / Arrow keys)
  useEffect(() => {
    if (isMainMenuBg) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      keysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isMainMenuBg]);

  // Main 60 FPS Render Loop
  useEffect(() => {
    let rafId = 0;

    const applyIncrementalDiffs = () => {
      const diffs = dirtyPixelsRef.current;
      const ownerGrid = ownerGridRef.current;
      const buf32 = overlayBuf32Ref.current;
      const oCanvas = overlayCanvasRef.current;
      const oImg = overlayImageDataRef.current;
      if (!diffs.length || !ownerGrid || !buf32 || !oCanvas || !oImg) return;

      syncColorCache(snapshotRef.current, false);
      const cache = colorCacheRef.current;
      const updateOne = (idx: number) => {
        if (idx < 0 || idx >= ownerGrid.length) return;
        const oid = ownerGrid[idx];
        if (oid === 0) {
          buf32[idx] = 0;
          return;
        }
        const col = cache.get(oid);
        if (!col) return;
        const x = idx % MAP_WIDTH;
        const y = (idx / MAP_WIDTH) | 0;
        const isEdge =
          x === 0 ||
          x === MAP_WIDTH - 1 ||
          y === 0 ||
          y === MAP_HEIGHT - 1 ||
          ownerGrid[idx - 1] !== oid ||
          ownerGrid[idx + 1] !== oid ||
          ownerGrid[idx - MAP_WIDTH] !== oid ||
          ownerGrid[idx + MAP_WIDTH] !== oid;
        buf32[idx] = isEdge ? col.border : col.fill;
      };

      for (let i = 0; i < diffs.length; i += 2) {
        const idx = diffs[i];
        updateOne(idx);
        updateOne(idx - 1);
        updateOne(idx + 1);
        updateOne(idx - MAP_WIDTH);
        updateOne(idx + MAP_WIDTH);
      }
      dirtyPixelsRef.current = [];
      oCanvas.getContext('2d')!.putImageData(oImg, 0, 0);
    };

    let lastRenderTime = 0;
    const render = (frameTime: number) => {
      rafId = requestAnimationFrame(render);
      // Keep the canvas refresh at 60 fps on high-refresh displays. The server
      // simulation runs independently, so rendering more often adds heat without detail.
      if (frameTime - lastRenderTime < 1000 / 60) return;
      lastRenderTime = frameTime;
      const canvas = canvasRef.current;
      const tCanvas = terrainCanvasRef.current;
      const oCanvas = overlayCanvasRef.current;
      if (!canvas || !tCanvas || !oCanvas) return;

      applyIncrementalDiffs();

      // Paint any newly created permanent Meteor water craters onto terrainCanvas with coastal shelf rim
      const curSnap = snapshotRef.current;
      if (curSnap && curSnap.craters && curSnap.craters.length > paintedCraterCountRef.current) {
        const tCtx = tCanvas.getContext('2d');
        if (tCtx) {
          for (let ci = paintedCraterCountRef.current; ci < curSnap.craters.length; ci++) {
            const cr = curSnap.craters[ci];
            tCtx.save();
            const g = tCtx.createRadialGradient(cr.x, cr.y, cr.r * 0.25, cr.x, cr.y, cr.r);
            g.addColorStop(0, '#2868a4');
            g.addColorStop(0.84, '#367cb9');
            g.addColorStop(1, '#4c93cb');
            tCtx.fillStyle = g;
            tCtx.strokeStyle = '#1b4770';
            tCtx.lineWidth = 2.0;
            tCtx.beginPath();
            tCtx.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2);
            tCtx.fill();
            tCtx.stroke();
            tCtx.restore();
          }
          paintedCraterCountRef.current = curSnap.craters.length;
        }
      }

      // Capping backing resolution avoids a large GPU memory spike on 3x/4x displays.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const c = camRef.current;
      // Keyboard pan
      const panSpeed = 12 / c.zoom;
      if (keysRef.current.has('w') || keysRef.current.has('arrowup')) c.targetY -= panSpeed;
      if (keysRef.current.has('s') || keysRef.current.has('arrowdown')) c.targetY += panSpeed;
      if (keysRef.current.has('a') || keysRef.current.has('arrowleft')) c.targetX -= panSpeed;
      if (keysRef.current.has('d') || keysRef.current.has('arrowright')) c.targetX += panSpeed;

      c.targetX = Math.max(0, Math.min(MAP_WIDTH, c.targetX));
      c.targetY = Math.max(0, Math.min(MAP_HEIGHT, c.targetY));

      // Smooth exponential damping
      c.x += (c.targetX - c.x) * 0.24;
      c.y += (c.targetY - c.y) * 0.24;
      c.zoom += (c.targetZoom - c.zoom) * 0.24;

      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Dark outer arena background matching Screenshot 1
      ctx.fillStyle = '#14161a';
      ctx.fillRect(0, 0, rect.width, rect.height);

      const viewCenterX = rect.width / 2;
      const viewCenterY = rect.height / 2;
      const mapLeft = viewCenterX - c.x * c.zoom;
      const mapTop = viewCenterY - c.y * c.zoom;
      const mapW = MAP_WIDTH * c.zoom;
      const mapH = MAP_HEIGHT * c.zoom;

      // Subtle map frame shadow & border when zoomed out
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(mapLeft - 0.5, mapTop - 0.5, mapW + 1, mapH + 1);

      // Draw terrain layer smoothly so hills and coastlines never block out
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tCanvas, mapLeft, mapTop, mapW, mapH);

      // Draw crisp territory overlay layer
      ctx.imageSmoothingEnabled = c.zoom < 1.0;
      ctx.drawImage(oCanvas, mapLeft, mapTop, mapW, mapH);
      ctx.restore();

      const snap = snapshotRef.current;
      if (!snap) return;

      let playerCache = playerRenderCacheRef.current;
      if (playerCache?.players !== snap.players || playerCache.myPlayerId !== myIdRef.current) {
        const byId = new Map<number, PlayerEntity>();
        for (const player of snap.players) byId.set(player.id, player);
        const labelOrder = [...snap.players].sort((a, b) => {
          if (a.id === myIdRef.current) return -1;
          if (b.id === myIdRef.current) return 1;
          return b.tiles - a.tiles;
        });
        playerCache = { players: snap.players, myPlayerId: myIdRef.current, byId, labelOrder };
        playerRenderCacheRef.current = playerCache;
      }

      const lastStructureId = snap.structures.at(-1)?.id ?? 0;
      let railroadCache = railroadRouteCacheRef.current;
      if (
        railroadCache?.structures !== snap.structures ||
        railroadCache.count !== snap.structures.length ||
        railroadCache.lastId !== lastStructureId
      ) {
        const routes = new Map<number, StructureItem[]>();
        const factories = snap.structures.filter((item) => item.type === 'factory');
        const destinations: StructureItem[] = [];
        for (const structure of snap.structures) {
          if (structure.type === 'city' || structure.type === 'port') destinations.push(structure);
        }
        for (const factory of factories) {
          const nearby: Array<{ item: StructureItem; distanceSq: number }> = [];
          for (const item of destinations) {
            if (item.ownerId === factory.ownerId) {
              const dx = item.x - factory.x;
              const dy = item.y - factory.y;
              const distanceSq = dx * dx + dy * dy;
              if (distanceSq <= 320 * 320) nearby.push({ item, distanceSq });
            }
          }
          nearby.sort((a, b) => a.distanceSq - b.distanceSq);
          routes.set(factory.id, nearby.slice(0, 4).map(({ item }) => item));
        }
        railroadCache = {
          structures: snap.structures,
          count: snap.structures.length,
          lastId: lastStructureId,
          factories,
          routes,
        };
        railroadRouteCacheRef.current = railroadCache;
      }

      const worldToScreen = (wx: number, wy: number) => ({
        sx: mapLeft + wx * c.zoom,
        sy: mapTop + wy * c.zoom,
      });

      const timeSec = performance.now() / 1000;
      const unitScale = Math.max(0.72, Math.min(1.55, 0.72 * Math.sqrt(c.zoom) + 0.24));

      // Draw Toxic Radioactive Green Fallout Zones
      if (snap.falloutZones) {
        for (const fz of snap.falloutZones) {
          const { sx, sy } = worldToScreen(fz.x, fz.y);
          const rPx = fz.radius * c.zoom;
          if (sx < -rPx || sx > rect.width + rPx || sy < -rPx || sy > rect.height + rPx) continue;
          drawFalloutZone(ctx, sx, sy, rPx, fz.age, fz.duration);
        }
      }

      // Draw Real Railroad Tracks Connecting Factories to Cities and Ports
      const factories = railroadCache.factories;
      if (factories.length > 0) {
        for (const f of factories) {
          const { sx: fsx, sy: fsy } = worldToScreen(f.x, f.y);
          for (const dest of railroadCache.routes.get(f.id) || []) {
            const { sx: dsx, sy: dsy } = worldToScreen(dest.x, dest.y);
            drawRailroadTrack(ctx, fsx, fsy, dsx, dsy);
          }
        }
      }

      // Draw Structures with crisp tactical medallion textures & level badges
      let airportVisualCount = 0;
      for (const s of snap.structures) {
        const { sx, sy } = worldToScreen(s.x, s.y);
        if (sx < -24 || sx > rect.width + 24 || sy < -24 || sy > rect.height + 24) continue;
        if (isMainMenuBg && s.type === 'airport' && airportVisualCount >= MAX_AIRPORT_PLANE_VISUALS) continue;
        const owner = playerCache!.byId.get(s.ownerId);
        const col = owner?.color || '#ffffff';
        const isDisabled = (s.disabledUntilTick || 0) > snap.tick;
        const iconR = Math.max(6.2, Math.min(12.2, 6.2 * Math.sqrt(c.zoom)));
        drawStructureBadge(ctx, sx, sy, iconR, s.type, col, isDisabled, timeSec, s.level || 1);

        // Cosmetic airport traffic is capped independently of cargo planes,
        // fighters, and bombers in the actual simulation.
        if (s.type === 'airport') {
          if (airportVisualCount < MAX_AIRPORT_PLANE_VISUALS) {
            const phase = timeSec * 0.7 + s.id * 1.9;
            const orbitX = sx + Math.cos(phase) * iconR * 1.05;
            const orbitY = sy + Math.sin(phase) * iconR * 0.62;
            drawAirportVisualPlane(
              ctx,
              orbitX,
              orbitY,
              phase + Math.PI / 2,
              unitScale * 0.58,
              col
            );
          }
          airportVisualCount++;
        }

        // Highlight selected structure
        if (selectedStructureRef.current && selectedStructureRef.current.id === s.id) {
          ctx.save();
          const ringR = iconR + 4.5 + Math.sin(timeSec * 6) * 1.5;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw Naval Ships (Transports, Warships, Aircraft Carriers)
      for (const ship of snap.ships) {
        const { sx, sy } = worldToScreen(ship.x, ship.y);
        if (sx < -36 || sx > rect.width + 36 || sy < -36 || sy > rect.height + 36) continue;
        const owner = playerCache!.byId.get(ship.ownerId);
        const col = owner?.color || '#ffffff';

        ctx.save();
        if (ship.type === 'transport') {
          const dest = worldToScreen(ship.targetX, ship.targetY);
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(dest.sx, dest.sy);
          ctx.stroke();
          ctx.setLineDash([]);
          const ang = Math.atan2(ship.targetY - ship.startY, ship.targetX - ship.startX);
          drawTransportSprite(ctx, sx, sy, ang, unitScale * 0.95, col);
          if (c.zoom >= 0.7) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = 'rgba(10,12,18,0.85)';
            ctx.lineWidth = 2.5;
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.strokeText(formatCompact(ship.troops), sx, sy - 9 * unitScale);
            ctx.fillText(formatCompact(ship.troops), sx, sy - 9 * unitScale);
          }
        } else if (ship.type === 'carrier') {
          const orbitAng = ship.progress + Math.PI / 2;
          drawCarrierSprite(ctx, sx, sy, orbitAng, unitScale * 1.05, col, timeSec);
        } else {
          const orbitAng = ship.progress + Math.PI / 2;
          drawWarshipSprite(ctx, sx, sy, orbitAng, unitScale * 0.95, col, timeSec);
        }
        ctx.restore();
      }

      // Draw Aircraft (Cargo Planes with contrails, Fighter Jets, Carrier Bombers)
      if (snap.aircraft) {
        const activeIds = new Set<number>();
        for (const ac of snap.aircraft) {
          activeIds.add(ac.id);
          let trail = aircraftTrailRef.current.get(ac.id);
          if (!trail) {
            trail = [];
            aircraftTrailRef.current.set(ac.id, trail);
          }
          const last = trail[trail.length - 1];
          if (!last || Math.hypot(ac.x - last.x, ac.y - last.y) >= 4) {
            trail.push({ x: ac.x, y: ac.y });
            if (trail.length > 14) trail.shift();
          }

          const { sx, sy } = worldToScreen(ac.x, ac.y);
          if (sx < -40 || sx > rect.width + 40 || sy < -40 || sy > rect.height + 40) continue;
          const owner = playerCache!.byId.get(ac.ownerId);
          const ang = Math.atan2(ac.targetY - ac.y, ac.targetX - ac.x);

          // Faint contrail behind flying planes
          if (trail.length >= 2 && ac.refuelTimer <= 0) {
            ctx.save();
            ctx.strokeStyle =
              ac.type === 'cargo'
                ? ac.seizedByOwnerId
                  ? 'rgba(56, 189, 248, 0.35)'
                  : 'rgba(248, 250, 252, 0.28)'
                : ac.type === 'bomber'
                ? 'rgba(251, 146, 60, 0.3)'
                : 'rgba(186, 230, 253, 0.3)';
            ctx.lineWidth = ac.type === 'cargo' ? 1.4 : 1.1;
            ctx.beginPath();
            for (let ti = 0; ti < trail.length; ti++) {
              const tp = worldToScreen(trail[ti].x, trail[ti].y);
              if (ti === 0) ctx.moveTo(tp.sx, tp.sy);
              else ctx.lineTo(tp.sx, tp.sy);
            }
            ctx.lineTo(sx, sy);
            ctx.stroke();
            ctx.restore();
          }

          if (ac.type === 'cargo') {
            if (ac.seizedByOwnerId) {
              const dest = worldToScreen(ac.targetX, ac.targetY);
              ctx.save();
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
              ctx.setLineDash([4, 4]);
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(sx, sy);
              ctx.lineTo(dest.sx, dest.sy);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }
            drawCargoPlaneSprite(
              ctx,
              sx,
              sy,
              ang,
              unitScale * 0.96,
              owner?.color || '#f59e0b',
              Boolean(ac.seizedByOwnerId),
              timeSec
            );
          } else if (ac.type === 'bomber') {
            drawBomberSprite(ctx, sx, sy, ang, unitScale * 0.95, owner?.color || '#fb923c');
          } else {
            drawFighterJetSprite(
              ctx,
              sx,
              sy,
              ang,
              unitScale * 0.95,
              owner?.color || '#38bdf8',
              ac.refuelTimer > 0,
              Math.max(0, Math.min(1, ac.fuel / 15)),
              timeSec
            );
          }
        }
        // Prune completed aircraft trails
        for (const id of aircraftTrailRef.current.keys()) {
          if (!activeIds.has(id)) aircraftTrailRef.current.delete(id);
        }
      }

      // Draw Oriented Missiles, EMPs, Orbital Beams, and Meteors
      for (const m of snap.missiles) {
        const p0 = worldToScreen(m.startX, m.startY);
        const p1 = worldToScreen(m.targetX, m.targetY);
        const pr = Math.max(0, Math.min(1, m.progress));
        const liftPeak = m.type === 'orbital' || m.type === 'meteor' ? 0 : 42 * c.zoom;
        const curX = p0.sx + (p1.sx - p0.sx) * pr;
        const curY = p0.sy + (p1.sy - p0.sy) * pr - Math.sin(pr * Math.PI) * liftPeak;

        // Tangent vector along quadratic arc for realistic missile orientation
        const vx = p1.sx - p0.sx;
        const vy = p1.sy - p0.sy - Math.cos(pr * Math.PI) * Math.PI * liftPeak;
        const ang = Math.atan2(vy, vx);

        ctx.save();
        if (m.type === 'orbital') {
          const beamGrad = ctx.createLinearGradient(p1.sx - 8, 0, p1.sx + 8, 0);
          beamGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
          beamGrad.addColorStop(0.5, 'rgba(244, 63, 94, 0.85)');
          beamGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
          ctx.fillStyle = beamGrad;
          ctx.fillRect(p1.sx - 8, 0, 16, curY);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(p1.sx, 0);
          ctx.lineTo(p1.sx, curY);
          ctx.stroke();

          // Target lock ring on ground
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.75)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p1.sx, p1.sy, 14 * (1 - pr * 0.5), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle =
            m.type === 'emp'
              ? 'rgba(56, 189, 248, 0.78)'
              : m.type === 'meteor'
              ? 'rgba(251, 146, 60, 0.85)'
              : m.type === 'mirv'
              ? 'rgba(244, 63, 94, 0.78)'
              : 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = m.type === 'meteor' ? 3.2 : 1.7;
          if (m.type !== 'meteor') ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.quadraticCurveTo(
            (p0.sx + p1.sx) / 2,
            (p0.sy + p1.sy) / 2 - liftPeak * 1.15,
            curX,
            curY
          );
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        if (m.type !== 'orbital') {
          drawMissileSprite(ctx, curX, curY, ang, unitScale * 0.95, m.type, pr, timeSec);
        } else {
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Draw Multi-Stage OpenFront Explosions
      for (const ex of snap.explosions) {
        const { sx, sy } = worldToScreen(ex.x, ex.y);
        if (sx < -160 || sx > rect.width + 160 || sy < -160 || sy > rect.height + 160) continue;
        drawOpenFrontExplosion(ctx, sx, sy, ex.radius * c.zoom, ex.kind, ex.age / 1.2, ex.id);
      }

      // Draw Crisp Screen-Space Nation & Tribe Labels (with smart collision culling)
      if (!isMainMenuBg) {
        const placedBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
        const sortedForLabels = playerCache.labelOrder;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (const p of sortedForLabels) {
        if (!p.isAlive || p.tiles === 0) continue;
        const { sx, sy } = worldToScreen(p.labelX, p.labelY);
        if (sx < -60 || sx > rect.width + 60 || sy < -30 || sy > rect.height + 30) continue;

        // Screen radius estimate of entity territory
        const screenRadius = Math.sqrt(p.tiles / Math.PI) * c.zoom;
        const isMe = p.id === myIdRef.current;
        if (!isMe && !p.isHuman && screenRadius < 4.5 && c.zoom < 1.2) continue;

        const fontSize = isMe
          ? Math.max(11, Math.min(18, Math.round(11 + screenRadius * 0.14)))
          : Math.max(9, Math.min(15, Math.round(8.5 + screenRadius * 0.14)));

        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        const nameW = ctx.measureText(p.name).width;
        const boxW = Math.max(40, nameW + 10);
        const boxH = fontSize * 2 + 4;
        const x0 = sx - boxW / 2;
        const y0 = sy - boxH / 2;
        const x1 = sx + boxW / 2;
        const y1 = sy + boxH / 2;

        // Overlap culling (keep player's own label always visible)
        let overlaps = false;
        if (!isMe) {
          for (const b of placedBoxes) {
            if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) {
              overlaps = true;
              break;
            }
          }
        }
        if (overlaps) continue;
        placedBoxes.push({ x0, y0, x1, y1 });

        // Clean high-contrast halo + fill matching Screenshot 1
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10, 12, 16, 0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(p.name, sx, sy - fontSize * 0.42);
        ctx.fillStyle = isMe ? '#ffffff' : p.isHuman ? '#fef08a' : '#f1f5f9';
        ctx.fillText(p.name, sx, sy - fontSize * 0.42);

        const troopText = formatCompact(p.troops);
        ctx.font = `700 ${Math.max(8, fontSize - 2)}px "JetBrains Mono", monospace`;
        ctx.lineWidth = 2.5;
        ctx.strokeText(troopText, sx, sy + fontSize * 0.52);
        ctx.fillStyle = isMe ? '#fde047' : '#e2e8f0';
          ctx.fillText(troopText, sx, sy + fontSize * 0.52);
        }
      }

      // Draw Hover Reticle / Build Blast Preview
      const hw = hoverWorldRef.current;
      if (hw && !isMainMenuBg) {
        const { sx, sy } = worldToScreen(hw.x, hw.y);
        const tool = activeToolRef.current;
        if (tool) {
          const isOffensive =
            tool === 'atom' ||
            tool === 'hydrogen' ||
            tool === 'mirv' ||
            tool === 'cluster' ||
            tool === 'orbital' ||
            tool === 'meteor';
          const isEconomic =
            tool === 'city' || tool === 'factory' || tool === 'port' || tool === 'airport';

          const rad =
            tool === 'hydrogen'
              ? 62 * c.zoom
              : tool === 'mirv'
              ? 55 * c.zoom
              : tool === 'orbital'
              ? 44 * c.zoom
              : tool === 'artillery'
              ? 40 * c.zoom
              : tool === 'atom' || tool === 'defense'
              ? 32 * c.zoom
              : tool === 'emp' || tool === 'cluster'
              ? 30 * c.zoom
              : tool === 'meteor'
              ? 28 * c.zoom
              : tool === 'sam'
              ? 55 * c.zoom
              : tool === 'airport'
              ? Math.max(14, 18 * c.zoom)
              : Math.max(10, 12 * c.zoom);

          const strokeCol = isOffensive
            ? 'rgba(244, 63, 94, 0.9)'
            : isEconomic
            ? 'rgba(250, 204, 21, 0.88)'
            : 'rgba(56, 189, 248, 0.9)';
          const fillCol = isOffensive
            ? 'rgba(244, 63, 94, 0.09)'
            : isEconomic
            ? 'rgba(250, 204, 21, 0.09)'
            : 'rgba(56, 189, 248, 0.09)';

          ctx.save();
          ctx.fillStyle = fillCol;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.75;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Crisp center crosshair pip
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx - 6, sy);
          ctx.lineTo(sx - 2, sy);
          ctx.moveTo(sx + 2, sy);
          ctx.lineTo(sx + 6, sy);
          ctx.moveTo(sx, sy - 6);
          ctx.lineTo(sx, sy - 2);
          ctx.moveTo(sx, sy + 2);
          ctx.lineTo(sx, sy + 6);
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [worldMap, isMainMenuBg]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const c = camRef.current;
    const wx = (sx - rect.width / 2) / c.zoom + c.x;
    const wy = (sy - rect.height / 2) / c.zoom + c.y;
    return { wx, wy };
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (isMainMenuBg) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const c = camRef.current;
    const worldBeforeX = (mouseX - rect.width / 2) / c.targetZoom + c.targetX;
    const worldBeforeY = (mouseY - rect.height / 2) / c.targetZoom + c.targetY;

    const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
    const nextZoom = Math.max(0.32, Math.min(10.0, c.targetZoom * factor));

    c.targetZoom = nextZoom;
    c.targetX = worldBeforeX - (mouseX - rect.width / 2) / nextZoom;
    c.targetY = worldBeforeY - (mouseY - rect.height / 2) / nextZoom;
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isMainMenuBg) return;
    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      camStartX: camRef.current.targetX,
      camStartY: camRef.current.targetY,
      movedDist: 0,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isMainMenuBg) return;
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    if (wx >= 0 && wx < MAP_WIDTH && wy >= 0 && wy < MAP_HEIGHT) {
      hoverWorldRef.current = { x: wx, y: wy };
      onMapHover(wx, wy);
    } else {
      hoverWorldRef.current = null;
    }

    const d = dragRef.current;
    if (!d.isDragging) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    d.movedDist = Math.hypot(dx, dy);
    if (d.movedDist > 4) {
      const c = camRef.current;
      c.targetX = Math.max(0, Math.min(MAP_WIDTH, d.camStartX - dx / c.zoom));
      c.targetY = Math.max(0, Math.min(MAP_HEIGHT, d.camStartY - dy / c.zoom));
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isMainMenuBg) return;
    const d = dragRef.current;
    d.isDragging = false;
    if (d.movedDist <= 5) {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      if (wx >= 0 && wx < MAP_WIDTH && wy >= 0 && wy < MAP_HEIGHT) {
        onMapClick(wx, wy, e.button, e.shiftKey);
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        dragRef.current.isDragging = false;
        hoverWorldRef.current = null;
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`block w-full h-full ${
        isMainMenuBg ? 'pointer-events-none' : activeBuildTool ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
      }`}
    />
  );
};
