export const ADMIN_USERNAMES = ['pumpkin'];

export function isAdminUsername(name: string | null | undefined): boolean {
  return typeof name === 'string' && ADMIN_USERNAMES.includes(name.trim().toLowerCase());
}

export type StructureType =
  | 'city'
  | 'factory'
  | 'port'
  | 'defense'
  | 'sam'
  | 'silo'
  | 'artillery'
  | 'airport';

export type ArmoryItemId =
  | 'emp'
  | 'cluster'
  | 'reinforcements'
  | 'artillery'
  | 'fighter_jet'
  | 'carrier'
  | 'orbital'
  | 'meteor';

export type WeaponType =
  | 'atom'
  | 'hydrogen'
  | 'mirv'
  | 'warship'
  | 'emp'
  | 'cluster'
  | 'reinforcements'
  | 'fighter_jet'
  | 'carrier'
  | 'orbital'
  | 'meteor';

export type BuildOrWeaponKey = StructureType | WeaponType;

export interface BuildCatalogItem {
  key: BuildOrWeaponKey;
  label: string;
  hotkey: string;
  cost: number;
  category: 'structure' | 'naval' | 'missile' | 'troops' | 'aircraft' | 'strike' | 'disaster';
  shortDesc: string;
  armoryReq?: ArmoryItemId;
}

export const BUILD_CATALOG: BuildCatalogItem[] = [
  { key: 'city', label: 'City', hotkey: '1', cost: 125_000, category: 'structure', shortDesc: '+5K troop cap & +18/s growth' },
  { key: 'factory', label: 'Factory', hotkey: '2', cost: 125_000, category: 'structure', shortDesc: '+450 gold/s industrial output' },
  { key: 'port', label: 'Port', hotkey: '3', cost: 125_000, category: 'structure', shortDesc: 'Naval trade + fast troop ships' },
  { key: 'defense', label: 'Defense Post', hotkey: '4', cost: 50_000, category: 'structure', shortDesc: '2.4x border defense in radius' },
  { key: 'sam', label: 'SAM Battery', hotkey: '5', cost: 250_000, category: 'structure', shortDesc: 'Intercepts incoming nukes' },
  { key: 'silo', label: 'Missile Silo', hotkey: '6', cost: 1_000_000, category: 'structure', shortDesc: 'Launches & boosts nukes' },
  { key: 'airport', label: 'Airport', hotkey: 'E', cost: 250_000, category: 'structure', shortDesc: 'Cargo planes (massive gold) & Fighter Jets' },
  { key: 'atom', label: 'Atom Bomb', hotkey: '7', cost: 750_000, category: 'missile', shortDesc: 'Tactical strike (32px blast)' },
  { key: 'warship', label: 'Warship', hotkey: '8', cost: 250_000, category: 'naval', shortDesc: 'Patrols sea & sinks transports' },
  { key: 'hydrogen', label: 'Hydrogen Bomb', hotkey: '9', cost: 5_000_000, category: 'missile', shortDesc: 'Heavy blast (62px radius)' },
  { key: 'mirv', label: 'MIRV Strike', hotkey: '0', cost: 35_000_000, category: 'missile', shortDesc: 'Multi-warhead devastation' },
];

export interface ArmoryItemDef {
  id: ArmoryItemId;
  buildKey: BuildOrWeaponKey;
  name: string;
  categoryLabel: 'MISSILE' | 'TROOPS' | 'STRUCTURE' | 'AIRCRAFT' | 'SHIP' | 'STRIKE' | 'NATURAL DISASTER';
  tagColor: string;
  iconBg: string;
  description: string;
  bullets: string[];
  plutoniumCost: number;
  matchGoldCost: number;
}

export const ARMORY_CATALOG: ArmoryItemDef[] = [
  {
    id: 'emp',
    buildKey: 'emp',
    name: 'EMP',
    categoryLabel: 'MISSILE',
    tagColor: '#f59e0b',
    iconBg: '#2563eb',
    description: 'Disables SAMs and defense posts within 30 tiles for 12 seconds',
    bullets: ['30 TILE RADIUS, 12 SECONDS', "CAN'T BE SHOT DOWN"],
    plutoniumCost: 15_000,
    matchGoldCost: 400_000,
  },
  {
    id: 'cluster',
    buildKey: 'cluster',
    name: 'Cluster Bomb',
    categoryLabel: 'MISSILE',
    tagColor: '#f59e0b',
    iconBg: '#9a4319',
    description: 'Bursts over the target into 4 to 5 small bombs (SAMs can shoot it down)',
    bullets: ['4-5 SMALL BOMBS', 'SAMS CAN SHOOT IT DOWN'],
    plutoniumCost: 30_000,
    matchGoldCost: 600_000,
  },
  {
    id: 'reinforcements',
    buildKey: 'reinforcements',
    name: 'Reinforcements',
    categoryLabel: 'TROOPS',
    tagColor: '#4ade80',
    iconBg: '#1f7a3e',
    description: '+20% soldiers at once, for gold',
    bullets: ['+20% ARMY AT ONCE', '30 SECOND COOLDOWN'],
    plutoniumCost: 20_000,
    matchGoldCost: 180_000,
  },
  {
    id: 'artillery',
    buildKey: 'artillery',
    name: 'Artillery',
    categoryLabel: 'STRUCTURE',
    tagColor: '#cbd5e1',
    iconBg: '#737625',
    description: 'Shells enemies within 40 cells on its own',
    bullets: ['FIRES ON ITS OWN', '40 TILE RANGE'],
    plutoniumCost: 45_000,
    matchGoldCost: 350_000,
  },
  {
    id: 'fighter_jet',
    buildKey: 'fighter_jet',
    name: 'Fighter Jet',
    categoryLabel: 'AIRCRAFT',
    tagColor: '#38bdf8',
    iconBg: '#375888',
    description:
      "Seizes other countries' cargo planes near your airport, one at a time, and lands them at your nearest one: they pay you. 15 s of fuel a flight, 6 s to refuel; it fights enemy jets it meets",
    bullets: ['NEEDS AN AIRPORT', 'THEIR CARGO PAYS YOU'],
    plutoniumCost: 100_000,
    matchGoldCost: 300_000,
  },
  {
    id: 'carrier',
    buildKey: 'carrier',
    name: 'Aircraft Carrier',
    categoryLabel: 'SHIP',
    tagColor: '#38bdf8',
    iconBg: '#1d5b86',
    description: 'A slow ship whose jets bomb enemies 180 tiles away',
    bullets: ['NEEDS A PORT', 'BOMBS 180 TILES AWAY'],
    plutoniumCost: 175_000,
    matchGoldCost: 750_000,
  },
  {
    id: 'orbital',
    buildKey: 'orbital',
    name: 'Orbital Strike',
    categoryLabel: 'STRIKE',
    tagColor: '#fb7185',
    iconBg: '#5746b8',
    description: "Strike from orbit anywhere on the map, can't be intercepted",
    bullets: ['NO RANGE LIMIT', "CAN'T BE INTERCEPTED"],
    plutoniumCost: 450_000,
    matchGoldCost: 4_000_000,
  },
  {
    id: 'meteor',
    buildKey: 'meteor',
    name: 'Meteor',
    categoryLabel: 'NATURAL DISASTER',
    tagColor: '#4ade80',
    iconBg: '#b85020',
    description: 'A meteor anywhere on the map: the land it hits becomes water',
    bullets: ['LAND BECOMES WATER', "CAN'T BE INTERCEPTED"],
    plutoniumCost: 720_000,
    matchGoldCost: 12_000_000,
  },
];

export const ARSENAL_EXTRA_CATALOG: BuildCatalogItem[] = [
  {
    key: 'emp',
    label: 'EMP',
    hotkey: '',
    cost: 400_000,
    category: 'missile',
    shortDesc: 'Disables SAMs & Defense Posts for 12s',
    armoryReq: 'emp',
  },
  {
    key: 'cluster',
    label: 'Cluster Bomb',
    hotkey: '',
    cost: 600_000,
    category: 'missile',
    shortDesc: 'Bursts into 4-5 small bombs',
    armoryReq: 'cluster',
  },
  {
    key: 'reinforcements',
    label: 'Reinforcements',
    hotkey: '',
    cost: 180_000,
    category: 'troops',
    shortDesc: '+20% soldiers immediately (30s CD)',
    armoryReq: 'reinforcements',
  },
  {
    key: 'artillery',
    label: 'Artillery',
    hotkey: '',
    cost: 350_000,
    category: 'structure',
    shortDesc: 'Auto-shells enemies within 40 tiles',
    armoryReq: 'artillery',
  },
  {
    key: 'fighter_jet',
    label: 'Fighter Jet',
    hotkey: '',
    cost: 300_000,
    category: 'aircraft',
    shortDesc: 'Seizes cargo planes & intercepts jets',
    armoryReq: 'fighter_jet',
  },
  {
    key: 'carrier',
    label: 'Aircraft Carrier',
    hotkey: '',
    cost: 750_000,
    category: 'naval',
    shortDesc: 'Bombs enemies 180 tiles away (needs Port)',
    armoryReq: 'carrier',
  },
  {
    key: 'orbital',
    label: 'Orbital Strike',
    hotkey: '',
    cost: 4_000_000,
    category: 'strike',
    shortDesc: 'Uninterceptable orbital beam strike',
    armoryReq: 'orbital',
  },
  {
    key: 'meteor',
    label: 'Meteor',
    hotkey: '',
    cost: 12_000_000,
    category: 'disaster',
    shortDesc: 'Turns targeted land into water',
    armoryReq: 'meteor',
  },
];

export const PLAYER_COLOR_PALETTE = [
  '#2563eb', // Cobalt Blue
  '#dc2626', // Crimson
  '#16a34a', // Emerald
  '#d97706', // Amber Gold
  '#9333ea', // Violet
  '#0891b2', // Cyan Teal
  '#e11d48', // Rose
  '#65a30d', // Olive Lime
  '#ea580c', // Burnt Orange
  '#4f46e5', // Indigo
  '#0d9488', // Seafoam
  '#c026d3', // Magenta
];

export interface GameConfig {
  winPercentage: number; // Host configurable: 75 to 99
  speedMultiplier: 1 | 1.5 | 2;
  spawnRealStates: boolean;
  spawnTribes: boolean;
  infiniteTroops: boolean;
  infiniteGold?: boolean;
  disabledItems?: BuildOrWeaponKey[];
  structureLimits?: Partial<Record<BuildOrWeaponKey, number>>;
  expansionCostMultiplier?: number;
  isPrivate: boolean;
}

export interface PlayerEntity {
  id: number; // 1..65535 (matches ownerGrid uint16)
  clientId?: string;
  name: string;
  color: string;
  isHuman: boolean;
  isTribe: boolean;
  isAlive: boolean;
  troops: number;
  maxTroops: number;
  troopRate: number;
  gold: number;
  goldRate: number;
  tiles: number;
  pctOfWorld: number;
  defensePower: number;
  labelX: number;
  labelY: number;
  kills: number;
  cityCount: number;
  factoryCount: number;
  portCount: number;
  defensePostCount: number;
  samCount: number;
  siloCount: number;
  artilleryCount: number;
  airportCount: number;
  allies: number[];
  underAttackBy?: string | null;
  underAttackById?: number | null;
  underAttackUntilTick?: number;
  underAttackX?: number;
  underAttackY?: number;
  reinforcementsCooldownUntilTick?: number;
  conqueredBy?: string | null;
  conqueredAtTime?: string | null;
  unlockedItems?: ArmoryItemId[];
}

export interface StructureItem {
  id: number;
  type: StructureType;
  ownerId: number;
  x: number;
  y: number;
  level: number;
  cooldown: number;
  disabledUntilTick?: number;
}

export interface FalloutZone {
  id: number;
  x: number;
  y: number;
  radius: number;
  duration: number;
  age: number;
}

export interface NavalShip {
  id: number;
  type: 'transport' | 'warship' | 'carrier';
  ownerId: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  troops: number;
  hp: number;
  progress: number;
  targetId?: number;
  bomberCooldown?: number;
}

export interface AircraftEntity {
  id: number;
  type: 'fighter' | 'cargo' | 'bomber';
  ownerId: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  homeX: number;
  homeY: number;
  fuel: number; // seconds remaining (15s flight)
  refuelTimer: number; // seconds remaining (6s refuel)
  hp: number;
  seizedByOwnerId?: number;
}

export interface MissileFlight {
  id: number;
  type: 'atom' | 'hydrogen' | 'mirv' | 'emp' | 'cluster' | 'orbital' | 'meteor';
  ownerId: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  intercepted?: boolean;
}

export interface BattleExplosion {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: 'nuke' | 'hydrogen' | 'mirv' | 'cluster' | 'intercept' | 'sink' | 'emp' | 'orbital' | 'meteor';
  age: number;
}

export interface MeteorCrater {
  x: number;
  y: number;
  r: number;
}

export interface CombatPreview {
  targetId: number;
  targetName: string;
  targetIsTribe: boolean;
  targetTroops: number;
  targetDefensePower: number;
  attackerSendTroops: number;
  estimatedWinChance: number; // 0..100
  isNaval: boolean;
}

export type MatchPhase = 'spawning' | 'playing' | 'ended';

export interface GameSnapshot {
  tick: number;
  phase: MatchPhase;
  spawnTimer: number;
  totalLandPixels: number;
  winPercentage: number;
  winnerId: number | null;
  config?: GameConfig;
  players: PlayerEntity[];
  structures: StructureItem[];
  ships: NavalShip[];
  aircraft: AircraftEntity[];
  missiles: MissileFlight[];
  explosions: BattleExplosion[];
  craters: MeteorCrater[];
  falloutZones: FalloutZone[];
  recentKillFeed: string[];
}

export interface PartyMember {
  clientId: string;
  name: string;
  color: string;
  isHost: boolean;
  ready: boolean;
}

export interface PartyState {
  partyCode: string;
  hostId: string;
  members: PartyMember[];
  activeMatchCode: string | null;
}

export interface MatchLobbyInfo {
  matchCode: string;
  hostId: string;
  config: GameConfig;
  status: 'lobby' | 'running' | 'ended';
  members: PartyMember[];
}

export interface DailyChallenge {
  id: string;
  title: string;
  progress: number;
  target: number;
  rewardPlutonium: number;
  claimed: boolean;
}

export interface ShopCosmetic {
  id: string;
  name: string;
  type: 'color' | 'emblem';
  value: string;
  price: number;
}

export interface UserAccountProfile {
  id: string;
  username: string;
  color: string;
  plutonium: number;
  unlockedColors: string[];
  unlockedItems: ArmoryItemId[];
  challenges: DailyChallenge[];
  isAdmin: boolean;
}

export function getStructureCost(
  key: BuildOrWeaponKey,
  ownedCount: number,
  costMultiplier = 1.0
): number {
  let base = 0;
  let max = 0;
  let step = 0;
  switch (key) {
    case 'city':
      base = 125_000;
      max = 1_000_000;
      step = 50_000;
      break;
    case 'factory':
      base = 125_000;
      max = 1_000_000;
      step = 50_000;
      break;
    case 'defense':
      base = 50_000;
      max = 500_000;
      step = 30_000;
      break;
    case 'sam':
      base = 250_000;
      max = 3_000_000;
      step = 150_000;
      break;
    case 'airport':
      base = 250_000;
      max = 2_000_000;
      step = 125_000;
      break;
    case 'port':
      base = 125_000;
      max = 1_000_000;
      step = 50_000;
      break;
    default: {
      const item =
        BUILD_CATALOG.find((c) => c.key === key) ||
        ARSENAL_EXTRA_CATALOG.find((c) => c.key === key);
      return Math.round((item?.cost || 100_000) * costMultiplier);
    }
  }
  const scaled = Math.min(max, base + ownedCount * step);
  return Math.round(scaled * costMultiplier);
}

export function getStructureMaxLevel(type: StructureType): number {
  switch (type) {
    case 'city':
      return 50;
    case 'factory':
      return 10;
    case 'port':
      return 10;
    case 'defense':
    case 'sam':
    case 'silo':
    case 'artillery':
    case 'airport':
      return 5;
  }
}

export function getStructureUpgradeCost(type: StructureType, currentLevel: number): number {
  switch (type) {
    case 'city':
      return Math.round(25_000 + (currentLevel - 1) * 32_000);
    case 'factory':
      return Math.round(40_000 + (currentLevel - 1) * 55_000);
    case 'port':
      return Math.round(35_000 + (currentLevel - 1) * 45_000);
    case 'defense':
      return Math.round(30_000 + (currentLevel - 1) * 38_000);
    case 'sam':
      return Math.round(65_000 + (currentLevel - 1) * 82_000);
    case 'silo':
      return Math.round(90_000 + (currentLevel - 1) * 110_000);
    case 'artillery':
      return Math.round(55_000 + (currentLevel - 1) * 70_000);
    case 'airport':
      return Math.round(50_000 + (currentLevel - 1) * 65_000);
  }
}

// Client -> Server WebSocket messages
export type ClientWsMessage =
  | { type: 'hello'; token: string }
  | { type: 'profile:update'; color: string }
  | { type: 'party:create' }
  | { type: 'party:join'; partyCode: string }
  | { type: 'party:leave' }
  | { type: 'party:ready'; ready: boolean }
  | { type: 'match:create'; config: GameConfig; fromParty?: boolean }
  | { type: 'match:join'; matchCode: string }
  | { type: 'match:leave' }
  | { type: 'match:update_config'; config: Partial<GameConfig> }
  | { type: 'match:start' }
  | { type: 'game:spawn'; x: number; y: number }
  | { type: 'game:attack'; targetX: number; targetY: number; ratio: number }
  | { type: 'game:build'; item: BuildOrWeaponKey; x: number; y: number }
  | { type: 'game:upgrade_structure'; structureId: number }
  | { type: 'game:upgrade_structures'; structureType: StructureType; targetLevel: number }
  | { type: 'game:spread_structures'; structureType: StructureType }
  | { type: 'game:ally'; targetPlayerId: number }
  | { type: 'admin:action'; config: Partial<GameConfig> };

// Server -> Client WebSocket messages
export type ServerWsMessage =
  | { type: 'welcome'; clientId: string }
  | { type: 'error'; message: string }
  | { type: 'party:state'; party: PartyState | null }
  | { type: 'match:lobby'; lobby: MatchLobbyInfo | null }
  | { type: 'game:init'; snapshot: GameSnapshot; ownerGridRle: number[]; myPlayerId: number }
  | {
      type: 'game:tick';
      snapshot: GameSnapshot;
      pixelDiffs: number[]; // flat [idx0, owner0, idx1, owner1, ...]
      events: { kind: 'expand' | 'clash' | 'annex' | 'nuke' | 'build' | 'victory'; actorId: number }[];
    };
