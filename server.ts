import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Pool } from 'pg';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  ARMORY_CATALOG,
  ArmoryItemId,
  ClientWsMessage,
  DailyChallenge,
  GameConfig,
  MatchLobbyInfo,
  PLAYER_COLOR_PALETTE,
  PartyMember,
  PartyState,
  ServerWsMessage,
  UserAccountProfile,
} from './src/shared/types';
import { decodeWorldMapBinary, DecodedWorldMap } from './src/shared/worldBinary';
import { HumanSeed, OpenFrontEngine } from './src/shared/gameEngine';

const PORT = Number(process.env.PORT) || 3000;
<<<<<<< HEAD
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const HOST = IS_PRODUCTION ? '0.0.0.0' : '127.0.0.1';
const LOCAL_DATA_DIR = path.resolve('.data');
const LOCAL_ACCOUNTS_PATH = path.join(LOCAL_DATA_DIR, 'accounts.json');
const LOCAL_SECRET_PATH = path.join(LOCAL_DATA_DIR, 'session-secret');
fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });

function getLocalSessionSecret(): string {
  try {
    return fs.readFileSync(LOCAL_SECRET_PATH, 'utf8').trim();
  } catch {
    const secret = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(LOCAL_SECRET_PATH, secret, { flag: 'wx' });
    return secret;
  }
}

const SESSION_SECRET = process.env.SESSION_SECRET || (!IS_PRODUCTION ? getLocalSessionSecret() : '');
if (SESSION_SECRET.length === 0) throw new Error('SESSION_SECRET must be configured in production.');
if (IS_PRODUCTION && !process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured in production.');
if (!IS_PRODUCTION && !process.env.OWNER_SETUP_KEY) {
  process.env.OWNER_SETUP_KEY = 'local-owner-setup';
}
const pool: Pool | null = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5 })
  : null;
=======
const SESSION_SECRET: string = process.env.SESSION_SECRET ?? '';
if (SESSION_SECRET.length === 0) throw new Error('SESSION_SECRET must be configured in the hosting environment.');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured in the hosting environment.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5 });
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e

const PREMIUM_COLOR_PRICES: Record<string, number> = {
  '#eab308': 2500,
  '#b91c1c': 2500,
  '#06b6d4': 3000,
  '#7e22ce': 4000,
  '#059669': 3500,
  '#f97316': 4500,
};

interface StoredAccount {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  color: string;
  plutonium: number;
  unlockedColors: string[];
  unlockedItems: ArmoryItemId[];
  challenges: DailyChallenge[];
  createdAt: string;
  isAdmin: boolean;
}

const DEFAULT_SERVER_CHALLENGES: DailyChallenge[] = [
  { id: 'c1', title: 'Play 2 matches', progress: 0, target: 2, rewardPlutonium: 1600, claimed: false },
  { id: 'c2', title: 'Hold 25% of the world', progress: 0, target: 25, rewardPlutonium: 2500, claimed: false },
  { id: 'c3', title: 'Annex 5 states or tribes', progress: 0, target: 5, rewardPlutonium: 2000, claimed: false },
];

interface ConnectedClient {
  clientId: string;
  accountId: string | null;
  name: string;
  color: string;
  ws: WebSocket;
  partyCode: string | null;
  matchCode: string | null;
}

interface ServerParty {
  partyCode: string;
  hostId: string;
  members: Map<string, { clientId: string; ready: boolean }>;
  activeMatchCode: string | null;
}

interface ServerMatch {
  matchCode: string;
  hostId: string;
  config: GameConfig;
  status: 'lobby' | 'running' | 'ended';
  memberIds: Set<string>;
  engine: OpenFrontEngine | null;
  playerMap: Map<string, number>; // clientId -> engine playerId
  interval: NodeJS.Timeout | null;
}

function makeCode(prefix: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = prefix;
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(chars.length)];
  }
  return code;
}

function isValidUsername(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-zA-Z0-9_]{3,20}$/.test(raw.trim());
}

function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signSessionToken(accountId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: accountId,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed.sub;
  } catch {
    return null;
  }
}

function toPublicAccount(a: StoredAccount): UserAccountProfile {
  return {
    id: a.id,
    username: a.username,
    color: a.color,
    plutonium: a.plutonium,
    unlockedColors: a.unlockedColors,
    unlockedItems: a.unlockedItems,
    challenges: a.challenges,
    isAdmin: a.isAdmin,
  };
}

<<<<<<< HEAD
async function loadAccounts(db: Pool | null): Promise<Map<string, StoredAccount>> {
  if (!db) {
    try {
      const stored = JSON.parse(fs.readFileSync(LOCAL_ACCOUNTS_PATH, 'utf8')) as StoredAccount[];
      return new Map(stored.map((account) => [account.id, account]));
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error;
      return new Map();
    }
  }
=======
async function loadAccounts(db: Pool): Promise<Map<string, StoredAccount>> {
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
  await db.query(`
    CREATE TABLE IF NOT EXISTS game_accounts (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      username_lower TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      color TEXT NOT NULL,
      plutonium BIGINT NOT NULL DEFAULT 5000,
      unlocked_colors JSONB NOT NULL DEFAULT '[]'::jsonb,
      unlocked_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      challenges JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      is_admin BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
  await db.query('CREATE UNIQUE INDEX IF NOT EXISTS game_accounts_single_owner ON game_accounts (is_admin) WHERE is_admin = TRUE');
  const { rows } = await db.query('SELECT * FROM game_accounts');
  const map = new Map<string, StoredAccount>();
  for (const row of rows) {
    const rawChallenges = Array.isArray(row.challenges) ? row.challenges : [];
    const challenges = rawChallenges.map((ch: any, idx: number) => ({
      id: String(ch.id || `c${idx + 1}`),
      title: String(ch.title || DEFAULT_SERVER_CHALLENGES[idx]?.title || 'Challenge'),
      progress: Number(ch.progress || 0),
      target: Number(ch.target || DEFAULT_SERVER_CHALLENGES[idx]?.target || 1),
      rewardPlutonium: Number(ch.rewardPlutonium ?? ch.rewardCoins ?? DEFAULT_SERVER_CHALLENGES[idx]?.rewardPlutonium ?? 1600),
      claimed: Boolean(ch.claimed),
    }));
    map.set(row.id, {
      id: row.id,
      username: row.username,
      usernameLower: row.username_lower,
      passwordSalt: row.password_salt,
      passwordHash: row.password_hash,
      color: row.color,
      plutonium: Number(row.plutonium),
      unlockedColors: Array.isArray(row.unlocked_colors) ? row.unlocked_colors : [],
      unlockedItems: Array.isArray(row.unlocked_items) ? row.unlocked_items : [],
      challenges: challenges.length ? challenges : DEFAULT_SERVER_CHALLENGES.map((c) => ({ ...c })),
      createdAt: new Date(row.created_at).toISOString(),
      isAdmin: Boolean(row.is_admin),
    });
  }
  return map;
}

<<<<<<< HEAD
async function saveAccount(db: Pool | null, accounts: Map<string, StoredAccount>, a: StoredAccount): Promise<void> {
  if (!db) {
    accounts.set(a.id, a);
    const tempPath = `${LOCAL_ACCOUNTS_PATH}.tmp`;
    await fs.promises.writeFile(tempPath, JSON.stringify(Array.from(accounts.values()), null, 2), 'utf8');
    await fs.promises.rename(tempPath, LOCAL_ACCOUNTS_PATH);
    return;
  }
=======
async function saveAccount(db: Pool, a: StoredAccount): Promise<void> {
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
  await db.query(
    `INSERT INTO game_accounts
      (id, username, username_lower, password_salt, password_hash, color, plutonium,
       unlocked_colors, unlocked_items, challenges, created_at, is_admin)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12)
     ON CONFLICT (id) DO UPDATE SET
      color=EXCLUDED.color, plutonium=EXCLUDED.plutonium,
      unlocked_colors=EXCLUDED.unlocked_colors, unlocked_items=EXCLUDED.unlocked_items,
      challenges=EXCLUDED.challenges, is_admin=EXCLUDED.is_admin`,
    [a.id, a.username, a.usernameLower, a.passwordSalt, a.passwordHash, a.color,
     a.plutonium, JSON.stringify(a.unlockedColors), JSON.stringify(a.unlockedItems),
     JSON.stringify(a.challenges), a.createdAt, a.isAdmin]
  );
}

function clampWinPct(val: unknown): number {
  const n = typeof val === 'number' ? Math.round(val) : 80;
  return Math.max(75, Math.min(99, n));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const accountsById = await loadAccounts(pool);
<<<<<<< HEAD
  if (!pool) {
    console.log(`Using local JSON account storage (${LOCAL_ACCOUNTS_PATH})`);
    console.log('Local owner setup key: local-owner-setup');
  }
=======
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
  const accountIdByUsername = new Map<string, string>();
  for (const a of accountsById.values()) {
    accountIdByUsername.set(a.usernameLower, a.id);
  }

  const getAuthAccount = (req: express.Request): StoredAccount | null => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const sub = verifySessionToken(token);
    if (!sub) return null;
    return accountsById.get(sub) || null;
  };

  // Load pre-generated 2064x1090 real-world map binary once into server memory
  const worldBinPath = path.resolve('public/world-map.bin');
  const worldBytes = fs.readFileSync(worldBinPath);
  const worldMap: DecodedWorldMap = decodeWorldMapBinary(new Uint8Array(worldBytes));
  console.log(
    `Loaded world-map.bin (${worldMap.width}x${worldMap.height}, ${worldMap.totalLandPixels} land pixels)`
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mapWidth: worldMap.width, mapHeight: worldMap.height });
  });

  app.post('/api/auth/register', async (req, res) => {
    const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = req.body?.password;
    const requestedColor = req.body?.color;

    if (!isValidUsername(rawUser)) {
      res.status(400).json({
        error: 'Username must be 3–20 characters using only letters, numbers, or underscores.',
      });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 72) {
      res.status(400).json({ error: 'Password must be between 6 and 72 characters.' });
      return;
    }
    const usernameLower = rawUser.toLowerCase();
    const isOwnerCandidate = usernameLower === 'pumpkin';
    if (isOwnerCandidate) {
      const configuredKey = process.env.OWNER_SETUP_KEY || '';
      const suppliedKey = typeof req.body?.ownerSetupKey === 'string' ? req.body.ownerSetupKey : '';
      const expected = Buffer.from(configuredKey);
      const supplied = Buffer.from(suppliedKey);
      if (!configuredKey || expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
        res.status(403).json({ error: 'The Pumpkin owner account requires the valid owner setup key.' });
        return;
      }
      if (Array.from(accountsById.values()).some((a) => a.isAdmin)) {
        res.status(409).json({ error: 'The owner account has already been claimed.' });
        return;
      }
    }
    if (accountIdByUsername.has(usernameLower)) {
      res.status(409).json({ error: 'That username is already taken. Choose another username.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const account: StoredAccount = {
      id: crypto.randomUUID(),
      username: rawUser,
      usernameLower,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      color: isValidHexColor(requestedColor) ? requestedColor : PLAYER_COLOR_PALETTE[0],
      plutonium: 5000,
      unlockedColors: [],
      unlockedItems: [],
      challenges: DEFAULT_SERVER_CHALLENGES.map((c) => ({ ...c })),
      createdAt: new Date().toISOString(),
      isAdmin: isOwnerCandidate,
    };

    try {
<<<<<<< HEAD
      await saveAccount(pool, accountsById, account);
=======
      await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    } catch (error: any) {
      if (error?.code === '23505') {
        res.status(409).json({ error: 'That username or owner account has already been claimed.' });
        return;
      }
      throw error;
    }
    accountsById.set(account.id, account);
    accountIdByUsername.set(account.usernameLower, account.id);

    const token = signSessionToken(account.id);
    res.status(201).json({ token, account: toPublicAccount(account) });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = req.body?.password;

    if (!rawUser || typeof password !== 'string') {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const id = accountIdByUsername.get(rawUser.toLowerCase());
    const account = id ? accountsById.get(id) : undefined;
    if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signSessionToken(account.id);
    res.json({ token, account: toPublicAccount(account) });
  });

  app.get('/api/auth/me', (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({ account: toPublicAccount(account) });
  });

  app.patch('/api/auth/profile', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }

    const { color, challenges } = req.body || {};
    if (
      isValidHexColor(color) &&
      (PLAYER_COLOR_PALETTE.includes(color) || account.unlockedColors.includes(color))
    ) {
      account.color = color;
    }
    if (Array.isArray(challenges) && challenges.length <= 10) {
      for (const ch of challenges) {
        if (!ch || typeof ch.id !== 'string' || typeof ch.progress !== 'number') continue;
        const existing = account.challenges.find((e) => e.id === ch.id);
        if (existing && Number.isFinite(ch.progress)) {
          existing.progress = Math.max(
            existing.progress,
            Math.min(existing.target, Math.floor(ch.progress))
          );
        }
      }
    }

<<<<<<< HEAD
    await saveAccount(pool, accountsById, account);
=======
    await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    res.json({ account: toPublicAccount(account) });
  });

  app.post('/api/shop/unlock', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
    const item = ARMORY_CATALOG.find((a) => a.id === itemId);
    if (!item) {
      res.status(400).json({ error: 'Invalid Armory item.' });
      return;
    }
    if (account.unlockedItems.includes(item.id)) {
      res.json({ account: toPublicAccount(account) });
      return;
    }
    if (account.plutonium < item.plutoniumCost) {
      res.status(400).json({ error: 'Not enough Plutonium to unlock this item.' });
      return;
    }
    account.plutonium -= item.plutoniumCost;
    account.unlockedItems.push(item.id);
<<<<<<< HEAD
    await saveAccount(pool, accountsById, account);
=======
    await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    res.json({ account: toPublicAccount(account) });
  });

  app.post('/api/shop/unlock-color', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const colorHex = typeof req.body?.colorHex === 'string' ? req.body.colorHex : '';
    const price = PREMIUM_COLOR_PRICES[colorHex];
    if (!price) {
      res.status(400).json({ error: 'Invalid banner color.' });
      return;
    }
    if (account.unlockedColors.includes(colorHex)) {
      account.color = colorHex;
<<<<<<< HEAD
      await saveAccount(pool, accountsById, account);
=======
      await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
      res.json({ account: toPublicAccount(account) });
      return;
    }
    if (account.plutonium < price) {
      res.status(400).json({ error: 'Not enough Plutonium.' });
      return;
    }
    account.plutonium -= price;
    account.unlockedColors.push(colorHex);
    account.color = colorHex;
<<<<<<< HEAD
    await saveAccount(pool, accountsById, account);
=======
    await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    res.json({ account: toPublicAccount(account) });
  });

  app.post('/api/challenges/claim', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const ch = account.challenges.find((c) => c.id === challengeId);
    if (!ch) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }
    if (ch.claimed) {
      res.status(400).json({ error: 'Reward already claimed.' });
      return;
    }
    if (ch.progress < ch.target) {
      res.status(400).json({ error: 'Challenge is not yet complete.' });
      return;
    }
    ch.claimed = true;
    account.plutonium += ch.rewardPlutonium;
<<<<<<< HEAD
    await saveAccount(pool, accountsById, account);
=======
    await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    res.json({ account: toPublicAccount(account) });
  });

  // Admin: permanently grant Plutonium and/or Armory shop items to an account by name
  app.post('/api/admin/grant', async (req, res) => {
    const admin = getAuthAccount(req);
    if (!admin) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    if (!admin.isAdmin) {
      res.status(403).json({ error: 'Admin access only.' });
      return;
    }

    const targetName = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!targetName) {
      res.status(400).json({ error: 'Enter the account name to grant.' });
      return;
    }
    const targetId = accountIdByUsername.get(targetName.toLowerCase());
    const target = targetId ? accountsById.get(targetId) : undefined;
    if (!target) {
      res.status(404).json({ error: `No account found named "${targetName}".` });
      return;
    }

    const rawPlutonium = Number(req.body?.plutonium ?? 0);
    const plutonium = Number.isFinite(rawPlutonium) ? Math.max(0, Math.floor(rawPlutonium)) : 0;

    const requestedItems: unknown[] = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
    const grantedItems: ArmoryItemId[] = [];
    for (const raw of requestedItems) {
      const item = ARMORY_CATALOG.find((a) => a.id === raw);
      if (item && !target.unlockedItems.includes(item.id) && !grantedItems.includes(item.id)) {
        grantedItems.push(item.id);
      }
    }

    if (plutonium <= 0 && grantedItems.length === 0) {
      res.status(400).json({ error: 'Enter a Plutonium amount or select at least one shop item.' });
      return;
    }

    target.plutonium = Math.min(50_000_000, target.plutonium + plutonium);
    target.unlockedItems.push(...grantedItems);
<<<<<<< HEAD
    await saveAccount(pool, accountsById, target);
=======
    await saveAccount(pool, target);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e

    res.json({
      account: toPublicAccount(target),
      grantedPlutonium: plutonium,
      grantedItems,
      username: target.username,
    });
  });

  app.post('/api/account/match-payout', async (req, res) => {
    const account = getAuthAccount(req);
    if (!account) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const rawAmount = req.body?.amount;
    if (typeof rawAmount !== 'number' || !Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Invalid Plutonium payout amount.' });
      return;
    }
    const bounded = Math.min(8000, Math.floor(rawAmount));
    account.plutonium = Math.min(50_000_000, account.plutonium + bounded);
<<<<<<< HEAD
    await saveAccount(pool, accountsById, account);
=======
    await saveAccount(pool, account);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
    res.json({ account: toPublicAccount(account), awarded: bounded });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Map<string, ConnectedClient>();
  const parties = new Map<string, ServerParty>();
  const matches = new Map<string, ServerMatch>();

  function sendToClient(clientId: string, msg: ServerWsMessage): void {
    const c = clients.get(clientId);
    if (c && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(JSON.stringify(msg));
    }
  }

  function buildPartyState(party: ServerParty): PartyState {
    const members: PartyMember[] = [];
    for (const m of party.members.values()) {
      const c = clients.get(m.clientId);
      if (c) {
        members.push({
          clientId: c.clientId,
          name: c.name,
          color: c.color,
          isHost: party.hostId === c.clientId,
          ready: m.ready,
        });
      }
    }
    return {
      partyCode: party.partyCode,
      hostId: party.hostId,
      members,
      activeMatchCode: party.activeMatchCode,
    };
  }

  function broadcastParty(partyCode: string): void {
    const party = parties.get(partyCode);
    if (!party) return;
    const state = buildPartyState(party);
    for (const cid of party.members.keys()) {
      sendToClient(cid, { type: 'party:state', party: state });
    }
  }

  function buildMatchLobby(match: ServerMatch): MatchLobbyInfo {
    const members: PartyMember[] = [];
    for (const cid of match.memberIds) {
      const c = clients.get(cid);
      if (c) {
        members.push({
          clientId: c.clientId,
          name: c.name,
          color: c.color,
          isHost: match.hostId === c.clientId,
          ready: true,
        });
      }
    }
    return {
      matchCode: match.matchCode,
      hostId: match.hostId,
      config: match.config,
      status: match.status,
      members,
    };
  }

  function broadcastMatchLobby(matchCode: string): void {
    const match = matches.get(matchCode);
    if (!match) return;
    const lobby = buildMatchLobby(match);
    for (const cid of match.memberIds) {
      sendToClient(cid, { type: 'match:lobby', lobby });
    }
  }

  function leaveParty(clientId: string): void {
    const c = clients.get(clientId);
    if (!c || !c.partyCode) return;
    const party = parties.get(c.partyCode);
    c.partyCode = null;
    sendToClient(clientId, { type: 'party:state', party: null });
    if (!party) return;

    party.members.delete(clientId);
    if (party.members.size === 0) {
      parties.delete(party.partyCode);
      return;
    }
    if (party.hostId === clientId) {
      const nextHost = party.members.keys().next().value;
      if (nextHost) party.hostId = nextHost;
    }
    broadcastParty(party.partyCode);
  }

  function leaveMatch(clientId: string): void {
    const c = clients.get(clientId);
    if (!c || !c.matchCode) return;
    const match = matches.get(c.matchCode);
    c.matchCode = null;
    sendToClient(clientId, { type: 'match:lobby', lobby: null });
    if (!match) return;

    match.memberIds.delete(clientId);
    if (match.memberIds.size === 0) {
      if (match.interval) clearInterval(match.interval);
      matches.delete(match.matchCode);
      return;
    }
    if (match.hostId === clientId) {
      const nextHost = match.memberIds.values().next().value;
      if (nextHost) match.hostId = nextHost;
    }
    broadcastMatchLobby(match.matchCode);
  }

  function startMatchEngine(match: ServerMatch): void {
    if (match.interval) clearInterval(match.interval);

    const humans: HumanSeed[] = [];
    let idx = 0;
    for (const cid of match.memberIds) {
      const c = clients.get(cid);
      if (c) {
        const acct = c.accountId ? accountsById.get(c.accountId) : undefined;
        humans.push({
          clientId: c.clientId,
          name: c.name,
          color: c.color || PLAYER_COLOR_PALETTE[idx % PLAYER_COLOR_PALETTE.length],
          unlockedItems: acct ? [...acct.unlockedItems] : [],
        });
        idx++;
      }
    }

    const engine = new OpenFrontEngine(worldMap, match.config, humans);
    match.engine = engine;
    match.status = 'running';
    match.playerMap.clear();

    for (const p of engine.players.values()) {
      if (p.isHuman && p.clientId) {
        match.playerMap.set(p.clientId, p.id);
      }
    }

    const ownerGridRle = engine.encodeOwnerGridRle();
    const initSnapshot = engine.getSnapshot();

    for (const cid of match.memberIds) {
      const myPlayerId = match.playerMap.get(cid) || 0;
      sendToClient(cid, {
        type: 'game:init',
        snapshot: initSnapshot,
        ownerGridRle,
        myPlayerId,
      });
    }

    broadcastMatchLobby(match.matchCode);

    // 20 Hz server-authoritative game loop for fluid expansion
    match.interval = setInterval(() => {
      if (!match.engine || match.memberIds.size === 0) {
        if (match.interval) clearInterval(match.interval);
        return;
      }
      const res = match.engine.step(0.05);
      if (match.engine.phase === 'ended' && match.status !== 'ended') {
        match.status = 'ended';
        broadcastMatchLobby(match.matchCode);
      }
      const msg: ServerWsMessage = {
        type: 'game:tick',
        snapshot: res.snapshot,
        pixelDiffs: res.pixelDiffs,
        events: res.events,
      };
      const encoded = JSON.stringify(msg);
      for (const cid of match.memberIds) {
        const c = clients.get(cid);
        if (c && c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(encoded);
        }
      }
      if (match.status === 'ended' && match.interval) {
        clearInterval(match.interval);
        match.interval = null;
      }
    }, 50);
  }

  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID();
    const client: ConnectedClient = {
      clientId,
      accountId: null,
      name: 'Guest',
      color: PLAYER_COLOR_PALETTE[0],
      ws,
      partyCode: null,
      matchCode: null,
    };
    clients.set(clientId, client);
    sendToClient(clientId, { type: 'welcome', clientId });

    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'hello': {
          const sub = verifySessionToken(msg.token);
          const acct = sub ? accountsById.get(sub) : undefined;
          if (!acct) {
            client.accountId = null;
            client.name = 'Guest';
            leaveParty(clientId);
            leaveMatch(clientId);
            break;
          }
          client.accountId = acct.id;
          client.name = acct.username;
          client.color = acct.color;
          if (client.partyCode) broadcastParty(client.partyCode);
          if (client.matchCode) broadcastMatchLobby(client.matchCode);
          break;
        }
        case 'profile:update': {
          if (!client.accountId) break;
          if (isValidHexColor(msg.color)) {
            client.color = msg.color;
          }
          if (client.partyCode) broadcastParty(client.partyCode);
          if (client.matchCode) broadcastMatchLobby(client.matchCode);
          break;
        }
        case 'party:create': {
          if (!client.accountId) {
            sendToClient(clientId, { type: 'error', message: 'Please sign in to create a party.' });
            break;
          }
          leaveParty(clientId);
          let code = makeCode('PTY-');
          while (parties.has(code)) code = makeCode('PTY-');
          const party: ServerParty = {
            partyCode: code,
            hostId: clientId,
            members: new Map([[clientId, { clientId, ready: true }]]),
            activeMatchCode: null,
          };
          parties.set(code, party);
          client.partyCode = code;
          broadcastParty(code);
          break;
        }
        case 'party:join': {
          if (!client.accountId) {
            sendToClient(clientId, { type: 'error', message: 'Please sign in to join a party.' });
            break;
          }
          const code = typeof msg.partyCode === 'string' ? msg.partyCode.trim().toUpperCase() : '';
          const party = parties.get(code);
          if (!party) {
            sendToClient(clientId, { type: 'error', message: 'Party code not found.' });
            break;
          }
          if (party.members.size >= 12) {
            sendToClient(clientId, { type: 'error', message: 'Party is full (max 12).' });
            break;
          }
          leaveParty(clientId);
          party.members.set(clientId, { clientId, ready: false });
          client.partyCode = code;
          broadcastParty(code);

          // If party already has an active match lobby, auto-join it!
          if (party.activeMatchCode && matches.has(party.activeMatchCode)) {
            const match = matches.get(party.activeMatchCode)!;
            if (match.status === 'lobby') {
              leaveMatch(clientId);
              match.memberIds.add(clientId);
              client.matchCode = match.matchCode;
              broadcastMatchLobby(match.matchCode);
            }
          }
          break;
        }
        case 'party:leave': {
          leaveParty(clientId);
          break;
        }
        case 'party:ready': {
          if (!client.accountId || !client.partyCode) break;
          const party = parties.get(client.partyCode);
          const m = party?.members.get(clientId);
          if (m && party) {
            m.ready = Boolean(msg.ready);
            broadcastParty(party.partyCode);
          }
          break;
        }
        case 'match:create': {
          if (!client.accountId) {
            sendToClient(clientId, { type: 'error', message: 'Please sign in to host a private match.' });
            break;
          }
          leaveMatch(clientId);
          let code = makeCode('OF-');
          while (matches.has(code)) code = makeCode('OF-');

          const cfg: GameConfig = {
            winPercentage: clampWinPct(msg.config?.winPercentage),
            speedMultiplier:
              msg.config?.speedMultiplier === 1.5 || msg.config?.speedMultiplier === 2
                ? msg.config.speedMultiplier
                : 1,
            spawnRealStates: msg.config?.spawnRealStates !== false,
            spawnTribes: msg.config?.spawnTribes !== false,
            infiniteTroops: Boolean(msg.config?.infiniteTroops),
            isPrivate: true,
          };

          const memberIds = new Set<string>([clientId]);
          if (msg.fromParty && client.partyCode) {
            const party = parties.get(client.partyCode);
            if (party) {
              party.activeMatchCode = code;
              for (const pid of party.members.keys()) {
                const pc = clients.get(pid);
                if (pc) {
                  leaveMatch(pid);
                  memberIds.add(pid);
                  pc.matchCode = code;
                }
              }
              broadcastParty(party.partyCode);
            }
          } else {
            client.matchCode = code;
          }

          const match: ServerMatch = {
            matchCode: code,
            hostId: clientId,
            config: cfg,
            status: 'lobby',
            memberIds,
            engine: null,
            playerMap: new Map(),
            interval: null,
          };
          matches.set(code, match);
          broadcastMatchLobby(code);
          break;
        }
        case 'match:join': {
          if (!client.accountId) {
            sendToClient(clientId, { type: 'error', message: 'Please sign in to join a private match.' });
            break;
          }
          const code = typeof msg.matchCode === 'string' ? msg.matchCode.trim().toUpperCase() : '';
          const match = matches.get(code);
          if (!match) {
            sendToClient(clientId, { type: 'error', message: 'Private match code not found.' });
            break;
          }
          if (match.status !== 'lobby') {
            sendToClient(clientId, { type: 'error', message: 'Match has already started.' });
            break;
          }
          leaveMatch(clientId);
          match.memberIds.add(clientId);
          client.matchCode = code;
          broadcastMatchLobby(code);
          break;
        }
        case 'match:leave': {
          leaveMatch(clientId);
          break;
        }
        case 'match:update_config': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          if (!match || match.hostId !== clientId || match.status !== 'lobby') break;
          if (msg.config.winPercentage !== undefined) {
            match.config.winPercentage = clampWinPct(msg.config.winPercentage);
          }
          if (
            msg.config.speedMultiplier === 1 ||
            msg.config.speedMultiplier === 1.5 ||
            msg.config.speedMultiplier === 2
          ) {
            match.config.speedMultiplier = msg.config.speedMultiplier;
          }
          if (typeof msg.config.spawnRealStates === 'boolean') {
            match.config.spawnRealStates = msg.config.spawnRealStates;
          }
          if (typeof msg.config.spawnTribes === 'boolean') {
            match.config.spawnTribes = msg.config.spawnTribes;
          }
          if (typeof msg.config.infiniteTroops === 'boolean') {
            match.config.infiniteTroops = msg.config.infiniteTroops;
          }
          broadcastMatchLobby(match.matchCode);
          break;
        }
        case 'match:start': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          if (!match || match.hostId !== clientId || match.status !== 'lobby') break;
          startMatchEngine(match);
          break;
        }
        case 'game:spawn': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          if (match?.engine && pid && typeof msg.x === 'number' && typeof msg.y === 'number') {
            match.engine.spawnHumanAt(pid, msg.x, msg.y);
          }
          break;
        }
        case 'game:attack': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          if (
            match?.engine &&
            pid &&
            typeof msg.targetX === 'number' &&
            typeof msg.targetY === 'number' &&
            typeof msg.ratio === 'number'
          ) {
            match.engine.launchAttack(pid, msg.targetX, msg.targetY, msg.ratio);
          }
          break;
        }
        case 'game:build': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          if (
            match?.engine &&
            pid &&
            typeof msg.x === 'number' &&
            typeof msg.y === 'number' &&
            typeof msg.item === 'string'
          ) {
            match.engine.buildOrLaunch(pid, msg.item, msg.x, msg.y);
          }
          break;
        }
        case 'game:upgrade_structure': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          if (match?.engine && pid && typeof msg.structureId === 'number') {
            match.engine.upgradeStructure(pid, msg.structureId);
          }
          break;
        }
        case 'game:upgrade_structures': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          const types = ['city', 'factory', 'port', 'defense', 'sam', 'silo', 'artillery', 'airport'];
          if (
            match?.engine && pid && types.includes(msg.structureType) &&
            typeof msg.targetLevel === 'number' && Number.isFinite(msg.targetLevel)
          ) {
            match.engine.upgradeStructuresToLevel(pid, msg.structureType, msg.targetLevel);
          }
          break;
        }
        case 'game:spread_structures': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          const types = ['city', 'factory', 'port', 'defense', 'sam', 'silo', 'artillery', 'airport'];
          if (match?.engine && pid && types.includes(msg.structureType)) {
            match.engine.spreadStructures(pid, msg.structureType);
          }
          break;
        }
        case 'game:ally': {
          if (!client.accountId || !client.matchCode) break;
          const match = matches.get(client.matchCode);
          const pid = match?.playerMap.get(clientId);
          if (match?.engine && pid && typeof msg.targetPlayerId === 'number') {
            match.engine.toggleAlly(pid, msg.targetPlayerId);
          }
          break;
        }
        case 'admin:action': {
          if (!client.accountId || !client.matchCode) break;
          const acct = accountsById.get(client.accountId);
          if (!acct || !acct.isAdmin) break;
          const match = matches.get(client.matchCode);
          if (!match || !match.engine) break;
          if (msg.config) {
            Object.assign(match.config, msg.config);
            match.engine.config = { ...match.config };
          }
          broadcastMatchLobby(match.matchCode);
          break;
        }
      }
    });

    ws.on('close', () => {
      leaveParty(clientId);
      leaveMatch(clientId);
      clients.delete(clientId);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true'
          ? false
          : { port: Number(process.env.VITE_HMR_PORT) || PORT + 1 },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

<<<<<<< HEAD
  server.on('close', () => { if (pool) void pool.end(); });

  server.listen(PORT, HOST, () => {
    console.log(`OpenFront World server running on http://${HOST}:${PORT}`);
=======
  server.on('close', () => { void pool.end(); });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenFront World server running on http://0.0.0.0:${PORT}`);
>>>>>>> 579ac6bfabed47dac9f22f43c745841a5275764e
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
