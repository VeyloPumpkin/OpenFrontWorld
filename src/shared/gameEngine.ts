import {
  ARSENAL_EXTRA_CATALOG,
  AircraftEntity,
  ArmoryItemId,
  BUILD_CATALOG,
  BattleExplosion,
  BuildOrWeaponKey,
  CombatPreview,
  FalloutZone,
  GameConfig,
  GameSnapshot,
  MatchPhase,
  MeteorCrater,
  MissileFlight,
  NavalShip,
  PLAYER_COLOR_PALETTE,
  PlayerEntity,
  StructureItem,
  StructureType,
  getStructureCost,
  getStructureMaxLevel,
  getStructureUpgradeCost,
} from './types';
import { DecodedWorldMap } from './worldBinary';
import { MAP_HEIGHT, MAP_WIDTH, REAL_WORLD_STATES, WORLD_TRIBES } from './worldCatalog';

const TERRAIN_COST = [999, 1.0, 1.25, 1.15, 1.85, 1.3];

const STATE_PALETTE = [
  '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4',
  '#ec4899', '#84cc16', '#f97316', '#6366f1', '#14b8a6', '#d946ef',
  '#0ea5e9', '#e11d48', '#22c55e', '#eab308', '#a855f7', '#fb7185',
];

const TRIBE_PALETTE = [
  '#8d99ae', '#a3b18a', '#b5838d', '#bc6c25', '#6b705c', '#cb997e',
  '#84a98c', '#9c6644', '#7f5539', '#6d6875', '#588157', '#b08968',
];

interface HeapNode {
  idx: number;
  score: number;
}

class MinHeap {
  private data: HeapNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(idx: number, score: number): void {
    const arr = this.data;
    arr.push({ idx, score });
    let i = arr.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (arr[p].score <= arr[i].score) break;
      const tmp = arr[p];
      arr[p] = arr[i];
      arr[i] = tmp;
      i = p;
    }
  }

  pop(): HeapNode | undefined {
    const arr = this.data;
    if (arr.length === 0) return undefined;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let i = 0;
      const len = arr.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < len && arr[l].score < arr[smallest].score) smallest = l;
        if (r < len && arr[r].score < arr[smallest].score) smallest = r;
        if (smallest === i) break;
        const tmp = arr[i];
        arr[i] = arr[smallest];
        arr[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

interface AttackWave {
  id: number;
  ownerId: number;
  targetId: number; // 0 = neutral/any, >0 = target entity id
  targetX: number;
  targetY: number;
  remainingTroops: number;
  heap: MinHeap;
  visited: Set<number>;
  stalledTicks: number;
}

export interface EngineEvent {
  kind: 'expand' | 'clash' | 'annex' | 'nuke' | 'build' | 'victory';
  actorId: number;
}

export interface HumanSeed {
  clientId: string;
  name: string;
  color: string;
  unlockedItems?: ArmoryItemId[];
}

export class OpenFrontEngine {
  readonly width = MAP_WIDTH;
  readonly height = MAP_HEIGHT;
  readonly totalLandPixels: number;
  readonly countryGrid: Uint16Array;
  readonly terrainGrid: Uint8Array;
  readonly ownerGrid: Uint16Array;

  config: GameConfig;
  tick = 0;
  phase: MatchPhase = 'spawning';
  spawnTimer = 6.0; // 6 seconds to pick starting nation/spot
  winnerId: number | null = null;

  players = new Map<number, PlayerEntity>();
  humanSpawned = new Set<number>();
  bbox = new Map<number, { minX: number; minY: number; maxX: number; maxY: number; sumX: number; sumY: number }>();

  structures: StructureItem[] = [];
  ships: NavalShip[] = [];
  aircraft: AircraftEntity[] = [];
  missiles: MissileFlight[] = [];
  explosions: BattleExplosion[] = [];
  craters: MeteorCrater[] = [];
  falloutZones: FalloutZone[] = [];
  recentKillFeed: string[] = [];

  formatMatchTime(): string {
    const sec = Math.floor(this.tick / 20);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  private waves: AttackWave[] = [];
  private nextWaveId = 1;
  private nextEntityId = 1;
  private nextObjId = 1;
  private tickDiffs: number[] = [];
  private tickEvents: EngineEvent[] = [];
  private airportCargoEma = new Map<number, number>();
  private aiRetaliationCooldown = new Map<number, number>();

  constructor(world: DecodedWorldMap, config: GameConfig, humans: HumanSeed[]) {
    this.countryGrid = world.countryGrid;
    this.terrainGrid = new Uint8Array(world.terrainGrid);
    this.totalLandPixels = world.totalLandPixels;
    this.ownerGrid = new Uint16Array(MAP_WIDTH * MAP_HEIGHT);
    this.config = {
      ...config,
      winPercentage: Math.max(75, Math.min(99, Math.round(config.winPercentage || 80))),
    };

    // 1. Register human players (wait for spawn click during spawning phase)
    humans.forEach((h, i) => {
      const id = this.nextEntityId++;
      this.players.set(id, {
        id,
        clientId: h.clientId,
        name: h.name.trim() || `Commander ${i + 1}`,
        color: h.color || PLAYER_COLOR_PALETTE[i % PLAYER_COLOR_PALETTE.length],
        isHuman: true,
        isTribe: false,
        isAlive: true,
        troops: 2400,
        maxTroops: 12000,
        troopRate: 64,
        gold: 45000,
        goldRate: 1000,
        tiles: 0,
        pctOfWorld: 0,
        defensePower: 1200,
        labelX: MAP_WIDTH / 2,
        labelY: MAP_HEIGHT / 2,
        kills: 0,
        cityCount: 0,
        factoryCount: 0,
        portCount: 0,
        defensePostCount: 0,
        samCount: 0,
        siloCount: 0,
        artilleryCount: 0,
        airportCount: 0,
        allies: [],
        underAttackBy: null,
        underAttackUntilTick: 0,
        reinforcementsCooldownUntilTick: 0,
        unlockedItems: h.unlockedItems || [],
      });
    });

    // 2. Spawn all Real-World States
    if (this.config.spawnRealStates) {
      REAL_WORLD_STATES.forEach((st, idx) => {
        const id = this.nextEntityId++;
        const radius = st.pixels > 8000 ? 7 : st.pixels > 2000 ? 6 : st.pixels > 400 ? 5 : 3;
        const startMax = 12000;
        const p: PlayerEntity = {
          id,
          name: st.name,
          color: STATE_PALETTE[idx % STATE_PALETTE.length],
          isHuman: false,
          isTribe: false,
          isAlive: true,
          troops: 4800 + Math.min(2000, Math.floor(st.pixels * 0.15)),
          maxTroops: startMax,
          troopRate: 48,
          gold: 18000,
          goldRate: 400,
          tiles: 0,
          pctOfWorld: 0,
          defensePower: 900,
          labelX: st.seedX,
          labelY: st.seedY,
          kills: 0,
          cityCount: 0,
          factoryCount: 0,
          portCount: 0,
          defensePostCount: 0,
          samCount: 0,
          siloCount: 0,
          artilleryCount: 0,
          airportCount: 0,
          allies: [],
        };
        this.players.set(id, p);
        this.stampTerritory(id, st.seedX, st.seedY, radius, false);
        if (p.tiles === 0) {
          p.isAlive = false;
        }
      });
    }

    // 3. Spawn ~130 Tribes across continents & frontier regions
    if (this.config.spawnTribes) {
      WORLD_TRIBES.forEach((tr, idx) => {
        const id = this.nextEntityId++;
        const p: PlayerEntity = {
          id,
          name: tr.name,
          color: TRIBE_PALETTE[idx % TRIBE_PALETTE.length],
          isHuman: false,
          isTribe: true,
          isAlive: true,
          troops: 1900 + (idx % 5) * 180,
          maxTroops: 4500,
          troopRate: 26,
          gold: 8000,
          goldRate: 180,
          tiles: 0,
          pctOfWorld: 0,
          defensePower: 420,
          labelX: tr.seedX,
          labelY: tr.seedY,
          kills: 0,
          cityCount: 0,
          factoryCount: 0,
          portCount: 0,
          defensePostCount: 0,
          samCount: 0,
          siloCount: 0,
          artilleryCount: 0,
          airportCount: 0,
          allies: [],
        };
        this.players.set(id, p);
        this.stampTerritory(id, tr.seedX, tr.seedY, 4, false);
        if (p.tiles === 0) {
          p.isAlive = false;
        }
      });
    }

    this.recalculateStats();
    this.tickDiffs = [];
  }

  private stampTerritory(ownerId: number, cx: number, cy: number, radius: number, allowOverwrite: boolean): number {
    const p = this.players.get(ownerId);
    if (!p) return 0;

    let claimed = 0;
    const r2 = radius * radius;
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(MAP_WIDTH - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(MAP_HEIGHT - 1, Math.ceil(cy + radius));

    for (let y = minY; y <= maxY; y++) {
      const row = y * MAP_WIDTH;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        const idx = row + x;
        if (this.terrainGrid[idx] === 0) continue; // never paint ocean
        const prev = this.ownerGrid[idx];
        if (prev === ownerId) continue;
        if (prev !== 0 && !allowOverwrite) continue;

        if (prev !== 0) {
          const prevPlayer = this.players.get(prev);
          if (prevPlayer && prevPlayer.tiles > 0) prevPlayer.tiles--;
        }
        this.ownerGrid[idx] = ownerId;
        p.tiles++;
        claimed++;
        this.tickDiffs.push(idx, ownerId);
        this.expandBbox(ownerId, x, y);
      }
    }
    if (claimed > 0) {
      p.isAlive = true;
    }
    return claimed;
  }

  private expandBbox(ownerId: number, x: number, y: number): void {
    const b = this.bbox.get(ownerId);
    if (!b) {
      this.bbox.set(ownerId, { minX: x, minY: y, maxX: x, maxY: y, sumX: x, sumY: y });
    } else {
      if (x < b.minX) b.minX = x;
      if (x > b.maxX) b.maxX = x;
      if (y < b.minY) b.minY = y;
      if (y > b.maxY) b.maxY = y;
      b.sumX += x;
      b.sumY += y;
    }
  }

  spawnHumanAt(playerId: number, rawX: number, rawY: number): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.isHuman) return false;
    if (this.phase === 'ended') return false;

    // Allow re-picking spawn during spawning phase; otherwise only if unspawned
    if (this.humanSpawned.has(playerId) && this.phase !== 'spawning') return false;

    const sx = Math.max(4, Math.min(MAP_WIDTH - 5, Math.round(rawX)));
    const sy = Math.max(4, Math.min(MAP_HEIGHT - 5, Math.round(rawY)));

    // Find nearest land pixel within 20px if clicked slightly offshore
    let landX = -1;
    let landY = -1;
    let bestD = Infinity;
    for (let dy = -16; dy <= 16; dy++) {
      for (let dx = -16; dx <= 16; dx++) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
        if (this.terrainGrid[ny * MAP_WIDTH + nx] !== 0) {
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            landX = nx;
            landY = ny;
          }
        }
      }
    }
    if (landX < 0) return false;

    // Clear previous spawn if moving during spawn phase
    if (this.humanSpawned.has(playerId)) {
      const oldBox = this.bbox.get(playerId);
      if (oldBox) {
        for (let y = oldBox.minY; y <= oldBox.maxY; y++) {
          const row = y * MAP_WIDTH;
          for (let x: number = oldBox.minX; x <= oldBox.maxX; x++) {
            const idx = row + x;
            if (this.ownerGrid[idx] === playerId) {
              this.ownerGrid[idx] = 0;
              this.tickDiffs.push(idx, 0);
            }
          }
        }
      }
      p.tiles = 0;
      this.bbox.delete(playerId);
    }

    this.stampTerritory(playerId, landX, landY, 8, true);
    p.labelX = landX;
    p.labelY = landY;
    p.troops = 2400;
    p.maxTroops = 12000;
    p.gold = 100000;
    this.humanSpawned.add(playerId);

    // If all human players have spawned, enter playing immediately!
    let allHumansReady = true;
    for (const pl of this.players.values()) {
      if (pl.isHuman && !this.humanSpawned.has(pl.id)) {
        allHumansReady = false;
        break;
      }
    }
    if (allHumansReady && this.phase === 'spawning') {
      this.spawnTimer = 0;
      this.phase = 'playing';
    }

    this.recalculateStats();
    return true;
  }

  startNowIfSpawning(): void {
    if (this.phase === 'spawning') {
      this.finishSpawning();
    }
  }

  private finishSpawning(): void {
    for (const pl of this.players.values()) {
      if (pl.isHuman && !this.humanSpawned.has(pl.id)) {
        // Pick an open land spot or major state center
        let spawned = false;
        for (let attempt = 0; attempt < 200; attempt++) {
          const rx = Math.floor(((attempt * 137 + pl.id * 53) % (MAP_WIDTH - 100)) + 50);
          const ry = Math.floor(((attempt * 97 + pl.id * 79) % (MAP_HEIGHT - 200)) + 80);
          const idx = ry * MAP_WIDTH + rx;
          if (this.terrainGrid[idx] !== 0 && this.ownerGrid[idx] === 0) {
            spawned = this.spawnHumanAt(pl.id, rx, ry);
            if (spawned) break;
          }
        }
        if (!spawned) {
          this.spawnHumanAt(pl.id, 1000, 420);
        }
      }
    }
    this.phase = 'playing';
  }

  launchAttack(attackerId: number, targetX: number, targetY: number, ratio: number): boolean {
    if (this.phase !== 'playing') return false;
    const attacker = this.players.get(attackerId);
    if (!attacker || !attacker.isAlive || attacker.tiles === 0) return false;

    const clampedRatio = Math.max(0.05, Math.min(0.9, ratio));
    const sendTroops = this.config.infiniteTroops
      ? Math.max(100, Math.floor(attacker.maxTroops * clampedRatio))
      : Math.floor(attacker.troops * clampedRatio);

    if (sendTroops < 5) return false;

    const tx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(targetX)));
    const ty = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(targetY)));
    const targetIdx = ty * MAP_WIDTH + tx;
    const targetOwner = this.ownerGrid[targetIdx];

    if (targetOwner === attackerId || attacker.allies.includes(targetOwner)) {
      return false;
    }

    // Check if target is water -> invalid unless clicking land across sea
    if (this.terrainGrid[targetIdx] === 0) {
      return false;
    }

    // Find attacker's border pixels closest to (tx, ty)
    const b = this.bbox.get(attackerId);
    if (!b) return false;

    const borderSeeds: { idx: number; x: number; y: number; dist2: number; adjTarget: boolean }[] = [];
    const stride = attacker.tiles > 12000 ? 2 : 1;

    for (let y = b.minY; y <= b.maxY; y += stride) {
      const row = y * MAP_WIDTH;
      for (let x: number = b.minX; x <= b.maxX; x += stride) {
        const idx = row + x;
        if (this.ownerGrid[idx] !== attackerId) continue;

        let isBorder = false;
        let touchesTarget = false;
        const nbs = [
          x > 0 ? idx - 1 : -1,
          x < MAP_WIDTH - 1 ? idx + 1 : -1,
          y > 0 ? idx - MAP_WIDTH : -1,
          y < MAP_HEIGHT - 1 ? idx + MAP_WIDTH : -1,
        ];
        for (const n of nbs) {
          if (n < 0) continue;
          const no = this.ownerGrid[n];
          if (this.terrainGrid[n] !== 0 && no !== attackerId && !attacker.allies.includes(no)) {
            isBorder = true;
            if (targetOwner > 0 && no === targetOwner) touchesTarget = true;
          }
        }
        if (isBorder) {
          const dx = x - tx;
          const dy = y - ty;
          borderSeeds.push({ idx, x, y, dist2: dx * dx + dy * dy, adjTarget: touchesTarget });
        }
      }
    }

    // Check if attacker has a land border adjacent to target, or if we need a Naval Transport Ship!
    borderSeeds.sort((a, c) => {
      if (a.adjTarget !== c.adjTarget) return a.adjTarget ? -1 : 1;
      return a.dist2 - c.dist2;
    });

    const nearestSeed = borderSeeds[0];
    const hasAdjacentBorder =
      targetOwner === 0
        ? Boolean(nearestSeed && nearestSeed.dist2 < 110 * 110)
        : borderSeeds.some((s) => s.adjTarget);

    if (
      borderSeeds.length === 0 ||
      (!hasAdjacentBorder &&
        this.needsNavalTransport(attackerId, tx, ty, nearestSeed?.x, nearestSeed?.y))
    ) {
      // Find nearest coastal pixel of attacker & launch Naval Transport Ship
      const coastStart = this.findNearestCoast(attackerId, tx, ty);
      if (coastStart) {
        if (!this.config.infiniteTroops) {
          attacker.troops = Math.max(0, attacker.troops - sendTroops);
        }
        this.ships.push({
          id: this.nextObjId++,
          type: 'transport',
          ownerId: attackerId,
          x: coastStart.x,
          y: coastStart.y,
          startX: coastStart.x,
          startY: coastStart.y,
          targetX: tx,
          targetY: ty,
          troops: sendTroops,
          hp: 100 + sendTroops * 0.05,
          progress: 0,
          targetId: targetOwner,
        });
        if (targetOwner > 0) {
          const defender = this.players.get(targetOwner);
          if (defender && defender.isAlive) {
            defender.underAttackBy = attacker.name;
            defender.underAttackById = attacker.id;
            defender.underAttackUntilTick = this.tick + 90;
            defender.underAttackX = tx;
            defender.underAttackY = ty;
          }
        }
        if (attacker.isHuman) {
          this.tickEvents.push({ kind: 'expand', actorId: attackerId });
        }
        return true;
      }
      if (borderSeeds.length === 0) return false;
    }

    const heap = new MinHeap();
    const visited = new Set<number>();
    const maxSeeds = targetOwner === 0 ? Math.min(1200, borderSeeds.length) : Math.min(320, borderSeeds.length);
    const dirs8 = [
      [-1, 0, 1.0],
      [1, 0, 1.0],
      [0, -1, 1.0],
      [0, 1, 1.0],
      [-1, -1, 1.4142],
      [1, -1, 1.4142],
      [-1, 1, 1.4142],
      [1, 1, 1.4142],
    ];
    for (let i = 0; i < maxSeeds; i++) {
      const s = borderSeeds[i];
      for (const [dx, dy, stepLen] of dirs8) {
        const nx = s.x + dx;
        const ny = s.y + dy;
        if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
        const n = ny * MAP_WIDTH + nx;
        if (visited.has(n) || this.terrainGrid[n] === 0) continue;
        const no = this.ownerGrid[n];
        if (no === attackerId || attacker.allies.includes(no)) continue;
        // Expanding onto unclaimed land (targetOwner === 0) MUST NOT invade countries or tribes!
        if (targetOwner === 0 && no !== 0) continue;
        // Attacking a specific country MUST NOT invade unrelated third-party countries!
        if (targetOwner > 0 && no !== 0 && no !== targetOwner) continue;
        visited.add(n);
        const d = Math.hypot(nx - tx, ny - ty);
        const seedScore =
          targetOwner === 0
            ? stepLen + d * 0.04 + Math.random() * 0.12
            : stepLen + d * 0.18 + Math.random() * 0.12;
        heap.push(n, seedScore);
      }
    }

    if (heap.size === 0) return false;

    if (!this.config.infiniteTroops) {
      attacker.troops = Math.max(0, attacker.troops - sendTroops);
    }

    if (targetOwner > 0) {
      const defender = this.players.get(targetOwner);
      if (defender && defender.isAlive) {
        defender.underAttackBy = attacker.name;
        defender.underAttackById = attacker.id;
        defender.underAttackUntilTick = this.tick + 90;
        defender.underAttackX = tx;
        defender.underAttackY = ty;
      }
    }

    this.waves.push({
      id: this.nextWaveId++,
      ownerId: attackerId,
      targetId: targetOwner,
      targetX: tx,
      targetY: ty,
      remainingTroops: sendTroops,
      heap,
      visited,
      stalledTicks: 0,
    });
    return true;
  }

  private needsNavalTransport(
    attackerId: number,
    tx: number,
    ty: number,
    originX?: number,
    originY?: number
  ): boolean {
    const p = this.players.get(attackerId);
    if (!p) return false;
    const sx = originX ?? p.labelX;
    const sy = originY ?? p.labelY;
    let waterHits = 0;
    for (let i = 1; i <= 14; i++) {
      const t = i / 15;
      const rx = Math.round(sx + (tx - sx) * t);
      const ry = Math.round(sy + (ty - sy) * t);
      if (this.terrainGrid[ry * MAP_WIDTH + rx] === 0) {
        waterHits++;
      }
    }
    return waterHits >= 3;
  }

  private findNearestCoast(ownerId: number, tx: number, ty: number): { x: number; y: number } | null {
    const b = this.bbox.get(ownerId);
    if (!b) return null;
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    const stride = 2;
    for (let y = b.minY; y <= b.maxY; y += stride) {
      const row = y * MAP_WIDTH;
      for (let x: number = b.minX; x <= b.maxX; x += stride) {
        const idx = row + x;
        if (this.ownerGrid[idx] !== ownerId) continue;
        const hasWater =
          (x > 0 && this.terrainGrid[idx - 1] === 0) ||
          (x < MAP_WIDTH - 1 && this.terrainGrid[idx + 1] === 0) ||
          (y > 0 && this.terrainGrid[idx - MAP_WIDTH] === 0) ||
          (y < MAP_HEIGHT - 1 && this.terrainGrid[idx + MAP_WIDTH] === 0);
        if (hasWater) {
          const d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
          if (d < bestDist) {
            bestDist = d;
            best = { x, y };
          }
        }
      }
    }
    return best;
  }

  buildOrLaunch(playerId: number, key: BuildOrWeaponKey, rawX: number, rawY: number): boolean {
    if (this.phase !== 'playing') return false;
    const p = this.players.get(playerId);
    if (!p || !p.isAlive) return false;

    const item =
      BUILD_CATALOG.find((c) => c.key === key) ||
      ARSENAL_EXTRA_CATALOG.find((c) => c.key === key);
    const itemCost = getStructureCost(
      key,
      this.getOwnedCount(playerId, key),
      this.config.expansionCostMultiplier || 1.0
    );
    if (!item || (!this.config.infiniteGold && p.gold < itemCost)) return false;
    if (item.armoryReq && p.isHuman && !(p.unlockedItems || []).includes(item.armoryReq)) {
      return false;
    }

    if (this.config.disabledItems && this.config.disabledItems.includes(key)) {
      return false;
    }
    if (this.config.structureLimits && this.config.structureLimits[key] !== undefined) {
      const limit = this.config.structureLimits[key]!;
      const count = this.getOwnedCount(playerId, key);
      if (count >= limit) {
        return false;
      }
    }

    // Reinforcements: +20% soldiers immediately (30s cooldown = 600 ticks)
    if (key === 'reinforcements') {
      if ((p.reinforcementsCooldownUntilTick || 0) > this.tick) return false;
      if (!this.config.infiniteGold) p.gold -= itemCost;
      const gain = Math.max(400, Math.round(p.maxTroops * 0.2));
      p.troops = Math.min(p.maxTroops, p.troops + gain);
      p.reinforcementsCooldownUntilTick = this.tick + 600;
      this.tickEvents.push({ kind: 'build', actorId: playerId });
      return true;
    }

    const x = Math.max(2, Math.min(MAP_WIDTH - 3, Math.round(rawX)));
    const y = Math.max(2, Math.min(MAP_HEIGHT - 3, Math.round(rawY)));
    const idx = y * MAP_WIDTH + x;

    if (item.category === 'missile' || item.category === 'strike' || item.category === 'disaster') {
      // Launch Atom, Hydrogen, MIRV, EMP, Cluster, Orbital Strike, or Meteor
      let startX = p.labelX;
      let startY = p.labelY;
      let hasSilo = false;
      let bestD = Infinity;
      for (const s of this.structures) {
        if (s.ownerId === playerId && s.type === 'silo') {
          const d = (s.x - x) ** 2 + (s.y - y) ** 2;
          if (d < bestD) {
            bestD = d;
            startX = s.x;
            startY = s.y;
            hasSilo = true;
          }
        }
      }
      if (!hasSilo && (key === 'atom' || key === 'hydrogen' || key === 'mirv' || key === 'cluster' || key === 'emp')) {
        const nearest = this.findNearestCoast(playerId, x, y) || { x: p.labelX, y: p.labelY };
        startX = nearest.x;
        startY = nearest.y;
      }
      if (key === 'orbital' || key === 'meteor') {
        startX = x;
        startY = Math.max(0, y - 90);
      }
      if (!this.config.infiniteGold) p.gold -= itemCost;
      this.missiles.push({
        id: this.nextObjId++,
        type: key as MissileFlight['type'],
        ownerId: playerId,
        startX,
        startY,
        targetX: x,
        targetY: y,
        progress: 0,
      });
      this.tickEvents.push({ kind: 'nuke', actorId: playerId });
      return true;
    }

    if (key === 'warship' || key === 'carrier') {
      if (this.terrainGrid[idx] !== 0) return false;
      if (key === 'carrier' && p.portCount <= 0) return false;
      if (!this.config.infiniteGold) p.gold -= itemCost;
      this.ships.push({
        id: this.nextObjId++,
        type: key,
        ownerId: playerId,
        x,
        y,
        startX: x,
        startY: y,
        targetX: x,
        targetY: y,
        troops: 0,
        hp: key === 'carrier' ? 950 : 400,
        progress: 0,
        bomberCooldown: 2,
      });
      this.tickEvents.push({ kind: 'build', actorId: playerId });
      return true;
    }

    if (key === 'fighter_jet') {
      if (p.airportCount <= 0) return false;
      let nearestAp: StructureItem | null = null;
      let bestD = Infinity;
      for (const s of this.structures) {
        if (s.ownerId === playerId && s.type === 'airport') {
          const d = (s.x - x) ** 2 + (s.y - y) ** 2;
          if (d < bestD) {
            bestD = d;
            nearestAp = s;
          }
        }
      }
      if (!nearestAp) return false;
      if (!this.config.infiniteGold) p.gold -= itemCost;
      this.aircraft.push({
        id: this.nextObjId++,
        type: 'fighter',
        ownerId: playerId,
        x: nearestAp.x,
        y: nearestAp.y,
        targetX: x,
        targetY: y,
        homeX: nearestAp.x,
        homeY: nearestAp.y,
        fuel: 15,
        refuelTimer: 0,
        hp: 150,
      });
      this.tickEvents.push({ kind: 'build', actorId: playerId });
      return true;
    }

    // Structures: must be built on own land!
    if (this.ownerGrid[idx] !== playerId) return false;

    if (key === 'port') {
      let nearOcean = false;
      for (let dy = -10; dy <= 10 && !nearOcean; dy += 2) {
        for (let dx = -10; dx <= 10 && !nearOcean; dx += 2) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < MAP_WIDTH && ny >= 0 && ny < MAP_HEIGHT) {
            if (this.terrainGrid[ny * MAP_WIDTH + nx] === 0) nearOcean = true;
          }
        }
      }
      if (!nearOcean) return false;
    }

    if (!this.config.infiniteGold) p.gold -= itemCost;
    this.structures.push({
      id: this.nextObjId++,
      type: key as StructureType,
      ownerId: playerId,
      x,
      y,
      level: 1,
      cooldown: 0,
      disabledUntilTick: 0,
    });
    if (key === 'city') p.cityCount++;
    if (key === 'factory') p.factoryCount++;
    if (key === 'port') p.portCount++;
    if (key === 'defense') p.defensePostCount++;
    if (key === 'sam') p.samCount++;
    if (key === 'silo') p.siloCount++;
    if (key === 'artillery') p.artilleryCount++;
    if (key === 'airport') p.airportCount++;
    this.tickEvents.push({ kind: 'build', actorId: playerId });
    return true;
  }

  upgradeStructure(playerId: number, structureId: number): boolean {
    if (this.phase !== 'playing') return false;
    const p = this.players.get(playerId);
    if (!p || !p.isAlive) return false;
    const s = this.structures.find((st) => st.id === structureId && st.ownerId === playerId);
    if (!s) return false;
    const maxLvl = getStructureMaxLevel(s.type);
    if (s.level >= maxLvl) return false;
    const cost = getStructureUpgradeCost(s.type, s.level);
    if (!this.config.infiniteGold && p.gold < cost) return false;
    if (!this.config.infiniteGold) p.gold -= cost;
    s.level++;
    this.tickEvents.push({ kind: 'build', actorId: playerId });
    return true;
  }

  upgradeStructuresToLevel(playerId: number, type: StructureType, targetLevel: number): number {
    const maxLevel = getStructureMaxLevel(type);
    const target = Math.max(1, Math.min(maxLevel, Math.floor(targetLevel)));
    if (target <= 1 || this.phase !== 'playing') return 0;

    let upgraded = 0;
    const owned = this.structures
      .filter((structure) => structure.ownerId === playerId && structure.type === type)
      .sort((a, b) => a.level - b.level || a.id - b.id);
    for (const structure of owned) {
      while (structure.level < target) {
        if (!this.upgradeStructure(playerId, structure.id)) return upgraded;
        upgraded++;
      }
    }
    return upgraded;
  }

  spreadStructures(playerId: number, type: StructureType, maxPlacements = 24): number {
    const maxCount = Math.max(1, Math.min(24, Math.floor(maxPlacements)));
    if (this.phase !== 'playing' || !this.players.get(playerId)?.isAlive) return 0;

    // Sample the owned territory on a coarse grid, then pick evenly spaced valid
    // candidates. This keeps one-click placement quick even on the full world map.
    const candidates: { x: number; y: number }[] = [];
    const sampleStep = 12;
    for (let y = 4; y < MAP_HEIGHT - 4; y += sampleStep) {
      const row = y * MAP_WIDTH;
      for (let x = 4; x < MAP_WIDTH - 4; x += sampleStep) {
        if (this.ownerGrid[row + x] !== playerId || this.terrainGrid[row + x] === 0) continue;
        if (type === 'port') {
          let coastal = false;
          for (let dy = -10; dy <= 10 && !coastal; dy += 2) {
            for (let dx = -10; dx <= 10 && !coastal; dx += 2) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < MAP_WIDTH && ny >= 0 && ny < MAP_HEIGHT && this.terrainGrid[ny * MAP_WIDTH + nx] === 0) {
                coastal = true;
              }
            }
          }
          if (!coastal) continue;
        }
        candidates.push({ x, y });
      }
    }

    if (candidates.length === 0) return 0;
    const stride = Math.max(1, Math.floor(candidates.length / maxCount));
    let placed = 0;
    for (let i = 0; i < candidates.length && placed < maxCount; i += stride) {
      const point = candidates[i];
      const tooClose = this.structures.some(
        (structure) => (structure.x - point.x) ** 2 + (structure.y - point.y) ** 2 < 28 ** 2
      );
      if (tooClose) continue;
      const ok = this.buildOrLaunch(playerId, type, point.x, point.y);
      if (ok) placed++;
      else if (!this.config.infiniteGold) break;
    }
    return placed;
  }

  private getOwnedCount(playerId: number, key: BuildOrWeaponKey): number {
    const p = this.players.get(playerId);
    if (!p) return 0;
    switch (key) {
      case 'city': return p.cityCount;
      case 'factory': return p.factoryCount;
      case 'port': return p.portCount;
      case 'defense': return p.defensePostCount;
      case 'sam': return p.samCount;
      case 'silo': return p.siloCount;
      case 'artillery': return p.artilleryCount;
      case 'airport': return p.airportCount;
      default: return 0;
    }
  }

  toggleAlly(playerId: number, targetId: number): void {
    const p = this.players.get(playerId);
    const t = this.players.get(targetId);
    if (!p || !t || playerId === targetId) return;
    if (p.allies.includes(targetId)) {
      p.allies = p.allies.filter((id) => id !== targetId);
      t.allies = t.allies.filter((id) => id !== playerId);
    } else {
      p.allies.push(targetId);
      if (!t.allies.includes(playerId)) t.allies.push(playerId);
    }
  }

  step(dtSec: number): {
    snapshot: GameSnapshot;
    pixelDiffs: number[];
    events: EngineEvent[];
  } {
    this.tick++;

    const effectiveDt = dtSec * this.config.speedMultiplier;

    if (this.phase === 'spawning') {
      this.spawnTimer -= dtSec;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0;
        this.finishSpawning();
      }
    } else if (this.phase === 'playing') {
      this.stepEconomy(effectiveDt);
      this.stepShips(effectiveDt);
      this.stepAircraft(effectiveDt);
      this.stepStructures(effectiveDt);
      this.stepMissiles(effectiveDt);
      this.stepWaves();
      this.stepExplosions(dtSec);
      this.stepAI();
      this.recalculateStats();
      this.checkVictory();
    }

    const pixelDiffs = this.tickDiffs;
    const events = this.tickEvents;
    this.tickDiffs = [];
    this.tickEvents = [];

    return {
      snapshot: this.getSnapshot(),
      pixelDiffs,
      events,
    };
  }

  private stepEconomy(dt: number): void {
    const structureIncome = new Map<
      number,
      {
        cityCapBonus: number;
        cityGrowthBonus: number;
        factoryPerDestination: number;
        portIncome: number;
        defenseLevelBonus: number;
        airportIncome: number;
      }
    >();
    const bonusesFor = (ownerId: number) => {
      let bonuses = structureIncome.get(ownerId);
      if (!bonuses) {
        bonuses = {
          cityCapBonus: 0,
          cityGrowthBonus: 0,
          factoryPerDestination: 0,
          portIncome: 0,
          defenseLevelBonus: 0,
          airportIncome: 0,
        };
        structureIncome.set(ownerId, bonuses);
      }
      return bonuses;
    };

    // Aggregate once per structure instead of rescanning every structure for every player.
    for (const structure of this.structures) {
      const bonuses = bonusesFor(structure.ownerId);
      if (structure.type === 'city') {
        const level = Math.max(1, Math.min(50, structure.level || 1));
        bonuses.cityCapBonus += Math.round(5000 + ((level - 1) / 49) * 645_000);
        bonuses.cityGrowthBonus += 18 + (level - 1) * 6;
      } else if (structure.type === 'factory') {
        const level = Math.max(1, Math.min(10, structure.level || 1));
        bonuses.factoryPerDestination += 130 * (1 + (level - 1) * 0.45);
      } else if (structure.type === 'port') {
        const level = Math.max(1, Math.min(10, structure.level || 1));
        bonuses.portIncome += 320 * (1 + (level - 1) * 0.35);
      } else if (structure.type === 'defense') {
        bonuses.defenseLevelBonus += Math.max(0, structure.level - 1) * 0.18;
      } else if (structure.type === 'airport') {
        bonuses.airportIncome += 650 + Math.max(0, structure.level - 1) * 300;
      }
    }

    for (const p of this.players.values()) {
      if (!p.isAlive || p.tiles === 0) continue;

      const baseMax = p.isTribe
        ? 4500 + p.tiles * 8
        : 12000 + Math.max(0, p.tiles - 150) * 10;

      const bonuses = structureIncome.get(p.id);
      const cityCapBonus = bonuses?.cityCapBonus || 0;
      const cityGrowthBonus = bonuses?.cityGrowthBonus || 0;
      const portIncome = bonuses?.portIncome || 0;
      const defenseLevelBonus = bonuses?.defenseLevelBonus || 0;
      const connectedRailDestinations = p.cityCount + p.portCount;
      // A factory only creates income while it has a city or port rail destination.
      const factoryIncome = connectedRailDestinations > 0
        ? connectedRailDestinations * (bonuses?.factoryPerDestination || 0)
        : 0;

      p.maxTroops = Math.round(baseMax + cityCapBonus);

      // Logistic / S-curve troop growth peaking around 45% capacity
      const ratio = p.troops / Math.max(1, p.maxTroops);
      const curveFactor = Math.max(0.25, 1.35 - Math.abs(ratio - 0.45) * 1.4);
      const baseRate = (18 + Math.sqrt(p.tiles) * 2.35 + cityGrowthBonus * 1.25) * curveFactor * 1.7;
      p.troopRate = Math.round(baseRate);

      if (this.config.infiniteTroops) {
        p.troops += baseRate * dt;
      } else {
        p.troops = Math.min(p.maxTroops, p.troops + baseRate * dt);
      }

      const cargoBonusRate = Math.round(this.airportCargoEma.get(p.id) || 0);
      this.airportCargoEma.set(p.id, (this.airportCargoEma.get(p.id) || 0) * Math.max(0, 1 - dt * 0.14));

      const goldIncome =
        180 +
        p.tiles * 0.65 +
        factoryIncome +
        portIncome +
        (bonuses?.airportIncome || 0) +
        (p.isHuman ? 420 : 0);
      p.goldRate = Math.round(goldIncome + cargoBonusRate);
      if (this.config.infiniteGold) {
        p.gold = 999999999;
      } else {
        p.gold += goldIncome * dt;
      }

      // Effective defense power metric for HUD readout
      p.defensePower = Math.round(
        (p.troops * 0.14 + p.tiles * 0.35) *
        (1 + p.defensePostCount * 0.35 + defenseLevelBonus)
      );
    }
  }

  private stepShips(dt: number): void {
    const remaining: NavalShip[] = [];
    for (const ship of this.ships) {
      if (ship.type === 'transport') {
        const dx = ship.targetX - ship.startX;
        const dy = ship.targetY - ship.startY;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const owner = this.players.get(ship.ownerId);
        const speed = 62 + (owner?.portCount || 0) * 18;
        ship.progress += (speed * dt) / dist;
        ship.x = ship.startX + dx * Math.min(1, ship.progress);
        ship.y = ship.startY + dy * Math.min(1, ship.progress);

        // Check enemy warship interception
        let sunk = false;
        for (const other of this.ships) {
          if (other.type === 'warship' && other.ownerId !== ship.ownerId) {
            const oOwner = this.players.get(other.ownerId);
            if (oOwner && !oOwner.allies.includes(ship.ownerId)) {
              const d = Math.hypot(other.x - ship.x, other.y - ship.y);
              if (d < 28) {
                ship.hp -= 120 * dt;
                if (ship.hp <= 0) {
                  sunk = true;
                  this.explosions.push({
                    id: this.nextObjId++,
                    x: ship.x,
                    y: ship.y,
                    radius: 14,
                    kind: 'sink',
                    age: 0,
                  });
                  break;
                }
              }
            }
          }
        }
        if (sunk) continue;

        if (ship.progress >= 1) {
          // Land beachhead!
          const lx = Math.round(ship.targetX);
          const ly = Math.round(ship.targetY);
          const landingOwner = this.ownerGrid[ly * MAP_WIDTH + lx];
          const beachTargetId = ship.targetId ?? landingOwner;
          if (beachTargetId > 0) {
            this.stampTerritory(ship.ownerId, lx, ly, 4, true);
          } else {
            this.stampTerritory(ship.ownerId, lx, ly, 4, false);
          }
          this.launchBeachheadWave(ship.ownerId, lx, ly, ship.troops, beachTargetId);
        } else {
          remaining.push(ship);
        }
      } else if (ship.type === 'carrier') {
        // Aircraft Carrier: slow patrol ship whose jets bomb enemies up to 180 tiles away
        ship.progress += dt * 0.16;
        const ox = ship.startX + Math.cos(ship.progress) * 24;
        const oy = ship.startY + Math.sin(ship.progress) * 24;
        const idx = Math.round(oy) * MAP_WIDTH + Math.round(ox);
        if (idx >= 0 && idx < this.terrainGrid.length && this.terrainGrid[idx] === 0) {
          ship.x = ox;
          ship.y = oy;
        }
        ship.bomberCooldown = Math.max(0, (ship.bomberCooldown ?? 0) - dt);
        if (ship.bomberCooldown <= 0) {
          const owner = this.players.get(ship.ownerId);
          // Find enemy territory within 180 tiles
          let targetPt: { x: number; y: number } | null = null;
          let bestD = 180 * 180;
          for (let s = 0; s < 36; s++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 20 + Math.random() * 155;
            const tx = Math.round(ship.x + Math.cos(ang) * dist);
            const ty = Math.round(ship.y + Math.sin(ang) * dist);
            if (tx < 0 || tx >= MAP_WIDTH || ty < 0 || ty >= MAP_HEIGHT) continue;
            const tidx = ty * MAP_WIDTH + tx;
            const oid = this.ownerGrid[tidx];
            if (oid > 0 && oid !== ship.ownerId && !(owner?.allies.includes(oid))) {
              const d2 = (tx - ship.x) ** 2 + (ty - ship.y) ** 2;
              if (d2 < bestD) {
                bestD = d2;
                targetPt = { x: tx, y: ty };
              }
            }
          }
          if (targetPt) {
            ship.bomberCooldown = 4.2;
            this.aircraft.push({
              id: this.nextObjId++,
              type: 'bomber',
              ownerId: ship.ownerId,
              x: ship.x,
              y: ship.y,
              targetX: targetPt.x,
              targetY: targetPt.y,
              homeX: ship.x,
              homeY: ship.y,
              fuel: 10,
              refuelTimer: 0,
              hp: 120,
            });
          } else {
            ship.bomberCooldown = 1.0;
          }
        }
        remaining.push(ship);
      } else {
        // Warship patrols gently in a small orbit around its deployment point
        ship.progress += dt * 0.7;
        const ox = ship.startX + Math.cos(ship.progress) * 18;
        const oy = ship.startY + Math.sin(ship.progress) * 18;
        const idx = Math.round(oy) * MAP_WIDTH + Math.round(ox);
        if (idx >= 0 && idx < this.terrainGrid.length && this.terrainGrid[idx] === 0) {
          ship.x = ox;
          ship.y = oy;
        }
        remaining.push(ship);
      }
    }
    this.ships = remaining;
  }

  private stepStructures(dt: number): void {
    for (const s of this.structures) {
      if ((s.disabledUntilTick || 0) > this.tick) continue;

      if (s.type === 'artillery') {
        if (s.cooldown > 0) continue;
        const owner = this.players.get(s.ownerId);
        if (!owner || !owner.isAlive) continue;

        let bestPt: { x: number; y: number } | null = null;
        const level = Math.max(1, Math.min(5, s.level || 1));
        const range = 40 + (level - 1) * 6;
        let bestD = range * range;
        for (let attempt = 0; attempt < 28; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 4 + Math.random() * (range - 4);
          const tx = Math.round(s.x + Math.cos(ang) * r);
          const ty = Math.round(s.y + Math.sin(ang) * r);
          if (tx < 0 || tx >= MAP_WIDTH || ty < 0 || ty >= MAP_HEIGHT) continue;
          const oid = this.ownerGrid[ty * MAP_WIDTH + tx];
          if (oid > 0 && oid !== s.ownerId && !owner.allies.includes(oid)) {
            const d2 = (tx - s.x) ** 2 + (ty - s.y) ** 2;
            if (d2 < bestD) {
              bestD = d2;
              bestPt = { x: tx, y: ty };
            }
          }
        }
        if (bestPt) {
          s.cooldown = Math.max(1.3, 2.4 - (level - 1) * 0.2);
          this.applyBlast(s.ownerId, bestPt.x, bestPt.y, 9 + (level - 1) * 1.5, 0.06 + (level - 1) * 0.012, 'nuke');
        } else {
          s.cooldown = 0.8;
        }
      } else if (s.type === 'airport') {
        if (s.cooldown > 0) continue;
        const owner = this.players.get(s.ownerId);
        if (!owner || !owner.isAlive) continue;

        const ownCargoCount = this.aircraft.filter(
          (a) => a.type === 'cargo' && a.ownerId === s.ownerId && !a.seizedByOwnerId
        ).length;
        if (ownCargoCount >= Math.max(3, owner.airportCount * 3)) {
          s.cooldown = 1.5;
          continue;
        }

        // Pick a distant friendly Airport, ally Airport, or major trade city/state capital
        let dest: { x: number; y: number } | null = null;
        const friendlyAirports = this.structures.filter(
          (other) =>
            other.type === 'airport' &&
            other.id !== s.id &&
            (other.ownerId === s.ownerId || owner.allies.includes(other.ownerId)) &&
            Math.hypot(other.x - s.x, other.y - s.y) > 55
        );
        if (friendlyAirports.length > 0) {
          const picked = friendlyAirports[Math.floor(Math.random() * friendlyAirports.length)];
          dest = { x: picked.x, y: picked.y };
        } else {
          const tradeHubs = Array.from(this.players.values()).filter(
            (p) =>
              p.isAlive &&
              !p.isTribe &&
              p.id !== s.ownerId &&
              p.tiles > 60 &&
              Math.hypot(p.labelX - s.x, p.labelY - s.y) > 90 &&
              Math.hypot(p.labelX - s.x, p.labelY - s.y) < 760
          );
          if (tradeHubs.length > 0) {
            const hub = tradeHubs[Math.floor(Math.random() * tradeHubs.length)];
            dest = { x: hub.labelX, y: hub.labelY };
          }
        }

        if (dest) {
          s.cooldown = Math.max(3.8, 5.8 - (s.level - 1) * 0.35);
          this.aircraft.push({
            id: this.nextObjId++,
            type: 'cargo',
            ownerId: s.ownerId,
            x: s.x,
            y: s.y,
            targetX: dest.x,
            targetY: dest.y,
            homeX: s.x,
            homeY: s.y,
            fuel: 90,
            refuelTimer: 0,
            hp: 70,
          });
        } else {
          s.cooldown = 2.0;
        }
      }
    }
  }

  private stepAircraft(dt: number): void {
    // Fallback light world cargo traffic if few AI airports exist yet
    if (
      this.tick % 140 === 0 &&
      this.aircraft.filter((a) => a.type === 'cargo').length < 6
    ) {
      const aliveStates = Array.from(this.players.values()).filter(
        (p) => p.isAlive && !p.isTribe && p.tiles > 120
      );
      if (aliveStates.length >= 2) {
        const from = aliveStates[Math.floor(Math.random() * aliveStates.length)];
        const to = aliveStates[Math.floor(Math.random() * aliveStates.length)];
        if (from.id !== to.id) {
          this.aircraft.push({
            id: this.nextObjId++,
            type: 'cargo',
            ownerId: from.id,
            x: from.labelX,
            y: from.labelY,
            targetX: to.labelX,
            targetY: to.labelY,
            homeX: from.labelX,
            homeY: from.labelY,
            fuel: 60,
            refuelTimer: 0,
            hp: 60,
          });
        }
      }
    }

    const nextAircraft: AircraftEntity[] = [];
    for (const ac of this.aircraft) {
      if (ac.hp <= 0) continue;

      if (ac.type === 'cargo') {
        const dx = ac.targetX - ac.x;
        const dy = ac.targetY - ac.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) {
          if (ac.seizedByOwnerId) {
            const captor = this.players.get(ac.seizedByOwnerId);
            if (captor && captor.isAlive) {
              const prize = 60_000;
              captor.gold += prize;
              this.airportCargoEma.set(captor.id, (this.airportCargoEma.get(captor.id) || 0) + prize * 0.14);
            }
          } else {
            const owner = this.players.get(ac.ownerId);
            if (owner && owner.isAlive) {
              const routeDist = Math.hypot(ac.targetX - ac.homeX, ac.targetY - ac.homeY);
              const payout = Math.round(18_000 + Math.min(28_000, routeDist * 28));
              owner.gold += payout;
              this.airportCargoEma.set(owner.id, (this.airportCargoEma.get(owner.id) || 0) + payout * 0.16);
            }
          }
          continue;
        }
        const spd = 50 * dt;
        ac.x += (dx / dist) * spd;
        ac.y += (dy / dist) * spd;
        nextAircraft.push(ac);
        continue;
      }

      if (ac.type === 'bomber') {
        const dx = ac.targetX - ac.x;
        const dy = ac.targetY - ac.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) {
          this.applyBlast(ac.ownerId, Math.round(ac.targetX), Math.round(ac.targetY), 15, 0.14, 'nuke');
          continue;
        }
        const spd = 92 * dt;
        ac.x += (dx / dist) * spd;
        ac.y += (dy / dist) * spd;
        nextAircraft.push(ac);
        continue;
      }

      // Fighter Jet: 15s flight fuel, 6s refuel at nearest airport; seizes cargo planes & fights enemy jets
      const owner = this.players.get(ac.ownerId);
      if (!owner || !owner.isAlive) continue;

      if (ac.refuelTimer > 0) {
        ac.refuelTimer = Math.max(0, ac.refuelTimer - dt);
        ac.x = ac.homeX;
        ac.y = ac.homeY;
        if (ac.refuelTimer <= 0) {
          ac.fuel = 15;
        }
        nextAircraft.push(ac);
        continue;
      }

      ac.fuel -= dt;
      if (ac.fuel <= 0) {
        const dx = ac.homeX - ac.x;
        const dy = ac.homeY - ac.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 8) {
          ac.refuelTimer = 6;
        } else {
          const spd = 88 * dt;
          ac.x += (dx / dist) * spd;
          ac.y += (dy / dist) * spd;
        }
        nextAircraft.push(ac);
        continue;
      }

      // Check for nearby enemy fighter jets or unseized enemy cargo planes
      let pursueX = ac.homeX + Math.cos(this.tick * 0.08 + ac.id) * 68;
      let pursueY = ac.homeY + Math.sin(this.tick * 0.08 + ac.id) * 68;
      let bestDist = 140;

      for (const other of this.aircraft) {
        if (other.id === ac.id || other.hp <= 0) continue;
        if (other.type === 'fighter' && other.ownerId !== ac.ownerId && !owner.allies.includes(other.ownerId)) {
          const d = Math.hypot(other.x - ac.x, other.y - ac.y);
          if (d < bestDist) {
            bestDist = d;
            pursueX = other.x;
            pursueY = other.y;
            if (d < 12) {
              other.hp -= 65 * dt;
              ac.hp -= 40 * dt;
            }
          }
        } else if (
          other.type === 'cargo' &&
          !other.seizedByOwnerId &&
          other.ownerId !== ac.ownerId &&
          !owner.allies.includes(other.ownerId)
        ) {
          const d = Math.hypot(other.x - ac.x, other.y - ac.y);
          if (d < 160 && d < bestDist) {
            bestDist = d;
            pursueX = other.x;
            pursueY = other.y;
            if (d < 14) {
              other.seizedByOwnerId = ac.ownerId;
              other.targetX = ac.homeX;
              other.targetY = ac.homeY;
            }
          }
        }
      }

      const dx = pursueX - ac.x;
      const dy = pursueY - ac.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const spd = 84 * dt;
      ac.x += (dx / dist) * Math.min(dist, spd);
      ac.y += (dy / dist) * Math.min(dist, spd);

      if (ac.hp > 0) nextAircraft.push(ac);
    }
    this.aircraft = nextAircraft;
  }

  private launchBeachheadWave(
    ownerId: number,
    lx: number,
    ly: number,
    troops: number,
    targetId: number
  ): void {
    const heap = new MinHeap();
    const visited = new Set<number>();
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const nx = lx + dx;
        const ny = ly + dy;
        if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
        const idx = ny * MAP_WIDTH + nx;
        const no = this.ownerGrid[idx];
        if (this.terrainGrid[idx] === 0 || no === ownerId || visited.has(idx)) continue;
        if (targetId === 0 && no !== 0) continue;
        if (targetId > 0 && no !== 0 && no !== targetId) continue;
        visited.add(idx);
        heap.push(idx, Math.hypot(dx, dy));
      }
    }
    if (heap.size > 0) {
      this.waves.push({
        id: this.nextWaveId++,
        ownerId,
        targetId,
        targetX: lx,
        targetY: ly,
        remainingTroops: troops,
        heap,
        visited,
        stalledTicks: 0,
      });
    }
  }

  private stepMissiles(dt: number): void {
    const active: MissileFlight[] = [];
    const siloLevelByOwner = new Map<number, number>();
    for (const structure of this.structures) {
      if (structure.type === 'silo') {
        siloLevelByOwner.set(
          structure.ownerId,
          Math.max(siloLevelByOwner.get(structure.ownerId) || 1, structure.level || 1)
        );
      }
    }
    for (const m of this.missiles) {
      const dist = Math.max(40, Math.hypot(m.targetX - m.startX, m.targetY - m.startY));
      const speed =
        m.type === 'orbital' || m.type === 'meteor'
          ? 640
          : m.type === 'mirv'
          ? 540
          : m.type === 'hydrogen'
          ? 460
          : 500;
      const siloBoost = 1 + Math.max(0, (siloLevelByOwner.get(m.ownerId) || 1) - 1) * 0.06;
      m.progress += (speed * siloBoost * dt) / dist;

      const curX = m.startX + (m.targetX - m.startX) * Math.min(1, m.progress);
      const curY = m.startY + (m.targetY - m.startY) * Math.min(1, m.progress);

      const uninterceptable = m.type === 'emp' || m.type === 'orbital' || m.type === 'meteor';

      // SAM interception check near target (ignored for EMP, Orbital Strike, and Meteor)
      if (!uninterceptable && m.progress > 0.65 && !m.intercepted) {
        for (const s of this.structures) {
          if (
            s.type === 'sam' &&
            s.ownerId !== m.ownerId &&
            s.cooldown <= 0 &&
            (s.disabledUntilTick || 0) <= this.tick
          ) {
            const sOwner = this.players.get(s.ownerId);
            if (sOwner && !sOwner.allies.includes(m.ownerId)) {
              const level = Math.max(1, Math.min(5, s.level || 1));
              if (Math.hypot(s.x - curX, s.y - curY) < 55 + (level - 1) * 9) {
                s.cooldown = Math.max(4, 8 - (level - 1) * 0.8);
                m.intercepted = true;
                this.explosions.push({
                  id: this.nextObjId++,
                  x: curX,
                  y: curY,
                  radius: 18,
                  kind: 'intercept',
                  age: 0,
                });
                break;
              }
            }
          }
        }
      }
      if (m.intercepted) continue;

      if (m.progress >= 1) {
        this.detonateMissile(m);
      } else {
        active.push(m);
      }
    }

    for (const s of this.structures) {
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
    }
    this.missiles = active;
  }

  private applyBlast(
    attackerId: number,
    bx: number,
    by: number,
    radius: number,
    troopSurviveLossFrac: number,
    explosionKind: BattleExplosion['kind'],
    turnLandToWater = false
  ): void {
    const r2 = radius * radius;
    const minX = Math.max(0, Math.floor(bx - radius));
    const maxX = Math.min(MAP_WIDTH - 1, Math.ceil(bx + radius));
    const minY = Math.max(0, Math.floor(by - radius));
    const maxY = Math.min(MAP_HEIGHT - 1, Math.ceil(by + radius));

    const impactedOwners = new Set<number>();

    for (let y = minY; y <= maxY; y++) {
      const row = y * MAP_WIDTH;
      for (let x = minX; x <= maxX; x++) {
        if ((x - bx) ** 2 + (y - by) ** 2 > r2) continue;
        const idx = row + x;
        const cur = this.ownerGrid[idx];
        if (cur !== 0) {
          impactedOwners.add(cur);
          const victim = this.players.get(cur);
          if (victim && victim.tiles > 0) victim.tiles--;
          this.ownerGrid[idx] = 0;
          this.tickDiffs.push(idx, 0);
        }
        if (turnLandToWater && this.terrainGrid[idx] !== 0) {
          this.terrainGrid[idx] = 0;
        }
      }
    }

    this.structures = this.structures.filter((s) => {
      const hit = (s.x - bx) ** 2 + (s.y - by) ** 2 <= r2;
      if (hit) {
        const v = this.players.get(s.ownerId);
        if (v) {
          if (s.type === 'city') v.cityCount = Math.max(0, v.cityCount - 1);
          if (s.type === 'factory') v.factoryCount = Math.max(0, v.factoryCount - 1);
          if (s.type === 'port') v.portCount = Math.max(0, v.portCount - 1);
          if (s.type === 'defense') v.defensePostCount = Math.max(0, v.defensePostCount - 1);
          if (s.type === 'sam') v.samCount = Math.max(0, v.samCount - 1);
          if (s.type === 'silo') v.siloCount = Math.max(0, v.siloCount - 1);
          if (s.type === 'artillery') v.artilleryCount = Math.max(0, v.artilleryCount - 1);
          if (s.type === 'airport') v.airportCount = Math.max(0, v.airportCount - 1);
        }
      }
      return !hit;
    });

    this.explosions.push({
      id: this.nextObjId++,
      x: bx,
      y: by,
      radius,
      kind: explosionKind,
      age: 0,
    });

    if (
      explosionKind === 'nuke' ||
      explosionKind === 'hydrogen' ||
      explosionKind === 'mirv' ||
      explosionKind === 'orbital' ||
      explosionKind === 'cluster'
    ) {
      this.falloutZones.push({
        id: this.nextObjId++,
        x: bx,
        y: by,
        radius,
        duration: 90,
        age: 0,
      });
    }

    const attackerEntity = this.players.get(attackerId);
    for (const vid of impactedOwners) {
      const v = this.players.get(vid);
      if (v) {
        v.troops = Math.round(v.troops * (1 - troopSurviveLossFrac));
        if (v.id !== attackerId) {
          v.underAttackBy = attackerEntity?.name || 'Strike';
          v.underAttackById = attackerId;
          v.underAttackUntilTick = this.tick + 90;
          v.underAttackX = Math.round(bx);
          v.underAttackY = Math.round(by);
        }
        if (v.tiles <= 0 && v.isAlive) {
          v.isAlive = false;
          v.conqueredBy = attackerEntity?.name || 'Blast Strike';
          v.conqueredAtTime = this.formatMatchTime();
          if (attackerEntity) attackerEntity.kills++;
        }
      }
    }
  }

  private detonateMissile(m: MissileFlight): void {
    if (m.type === 'emp') {
      // Disables SAMs and defense posts within 30 tiles for 12 seconds (240 ticks)
      const r2 = 30 * 30;
      const attackerEntity = this.players.get(m.ownerId);
      for (const s of this.structures) {
        if ((s.type === 'sam' || s.type === 'defense') && s.ownerId !== m.ownerId) {
          if ((s.x - m.targetX) ** 2 + (s.y - m.targetY) ** 2 <= r2) {
            s.disabledUntilTick = this.tick + 240;
            const victim = this.players.get(s.ownerId);
            if (victim) {
              victim.underAttackBy = attackerEntity?.name || 'EMP';
              victim.underAttackById = m.ownerId;
              victim.underAttackUntilTick = this.tick + 90;
              victim.underAttackX = Math.round(m.targetX);
              victim.underAttackY = Math.round(m.targetY);
            }
          }
        }
      }
      this.explosions.push({
        id: this.nextObjId++,
        x: m.targetX,
        y: m.targetY,
        radius: 30,
        kind: 'emp',
        age: 0,
      });
      this.tickEvents.push({ kind: 'nuke', actorId: m.ownerId });
      return;
    }

    if (m.type === 'meteor') {
      const r = 28;
      this.craters.push({ x: m.targetX, y: m.targetY, r });
      this.applyBlast(m.ownerId, m.targetX, m.targetY, r, 0.72, 'meteor', true);
      this.tickEvents.push({ kind: 'nuke', actorId: m.ownerId });
      return;
    }

    if (m.type === 'orbital') {
      this.applyBlast(m.ownerId, m.targetX, m.targetY, 44, 0.65, 'orbital', false);
      this.tickEvents.push({ kind: 'nuke', actorId: m.ownerId });
      return;
    }

    if (m.type === 'cluster') {
      const offsets = [
        [0, 0],
        [-18, -14],
        [20, -10],
        [-14, 18],
        [16, 16],
      ];
      for (const [ox, oy] of offsets) {
        const bx = Math.max(0, Math.min(MAP_WIDTH - 1, m.targetX + ox));
        const by = Math.max(0, Math.min(MAP_HEIGHT - 1, m.targetY + oy));
        this.applyBlast(m.ownerId, bx, by, 15, 0.16, 'cluster', false);
      }
      this.tickEvents.push({ kind: 'nuke', actorId: m.ownerId });
      return;
    }

    const expKind: BattleExplosion['kind'] =
      m.type === 'mirv' ? 'mirv' : m.type === 'hydrogen' ? 'hydrogen' : 'nuke';
    const impacts: { x: number; y: number; r: number }[] =
      m.type === 'mirv'
        ? [
            { x: m.targetX, y: m.targetY, r: 46 },
            { x: m.targetX - 42, y: m.targetY - 26, r: 34 },
            { x: m.targetX + 44, y: m.targetY + 22, r: 34 },
            { x: m.targetX - 24, y: m.targetY + 42, r: 34 },
          ]
        : m.type === 'hydrogen'
        ? [{ x: m.targetX, y: m.targetY, r: 62 }]
        : [{ x: m.targetX, y: m.targetY, r: 32 }];

    for (const imp of impacts) {
      this.applyBlast(m.ownerId, imp.x, imp.y, imp.r, 0.52, expKind, false);
    }
    this.tickEvents.push({ kind: 'nuke', actorId: m.ownerId });
  }

  private stepWaves(): void {
    const activeWaves: AttackWave[] = [];
    const defensePosts = this.structures.filter((s) => s.type === 'defense');

    const dirs8 = [
      [-1, 0, 1.0],
      [1, 0, 1.0],
      [0, -1, 1.0],
      [0, 1, 1.0],
      [-1, -1, 1.4142],
      [1, -1, 1.4142],
      [-1, 1, 1.4142],
      [1, 1, 1.4142],
    ];

    for (const wave of this.waves) {
      const attacker = this.players.get(wave.ownerId);
      if (!attacker || !attacker.isAlive || wave.remainingTroops < 1) continue;

      const budget = Math.max(
        6,
        Math.min(44, Math.round((6 + Math.sqrt(wave.remainingTroops) * 0.28) * this.config.speedMultiplier))
      );

      let captured = 0;
      let clashed = false;

      while (captured < budget && wave.heap.size > 0 && wave.remainingTroops >= 1) {
        const node = wave.heap.pop()!;
        const idx = node.idx;
        const curOwner = this.ownerGrid[idx];
        if (curOwner === wave.ownerId || attacker.allies.includes(curOwner)) continue;
        if (this.terrainGrid[idx] === 0) continue;
        // Strict target rule: unclaimed-land expansion (targetId === 0) NEVER invades countries/tribes!
        if (wave.targetId === 0 && curOwner !== 0) continue;
        if (wave.targetId > 0 && curOwner !== 0 && curOwner !== wave.targetId) continue;

        const x = idx % MAP_WIDTH;
        const y = (idx / MAP_WIDTH) | 0;
        const tCost = TERRAIN_COST[this.terrainGrid[idx]] || 1.0;

        // Unclaimed land costs less per pixel so expansion lasts longer across continents
        const costMult = this.config.expansionCostMultiplier ?? 1.0;
        let pixelCost = 0.68 * tCost * costMult;
        if (curOwner > 0) {
          const defender = this.players.get(curOwner);
          if (defender && defender.isAlive) {
            const density = defender.troops / Math.max(1, defender.tiles);
            pixelCost = (2.6 + density * 1.1) * tCost * costMult;

            // Defense Post multiplier (ignored if EMP-disabled)
            for (const dp of defensePosts) {
              if (
                dp.ownerId === curOwner &&
                (dp.disabledUntilTick || 0) <= this.tick &&
                (dp.x - x) ** 2 + (dp.y - y) ** 2 <= 32 * 32
              ) {
                pixelCost *= 2.4 + Math.max(0, (dp.level || 1) - 1) * 0.22;
                break;
              }
            }

            if (wave.remainingTroops < pixelCost) {
              // Out of steam against defended border
              wave.remainingTroops = 0;
              break;
            }

            // Deduct real-time battle casualties from defender & flag under-attack alert!
            defender.troops = Math.max(0, defender.troops - pixelCost * 0.72);
            defender.underAttackBy = attacker.name;
            defender.underAttackById = attacker.id;
            defender.underAttackUntilTick = this.tick + 70;
            defender.underAttackX = x;
            defender.underAttackY = y;
            if (defender.tiles > 0) defender.tiles--;
            clashed = true;

            if (defender.tiles <= 0 && defender.isAlive) {
              defender.isAlive = false;
              defender.conqueredBy = attacker.name;
              defender.conqueredAtTime = this.formatMatchTime();
              attacker.kills++;
              attacker.gold += Math.round(defender.gold * 0.5);
              defender.gold = 0;
              this.tickEvents.push({ kind: 'annex', actorId: attacker.id });
              if (attacker.isHuman || !defender.isTribe) {
                this.recentKillFeed.unshift(`${attacker.name} annexed ${defender.name}`);
                if (this.recentKillFeed.length > 5) this.recentKillFeed.pop();
              }
            }
          }
        }

        if (wave.remainingTroops < pixelCost) {
          wave.remainingTroops = 0;
          break;
        }

        wave.remainingTroops -= pixelCost;
        this.ownerGrid[idx] = wave.ownerId;
        attacker.tiles++;
        this.tickDiffs.push(idx, wave.ownerId);
        this.expandBbox(wave.ownerId, x, y);
        captured++;

        // Push 8-neighbors with geodesic Euclidean step distance for smooth circular expansion
        for (const [dx, dy, stepLen] of dirs8) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
          const n = ny * MAP_WIDTH + nx;
          if (wave.visited.has(n) || this.terrainGrid[n] === 0) continue;
          const no = this.ownerGrid[n];
          if (no === wave.ownerId || attacker.allies.includes(no)) continue;
          if (wave.targetId === 0 && no !== 0) continue;
          if (wave.targetId > 0 && no !== 0 && no !== wave.targetId) continue;
          wave.visited.add(n);
          const targetPenalty =
            wave.targetId > 0
              ? (no === wave.targetId ? 0 : 6.0)
              : 0;
          wave.heap.push(n, node.score + stepLen + targetPenalty + Math.random() * 0.12);
        }
      }

      if (captured > 0 && attacker.isHuman) {
        this.tickEvents.push({ kind: clashed ? 'clash' : 'expand', actorId: attacker.id });
      }

      if (captured === 0) {
        wave.stalledTicks++;
      } else {
        wave.stalledTicks = 0;
      }

      if (wave.remainingTroops >= 1 && wave.heap.size > 0 && wave.stalledTicks < 4) {
        activeWaves.push(wave);
      }
    }

    this.waves = activeWaves;
  }

  private stepExplosions(dt: number): void {
    const next: BattleExplosion[] = [];
    for (const ex of this.explosions) {
      ex.age += dt;
      if (ex.age < 1.2) next.push(ex);
    }
    this.explosions = next;

    const nextFallout: FalloutZone[] = [];
    for (const f of this.falloutZones) {
      f.age += dt;
      if (f.age < f.duration) nextFallout.push(f);
    }
    this.falloutZones = nextFallout;
  }

  private stepAI(): void {
    // Stagger AI decisions across 4 groups so states & tribes start expanding almost immediately
    const group = this.tick % 4;
    for (const p of this.players.values()) {
      if (p.isHuman || !p.isAlive || p.tiles === 0) continue;
      if (p.id % 4 !== group) continue;

      const fillRatio = p.troops / Math.max(1, p.maxTroops);
      const underAttack = (p.underAttackUntilTick || 0) >= this.tick;
      const invader = underAttack && p.underAttackById ? this.players.get(p.underAttackById) : null;
      const canRetaliate = Boolean(invader?.isAlive && !p.allies.includes(invader.id));
      if (fillRatio < (p.isTribe ? 0.28 : 0.24) && !canRetaliate) continue;

      const b = this.bbox.get(p.id);
      if (!b) continue;

      // Sample pixels in bbox to find adjacent expansion target
      let neutralTarget: { x: number; y: number } | null = null;
      let weakEnemyTarget: { x: number; y: number; enemyId: number } | null = null;
      let retaliationTarget: { x: number; y: number } | null = null;

      // The recent invasion coordinate gives defenders a reliable local target,
      // even when their full territory makes random border sampling unlikely.
      if (canRetaliate && invader && Number.isFinite(p.underAttackX) && Number.isFinite(p.underAttackY)) {
        const centerX = p.underAttackX as number;
        const centerY = p.underAttackY as number;
        let closestDistance = Infinity;
        for (let y = Math.max(0, centerY - 48); y <= Math.min(MAP_HEIGHT - 1, centerY + 48); y += 4) {
          const row = y * MAP_WIDTH;
          for (let x = Math.max(0, centerX - 48); x <= Math.min(MAP_WIDTH - 1, centerX + 48); x += 4) {
            const idx = row + x;
            if (this.ownerGrid[idx] !== invader.id || this.terrainGrid[idx] === 0) continue;
            const distance = (x - centerX) ** 2 + (y - centerY) ** 2;
            if (distance < closestDistance) {
              closestDistance = distance;
              retaliationTarget = { x, y };
            }
          }
        }
      }

      for (let s = 0; s < (canRetaliate ? 36 : 18); s++) {
        const rx: number = b.minX + Math.floor(Math.random() * (b.maxX - b.minX + 1));
        const ry: number = b.minY + Math.floor(Math.random() * (b.maxY - b.minY + 1));
        const idx = ry * MAP_WIDTH + rx;
        if (this.ownerGrid[idx] !== p.id) continue;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = rx + dx * 2;
          const ny = ry + dy * 2;
          if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue;
          const nIdx = ny * MAP_WIDTH + nx;
          if (this.terrainGrid[nIdx] === 0) continue;
          const no = this.ownerGrid[nIdx];
          if (no === 0) {
            neutralTarget = { x: nx, y: ny };
            break;
          } else if (no !== p.id && !p.allies.includes(no)) {
            const enemy = this.players.get(no);
            if (!retaliationTarget && canRetaliate && enemy?.id === invader?.id) {
              retaliationTarget = { x: nx, y: ny };
            }
            if (
              enemy &&
              enemy.isAlive &&
              (!enemy.isHuman || this.tick > 160) &&
              p.troops > enemy.troops * (p.isTribe ? 1.85 : 1.35)
            ) {
              weakEnemyTarget = { x: nx, y: ny, enemyId: no };
            }
          }
        }
        if (neutralTarget) break;
      }

      if (
        canRetaliate &&
        retaliationTarget &&
        fillRatio > 0.08 &&
        this.tick >= (this.aiRetaliationCooldown.get(p.id) || 0)
      ) {
        const replyRatio = fillRatio > 0.35 ? 0.28 : 0.16;
        if (this.launchAttack(p.id, retaliationTarget.x, retaliationTarget.y, replyRatio)) {
          this.aiRetaliationCooldown.set(p.id, this.tick + 30);
          continue;
        }
      }

      if (neutralTarget && fillRatio >= (p.isTribe ? 0.28 : 0.24)) {
        this.launchAttack(p.id, neutralTarget.x, neutralTarget.y, p.isTribe ? 0.32 : 0.38);
      } else if (weakEnemyTarget && fillRatio > 0.52) {
        this.launchAttack(p.id, weakEnemyTarget.x, weakEnemyTarget.y, 0.42);
      }

      // AI builds Cities / Defense Posts / Airports when rich
      if (!p.isTribe && p.gold >= 260000 && p.airportCount < 2 && Math.random() < 0.14) {
        this.buildOrLaunch(p.id, 'airport', p.labelX, p.labelY);
      } else if (!p.isTribe && p.gold >= 135000 && p.cityCount < 6 && Math.random() < 0.25) {
        this.buildOrLaunch(p.id, Math.random() < 0.55 ? 'city' : 'defense', p.labelX, p.labelY);
      }
    }
  }

  private recalculateStats(): void {
    for (const p of this.players.values()) {
      if (p.tiles > 0) {
        p.pctOfWorld = (p.tiles / this.totalLandPixels) * 100;
        const b = this.bbox.get(p.id);
        if (b && this.tick % 8 === 0) {
          // Sample 12 interior pixels for smooth label centroid
          let sx = 0;
          let sy = 0;
          let cnt = 0;
          const stepX = Math.max(1, Math.floor((b.maxX - b.minX) / 6));
          const stepY = Math.max(1, Math.floor((b.maxY - b.minY) / 6));
          for (let y = b.minY; y <= b.maxY; y += stepY) {
            const row = y * MAP_WIDTH;
            for (let x = b.minX; x <= b.maxX; x += stepX) {
              if (this.ownerGrid[row + x] === p.id) {
                sx += x;
                sy += y;
                cnt++;
              }
            }
          }
          if (cnt > 0) {
            p.labelX = Math.round(sx / cnt);
            p.labelY = Math.round(sy / cnt);
          }
        }
      } else {
        p.pctOfWorld = 0;
      }
    }
  }

  private checkVictory(): void {
    for (const p of this.players.values()) {
      if (p.isAlive && p.pctOfWorld >= this.config.winPercentage) {
        this.phase = 'ended';
        this.winnerId = p.id;
        this.tickEvents.push({ kind: 'victory', actorId: p.id });
        break;
      }
    }
  }

  computeCombatPreview(attackerId: number, targetX: number, targetY: number, ratio: number): CombatPreview | null {
    const attacker = this.players.get(attackerId);
    if (!attacker) return null;

    const tx = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(targetX)));
    const ty = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(targetY)));
    const idx = ty * MAP_WIDTH + tx;
    if (this.terrainGrid[idx] === 0) return null;

    const targetId = this.ownerGrid[idx];
    const sendTroops = this.config.infiniteTroops
      ? Math.max(100, Math.floor(attacker.maxTroops * ratio))
      : Math.floor(attacker.troops * ratio);

    if (targetId === 0) {
      return {
        targetId: 0,
        targetName: 'Unclaimed Land',
        targetIsTribe: false,
        targetTroops: 0,
        targetDefensePower: 0,
        attackerSendTroops: sendTroops,
        estimatedWinChance: sendTroops > 20 ? 99 : 60,
        isNaval: this.needsNavalTransport(attackerId, tx, ty),
      };
    }

    if (targetId === attackerId) return null;
    const target = this.players.get(targetId);
    if (!target) return null;

    // Effective defense power in the clicked sector (respecting EMP disable)
    const bestPostLevel = this.structures.reduce((best, structure) => {
      if (
        structure.ownerId === targetId &&
        structure.type === 'defense' &&
        (structure.disabledUntilTick || 0) <= this.tick &&
        (structure.x - tx) ** 2 + (structure.y - ty) ** 2 <= 32 * 32
      ) return Math.max(best, structure.level || 1);
      return best;
    }, 0);
    const effectiveDefense = Math.round(target.troops * (bestPostLevel > 0 ? 1.8 + (bestPostLevel - 1) * 0.14 : 1.0));
    const ratioPower = sendTroops / Math.max(1, sendTroops + effectiveDefense);
    const winChance = Math.max(4, Math.min(98, Math.round(ratioPower * 100)));

    return {
      targetId,
      targetName: target.name,
      targetIsTribe: target.isTribe,
      targetTroops: Math.round(target.troops),
      targetDefensePower: effectiveDefense,
      attackerSendTroops: sendTroops,
      estimatedWinChance: winChance,
      isNaval: this.needsNavalTransport(attackerId, tx, ty),
    };
  }

  getOwnerAt(x: number, y: number): PlayerEntity | null {
    const ix = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(x)));
    const iy = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(y)));
    const oid = this.ownerGrid[iy * MAP_WIDTH + ix];
    if (oid === 0) return null;
    return this.players.get(oid) || null;
  }

  encodeOwnerGridRle(): number[] {
    const out: number[] = [];
    let cur = this.ownerGrid[0];
    let cnt = 1;
    for (let i = 1; i < this.ownerGrid.length; i++) {
      if (this.ownerGrid[i] === cur) {
        cnt++;
      } else {
        out.push(cur, cnt);
        cur = this.ownerGrid[i];
        cnt = 1;
      }
    }
    out.push(cur, cnt);
    return out;
  }

  getSnapshot(): GameSnapshot {
    const activePlayers = Array.from(this.players.values())
      .filter((p) => p.isAlive || p.isHuman)
      .sort((a, b) => b.tiles - a.tiles);

    return {
      tick: this.tick,
      phase: this.phase,
      spawnTimer: Math.max(0, Number(this.spawnTimer.toFixed(1))),
      totalLandPixels: this.totalLandPixels,
      winPercentage: this.config.winPercentage,
      winnerId: this.winnerId,
      config: { ...this.config },
      players: activePlayers,
      structures: this.structures,
      ships: this.ships,
      aircraft: this.aircraft,
      missiles: this.missiles,
      explosions: this.explosions,
      craters: this.craters,
      falloutZones: this.falloutZones,
      recentKillFeed: this.recentKillFeed,
    };
  }
}
