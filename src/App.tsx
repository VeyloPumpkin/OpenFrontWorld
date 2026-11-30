import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { GameHUD } from './components/GameHUD';
import { MainMenu } from './components/MainMenu';
import { WorldCanvas } from './components/WorldCanvas';
import { HumanSeed, OpenFrontEngine } from './shared/gameEngine';
import {
  ArmoryItemId,
  BUILD_CATALOG,
  BuildOrWeaponKey,
  CombatPreview,
  DailyChallenge,
  GameConfig,
  GameSnapshot,
  MatchLobbyInfo,
  PLAYER_COLOR_PALETTE,
  PartyState,
  PlayerEntity,
  ServerWsMessage,
  StructureType,
  UserAccountProfile,
} from './shared/types';
import { DecodedWorldMap, decodeWorldMapBinary } from './shared/worldBinary';
import { MAP_HEIGHT, MAP_WIDTH } from './shared/worldCatalog';

const StableMainMenu = memo(MainMenu);

const DEFAULT_CHALLENGES: DailyChallenge[] = [
  { id: 'c1', title: 'Play 2 matches', progress: 0, target: 2, rewardPlutonium: 1600, claimed: false },
  { id: 'c2', title: 'Hold 25% of the world', progress: 0, target: 25, rewardPlutonium: 2500, claimed: false },
  { id: 'c3', title: 'Annex 5 states or tribes', progress: 0, target: 5, rewardPlutonium: 2000, claimed: false },
];

function readSavedSoundVolume(): number {
  try {
    const saved = window.localStorage.getItem('openfront.sound-volume');
    if (saved !== null) {
      const volume = Number(saved);
      if (Number.isFinite(volume)) return Math.max(0, Math.min(1, volume));
    }
  } catch {
    // Audio settings still work for this session when storage is unavailable.
  }
  return soundEngine.getVolume();
}

export default function App() {
  const [worldMap, setWorldMap] = useState<DecodedWorldMap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Account & Session Auth (Bearer token held strictly in React memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccountProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [playerColor, setPlayerColor] = useState<string>(PLAYER_COLOR_PALETTE[0]);
  const [plutonium, setPlutonium] = useState<number>(5000);
  const [unlockedColors, setUnlockedColors] = useState<string[]>([]);
  const [unlockedItems, setUnlockedItems] = useState<ArmoryItemId[]>([]);
  const [shopBusy, setShopBusy] = useState(false);
  const [shopError, setShopError] = useState<string | null>(null);
  const [challenges, setChallenges] = useState<DailyChallenge[]>(DEFAULT_CHALLENGES);

  // Audio & UI state
  const [muted, setMuted] = useState(false);
  const [soundVolume, setSoundVolume] = useState(readSavedSoundVolume);
  const [mode, setMode] = useState<'menu' | 'solo' | 'multiplayer'>('menu');
  const [attackRatio, setAttackRatio] = useState(0.25);
  const [activeBuildTool, setActiveBuildTool] = useState<BuildOrWeaponKey | null>(null);
  const [zoomSignal, setZoomSignal] = useState<{ action: 'in' | 'out' | 'fit'; nonce: number } | null>(null);

  // Canvas shared refs
  const ownerGridRef = useRef<Uint16Array | null>(null);
  const dirtyPixelsRef = useRef<number[]>([]);
  const [fullRedrawSignal, setFullRedrawSignal] = useState(0);

  // Active Game Snapshot
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<number>(1);
  const [hoverPreview, setHoverPreview] = useState<CombatPreview | null>(null);
  const [hoverEntity, setHoverEntity] = useState<PlayerEntity | null>(null);
  const lastHoverWorldRef = useRef<{ x: number; y: number } | null>(null);

  // Solo Engine Ref
  const soloEngineRef = useRef<OpenFrontEngine | null>(null);
  const soloConfigRef = useRef<GameConfig | null>(null);
  const soloSeedRef = useRef<HumanSeed | null>(null);
  const menuPreviewEngineRef = useRef<OpenFrontEngine | null>(null);

  // WebSocket & Party/Private Match State
  const wsRef = useRef<WebSocket | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [myClientId, setMyClientId] = useState<string>('');
  const [party, setParty] = useState<PartyState | null>(null);
  const [matchLobby, setMatchLobby] = useState<MatchLobbyInfo | null>(null);

  const authTokenRef = useRef(authToken);
  authTokenRef.current = authToken;
  const accountRef = useRef(account);
  accountRef.current = account;
  const myPlayerIdRef = useRef(myPlayerId);
  myPlayerIdRef.current = myPlayerId;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const matchEndPaidRef = useRef(false);

  useEffect(() => {
    soundEngine.setVolume(soundVolume);
    try {
      window.localStorage.setItem('openfront.sound-volume', String(soundVolume));
    } catch {
      // Keep the selected volume in memory if storage is unavailable.
    }
  }, [soundVolume]);

  const applyAuthenticatedSession = useCallback((token: string, acct: UserAccountProfile) => {
    setAuthToken(token);
    setAccount(acct);
    setAuthError(null);
    setPlayerColor(acct.color);
    setPlutonium(acct.plutonium);
    setUnlockedColors(acct.unlockedColors);
    setUnlockedItems(acct.unlockedItems || []);
    setChallenges(acct.challenges.length > 0 ? acct.challenges : DEFAULT_CHALLENGES);

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'hello', token }));
      const params = new URLSearchParams(window.location.search);
      const partyCode = params.get('party');
      const matchCode = params.get('match');
      if (partyCode) {
        wsRef.current.send(JSON.stringify({ type: 'party:join', partyCode }));
      } else if (matchCode) {
        wsRef.current.send(JSON.stringify({ type: 'match:join', matchCode }));
      }
    }
  }, []);

  const handleRegister = useCallback(
    async (username: string, password: string, color: string, ownerSetupKey: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, color, ownerSetupKey }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Could not create account.');
          return;
        }
        applyAuthenticatedSession(data.token, data.account);
      } catch {
        setAuthError('Network error creating account.');
      } finally {
        setAuthLoading(false);
      }
    },
    [applyAuthenticatedSession]
  );

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.error || 'Invalid username or password.');
          return;
        }
        applyAuthenticatedSession(data.token, data.account);
      } catch {
        setAuthError('Network error signing in.');
      } finally {
        setAuthLoading(false);
      }
    },
    [applyAuthenticatedSession]
  );

  const handleLogout = useCallback(() => {
    setAuthToken(null);
    setAccount(null);
    setAuthError(null);
    setParty(null);
    setMatchLobby(null);
    setChallenges(DEFAULT_CHALLENGES);
    setPlutonium(5000);
    setUnlockedColors([]);
    setUnlockedItems([]);
    setShopError(null);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'party:leave' }));
      wsRef.current.send(JSON.stringify({ type: 'match:leave' }));
      wsRef.current.send(JSON.stringify({ type: 'hello', token: '' }));
    }
  }, []);

  const awardMatchPlutonium = useCallback(async (amount: number) => {
    const token = authTokenRef.current;
    if (!token || amount <= 0) return;
    try {
      const res = await fetch('/api/account/match-payout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.account) {
        setAccount(data.account);
        setPlutonium(data.account.plutonium);
      }
    } catch {
      // ignore transient network errors during match payouts
    }
  }, []);

  const handleUnlockItem = useCallback(async (itemId: ArmoryItemId) => {
    const token = authTokenRef.current;
    if (!token) return;
    setShopBusy(true);
    setShopError(null);
    try {
      const res = await fetch('/api/shop/unlock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ itemId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setShopError(data.error || 'Could not unlock Armory item.');
        return;
      }
      if (data.account) {
        setAccount(data.account);
        setPlutonium(data.account.plutonium);
        setUnlockedItems(data.account.unlockedItems || []);
      }
    } catch {
      setShopError('Network error unlocking Armory item.');
    } finally {
      setShopBusy(false);
    }
  }, []);

  const handleBuyColor = useCallback(async (colorHex: string) => {
    const token = authTokenRef.current;
    if (!token) return;
    setShopBusy(true);
    setShopError(null);
    try {
      const res = await fetch('/api/shop/unlock-color', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ colorHex }),
      });
      const data = await res.json();
      if (!res.ok) {
        setShopError(data.error || 'Could not unlock color.');
        return;
      }
      if (data.account) {
        setAccount(data.account);
        setPlutonium(data.account.plutonium);
        setUnlockedColors(data.account.unlockedColors || []);
        setPlayerColor(data.account.color);
      }
    } catch {
      setShopError('Network error unlocking color.');
    } finally {
      setShopBusy(false);
    }
  }, []);

  const handleClaimChallenge = useCallback(
    async (challengeId: string) => {
      const token = authTokenRef.current;
      if (!token) return;
      try {
        await fetch('/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ color: playerColor, challenges }),
        });
        const res = await fetch('/api/challenges/claim', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ challengeId }),
        });
        const data = await res.json();
        if (res.ok && data.account) {
          setAccount(data.account);
          setPlutonium(data.account.plutonium);
          setChallenges(data.account.challenges);
        }
      } catch {
        // ignore network errors
      }
    },
    [playerColor, challenges]
  );

  // Sync color and challenge progress changes to WebSocket and server profile
  useEffect(() => {
    if (!authToken || !account) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'profile:update', color: playerColor }));
    }
    const timer = window.setTimeout(() => {
      fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          color: playerColor,
          challenges,
        }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [authToken, account, playerColor, challenges]);

  // Load world-map.bin on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/world-map.bin')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (cancelled) return;
        const decoded = decodeWorldMapBinary(new Uint8Array(buf));
        setWorldMap(decoded);

        // Initialize background menu preview map with real states + tribes
        const preview = new OpenFrontEngine(
          decoded,
          {
            winPercentage: 80,
            speedMultiplier: 1,
            spawnRealStates: true,
            spawnTribes: true,
            infiniteTroops: false,
            isPrivate: false,
          },
          []
        );
        preview.phase = 'playing';
        for (let i = 0; i < 90; i++) preview.step(0.2);
        menuPreviewEngineRef.current = preview;
        ownerGridRef.current = preview.ownerGrid;
        setSnapshot(preview.getSnapshot());
        setFullRedrawSignal((n) => n + 1);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || 'Failed to load world map');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Process engine audio, challenge updates, and Plutonium match earnings
  const handleEngineEvents = useCallback(
    (events: { kind: string; actorId: number }[], snap: GameSnapshot, pid: number) => {
      let earned = 0;
      for (const ev of events) {
        if (ev.actorId === pid) {
          if (ev.kind === 'expand') soundEngine.playExpand(Math.min(10, Math.floor(snap.tick / 40)));
          if (ev.kind === 'clash') soundEngine.playClash();
          if (ev.kind === 'annex') {
            soundEngine.playAnnex();
            earned += 250;
            setChallenges((prev) =>
              prev.map((c) => (c.id === 'c3' ? { ...c, progress: c.progress + 1 } : c))
            );
          }
          if (ev.kind === 'build') soundEngine.playBuild();
        }
        if (ev.kind === 'nuke') soundEngine.playNuke();
        if (ev.kind === 'victory') soundEngine.playVictory();
      }

      if (snap.phase === 'ended' && !matchEndPaidRef.current) {
        matchEndPaidRef.current = true;
        earned += snap.winnerId === pid ? 1500 : 350;
      }

      if (earned > 0) {
        void awardMatchPlutonium(earned);
      }

      const me = snap.players.find((p) => p.id === pid);
      if (me) {
        setChallenges((prev) =>
          prev.map((c) =>
            c.id === 'c2' ? { ...c, progress: Math.max(c.progress, Math.floor(me.pctOfWorld)) } : c
          )
        );
      }
    },
    [awardMatchPlutonium]
  );

  // WebSocket Connection for Parties & Private Matches
  useEffect(() => {
    let ws: WebSocket;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setWsError(null);
        const token = authTokenRef.current || '';
        ws.send(JSON.stringify({ type: 'hello', token }));

        if (token) {
          const params = new URLSearchParams(window.location.search);
          const partyCode = params.get('party');
          const matchCode = params.get('match');
          if (partyCode) {
            ws.send(JSON.stringify({ type: 'party:join', partyCode }));
          } else if (matchCode) {
            ws.send(JSON.stringify({ type: 'match:join', matchCode }));
          }
        }
      };

      ws.onmessage = (ev) => {
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          setMyClientId(msg.clientId);
        } else if (msg.type === 'error') {
          setWsError(msg.message);
          setTimeout(() => setWsError(null), 4000);
        } else if (msg.type === 'party:state') {
          setParty(msg.party);
        } else if (msg.type === 'match:lobby') {
          setMatchLobby(msg.lobby);
        } else if (msg.type === 'game:init') {
          // Decode ownerGrid RLE
          const grid = new Uint16Array(MAP_WIDTH * MAP_HEIGHT);
          let cursor = 0;
          const rle = msg.ownerGridRle;
          for (let i = 0; i < rle.length; i += 2) {
            const val = rle[i];
            const cnt = rle[i + 1];
            if (val !== 0) grid.fill(val, cursor, cursor + cnt);
            cursor += cnt;
          }
          ownerGridRef.current = grid;
          dirtyPixelsRef.current = [];
          matchEndPaidRef.current = false;
          setMyPlayerId(msg.myPlayerId);
          setSnapshot(msg.snapshot);
          setMode('multiplayer');
          setActiveBuildTool(null);
          setFullRedrawSignal((n) => n + 1);
          setZoomSignal({ action: 'fit', nonce: Date.now() });
          setChallenges((prev) =>
            prev.map((c) => (c.id === 'c1' ? { ...c, progress: c.progress + 1 } : c))
          );
        } else if (msg.type === 'game:tick') {
          const grid = ownerGridRef.current;
          if (grid && msg.pixelDiffs.length > 0) {
            for (let i = 0; i < msg.pixelDiffs.length; i += 2) {
              grid[msg.pixelDiffs[i]] = msg.pixelDiffs[i + 1];
            }
            dirtyPixelsRef.current.push(...msg.pixelDiffs);
          }
          setSnapshot(msg.snapshot);
          handleEngineEvents(msg.events, msg.snapshot, myPlayerIdRef.current);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [handleEngineEvents]);

  // Local Solo Simulation Loop (20 Hz for fluid border expansion)
  useEffect(() => {
    if (mode !== 'solo') return;
    const interval = window.setInterval(() => {
      const eng = soloEngineRef.current;
      if (!eng) return;
      const res = eng.step(0.05);
      if (res.pixelDiffs.length > 0) {
        dirtyPixelsRef.current.push(...res.pixelDiffs);
      }
      setSnapshot(res.snapshot);
      handleEngineEvents(res.events, res.snapshot, myPlayerIdRef.current);
    }, 50);
    return () => clearInterval(interval);
  }, [mode, handleEngineEvents]);

  // Menu Background Gentle Ambient Preview
  useEffect(() => {
    if (mode !== 'menu') return;
    const interval = window.setInterval(() => {
      const eng = menuPreviewEngineRef.current;
      if (!eng) return;
      const res = eng.step(0.12);
      if (res.pixelDiffs.length > 0) {
        dirtyPixelsRef.current.push(...res.pixelDiffs);
      }
      setSnapshot(res.snapshot);
    }, 280);
    return () => clearInterval(interval);
  }, [mode]);

  // Keyboard shortcuts (1-0, E for Airport, Escape to cancel)
  useEffect(() => {
    if (mode === 'menu') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        setActiveBuildTool(null);
        return;
      }
      const keyUpper = e.key.toUpperCase();
      const match = BUILD_CATALOG.find((b) => b.hotkey.toUpperCase() === keyUpper);
      if (match) {
        setActiveBuildTool((prev) => (prev === match.key ? null : match.key));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const launchSoloGame = useCallback(
    (config: GameConfig, seed: HumanSeed, countForAccount: boolean) => {
      if (!worldMap) return;
      soloConfigRef.current = config;
      soloSeedRef.current = seed;
      matchEndPaidRef.current = false;
      const eng = new OpenFrontEngine(worldMap, config, [seed]);
      soloEngineRef.current = eng;
      ownerGridRef.current = eng.ownerGrid;
      dirtyPixelsRef.current = [];
      setMyPlayerId(1);
      setSnapshot(eng.getSnapshot());
      setMode('solo');
      setActiveBuildTool(null);
      setFullRedrawSignal((n) => n + 1);
      setZoomSignal({ action: 'fit', nonce: Date.now() });
      if (countForAccount) {
        setChallenges((prev) =>
          prev.map((c) => (c.id === 'c1' ? { ...c, progress: c.progress + 1 } : c))
        );
      }
    },
    [worldMap]
  );

  const startSoloMatch = useCallback(
    (config: GameConfig) => {
      if (!account) return;
      launchSoloGame(config, {
        clientId: account.id,
        name: account.username,
        color: playerColor,
        unlockedItems: [...unlockedItems],
      }, true);
    },
    [account, playerColor, unlockedItems, launchSoloGame]
  );

  const startGuestMatch = useCallback(
    (username: string, config: GameConfig) => {
      launchSoloGame(config, {
        clientId: `guest-${crypto.randomUUID()}`,
        name: username,
        color: playerColor,
        unlockedItems: [],
      }, false);
    },
    [launchSoloGame, playerColor]
  );

  const replaySoloMatch = useCallback(() => {
    const seed = soloSeedRef.current;
    const config = soloConfigRef.current;
    if (!seed || !config) return;
    const isAccountGame = Boolean(accountRef.current && accountRef.current.id === seed.clientId);
    launchSoloGame(config, seed, isAccountGame);
  }, [launchSoloGame]
  );

  const handleTriggerInstantWeapon = useCallback(
    (itemKey: BuildOrWeaponKey) => {
      if (mode === 'solo' && soloEngineRef.current) {
        const ok = soloEngineRef.current.buildOrLaunch(myPlayerId, itemKey, 0, 0);
        if (ok) {
          soundEngine.playBuild();
          setSnapshot(soloEngineRef.current.getSnapshot());
        }
      } else if (mode === 'multiplayer' && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'game:build', item: itemKey, x: 0, y: 0 }));
        soundEngine.playBuild();
      }
    },
    [mode, myPlayerId]
  );

  const handleExitToMenu = useCallback(() => {
    soloEngineRef.current = null;
    if (mode === 'multiplayer' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'match:leave' }));
    }
    setMode('menu');
    setActiveBuildTool(null);
    setHoverPreview(null);
    if (menuPreviewEngineRef.current) {
      ownerGridRef.current = menuPreviewEngineRef.current.ownerGrid;
      setSnapshot(menuPreviewEngineRef.current.getSnapshot());
      setFullRedrawSignal((n) => n + 1);
    }
  }, [mode]);

  // Real-time hover battle outcome calculation
  const updateHoverInfo = useCallback(
    (wx: number, wy: number) => {
      lastHoverWorldRef.current = { x: wx, y: wy };
      if (modeRef.current === 'solo' && soloEngineRef.current && snapshot) {
        const eng = soloEngineRef.current;
        setHoverPreview(eng.computeCombatPreview(myPlayerId, wx, wy, attackRatio));
        setHoverEntity(eng.getOwnerAt(wx, wy));
      } else if (modeRef.current === 'multiplayer' && snapshot && ownerGridRef.current) {
        const ix = Math.max(0, Math.min(MAP_WIDTH - 1, Math.round(wx)));
        const iy = Math.max(0, Math.min(MAP_HEIGHT - 1, Math.round(wy)));
        const oid = ownerGridRef.current[iy * MAP_WIDTH + ix];
        const target = oid > 0 ? snapshot.players.find((p) => p.id === oid) || null : null;
        setHoverEntity(target);

        const me = snapshot.players.find((p) => p.id === myPlayerId);
        if (me && worldMap && worldMap.terrainGrid[iy * MAP_WIDTH + ix] !== 0 && oid !== myPlayerId) {
          const sendTroops = Math.floor(me.troops * attackRatio);
          if (target) {
            const def = Math.round(target.troops * (1 + target.defensePostCount * 0.25));
            const chance = Math.max(4, Math.min(98, Math.round((sendTroops / Math.max(1, sendTroops + def)) * 100)));
            setHoverPreview({
              targetId: target.id,
              targetName: target.name,
              targetIsTribe: target.isTribe,
              targetTroops: Math.round(target.troops),
              targetDefensePower: def,
              attackerSendTroops: sendTroops,
              estimatedWinChance: chance,
              isNaval: false,
            });
          } else {
            setHoverPreview({
              targetId: 0,
              targetName: 'Unclaimed Land',
              targetIsTribe: false,
              targetTroops: 0,
              targetDefensePower: 0,
              attackerSendTroops: sendTroops,
              estimatedWinChance: sendTroops > 20 ? 99 : 60,
              isNaval: false,
            });
          }
        } else {
          setHoverPreview(null);
        }
      }
    },
    [snapshot, myPlayerId, attackRatio, worldMap]
  );

  // Recalculate hover preview when attack ratio changes
  useEffect(() => {
    if (lastHoverWorldRef.current) {
      updateHoverInfo(lastHoverWorldRef.current.x, lastHoverWorldRef.current.y);
    }
  }, [attackRatio, updateHoverInfo]);

  const handleMapClick = useCallback(
    (wx: number, wy: number, button: number) => {
      if (mode === 'menu' || !snapshot) return;

      // Right-click cancels active build tool
      if (button === 2) {
        setActiveBuildTool(null);
        return;
      }

      if (snapshot.phase === 'spawning') {
        if (mode === 'solo' && soloEngineRef.current) {
          if (soloEngineRef.current.spawnHumanAt(myPlayerId, wx, wy)) {
            soundEngine.playBuild();
            dirtyPixelsRef.current = [];
            setSnapshot(soloEngineRef.current.getSnapshot());
            setFullRedrawSignal((n) => n + 1);
          }
        } else if (mode === 'multiplayer' && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'game:spawn', x: wx, y: wy }));
          soundEngine.playBuild();
        }
        return;
      }

      if (snapshot.phase !== 'playing') return;

      if (activeBuildTool) {
        if (mode === 'solo' && soloEngineRef.current) {
          const ok = soloEngineRef.current.buildOrLaunch(myPlayerId, activeBuildTool, wx, wy);
          if (ok) {
            soundEngine.playBuild();
            setSnapshot(soloEngineRef.current.getSnapshot());
          }
        } else if (mode === 'multiplayer' && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'game:build', item: activeBuildTool, x: wx, y: wy })
          );
          soundEngine.playBuild();
        }
        setActiveBuildTool(null);
        return;
      }

      // Launch Attack / Expansion
      if (mode === 'solo' && soloEngineRef.current) {
        const ok = soloEngineRef.current.launchAttack(myPlayerId, wx, wy, attackRatio);
        if (ok) {
          soundEngine.playAttack();
        }
      } else if (mode === 'multiplayer' && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'game:attack', targetX: wx, targetY: wy, ratio: attackRatio })
        );
        soundEngine.playAttack();
      }
    },
    [mode, snapshot, activeBuildTool, myPlayerId, attackRatio]
  );

  const handleAdminGrant = useCallback(
    async (
      username: string,
      plutonium: number,
      itemIds: ArmoryItemId[]
    ): Promise<{ ok: boolean; message: string }> => {
      const token = authTokenRef.current;
      if (!token) return { ok: false, message: 'Sign in as an admin to grant items.' };
      try {
        const res = await fetch('/api/admin/grant', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ username, plutonium, itemIds }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, message: data.error || 'Could not grant rewards.' };
        }
        if (data.account && accountRef.current?.id === data.account.id) {
          setAccount(data.account);
          setPlutonium(data.account.plutonium);
          setUnlockedItems(data.account.unlockedItems || []);
          setUnlockedColors(data.account.unlockedColors || []);
          setPlayerColor(data.account.color);
        }
        const parts: string[] = [];
        if (data.grantedPlutonium > 0) parts.push(`+${data.grantedPlutonium.toLocaleString()} Plutonium`);
        if (data.grantedItems?.length > 0) {
          parts.push(
            `${data.grantedItems.length} item${data.grantedItems.length === 1 ? '' : 's'}`
          );
        }
        return {
          ok: true,
          message: parts.length
            ? `Granted ${parts.join(' and ')} to ${data.username}.`
            : `No new rewards for ${data.username} (already owned).`,
        };
      } catch {
        return { ok: false, message: 'Network error granting rewards.' };
      }
    },
    []
  );

  const sendWs = useCallback((payload: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);
  const createParty = useCallback(() => sendWs({ type: 'party:create' }), [sendWs]);
  const joinParty = useCallback((partyCode: string) => sendWs({ type: 'party:join', partyCode }), [sendWs]);
  const leaveParty = useCallback(() => sendWs({ type: 'party:leave' }), [sendWs]);
  const togglePartyReady = useCallback((ready: boolean) => sendWs({ type: 'party:ready', ready }), [sendWs]);
  const createPrivateMatch = useCallback(
    (config: GameConfig, fromParty: boolean) => sendWs({ type: 'match:create', config, fromParty }),
    [sendWs]
  );
  const joinMatch = useCallback((matchCode: string) => sendWs({ type: 'match:join', matchCode }), [sendWs]);
  const leaveMatch = useCallback(() => sendWs({ type: 'match:leave' }), [sendWs]);
  const updateMatchConfig = useCallback(
    (config: Partial<GameConfig>) => sendWs({ type: 'match:update_config', config }),
    [sendWs]
  );
  const startPrivateMatch = useCallback(() => sendWs({ type: 'match:start' }), [sendWs]);

  const upgradeStructures = useCallback((structureType: StructureType, targetLevel: number) => {
    if (mode === 'solo' && soloEngineRef.current) {
      soloEngineRef.current.upgradeStructuresToLevel(myPlayerId, structureType, targetLevel);
      setSnapshot(soloEngineRef.current.getSnapshot());
      return;
    }
    sendWs({ type: 'game:upgrade_structures', structureType, targetLevel });
  }, [mode, myPlayerId, sendWs]);

  const spreadStructures = useCallback((structureType: StructureType) => {
    if (mode === 'solo' && soloEngineRef.current) {
      soloEngineRef.current.spreadStructures(myPlayerId, structureType);
      setSnapshot(soloEngineRef.current.getSnapshot());
      return;
    }
    sendWs({ type: 'game:spread_structures', structureType });
  }, [mode, myPlayerId, sendWs]);

  const myPlayer = snapshot?.players.find((p) => p.id === myPlayerId) || null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#14161a]">
      {loadError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14161a] text-rose-300 text-sm">
          Failed to load world map: {loadError}
        </div>
      )}

      {/* Full-viewport high-DPI 2064x1090 World Map Canvas */}
      <WorldCanvas
        worldMap={worldMap}
        ownerGridRef={ownerGridRef}
        dirtyPixelsRef={dirtyPixelsRef}
        fullRedrawSignal={fullRedrawSignal}
        snapshot={snapshot}
        myPlayerId={myPlayerId}
        activeBuildTool={activeBuildTool}
        isMainMenuBg={mode === 'menu'}
        zoomControlSignal={zoomSignal}
        onMapClick={handleMapClick}
        onMapHover={updateHoverInfo}
      />

      {/* Main Menu Overlay (Matching Screenshot 2) */}
      {mode === 'menu' && (
        <StableMainMenu
          worldMap={worldMap}
          account={account}
          authError={authError}
          authLoading={authLoading}
          onRegister={handleRegister}
          onLogin={handleLogin}
          onLogout={handleLogout}
          playerColor={playerColor}
          onChangePlayerColor={setPlayerColor}
          plutonium={plutonium}
          unlockedColors={unlockedColors}
          unlockedItems={unlockedItems}
          shopBusy={shopBusy}
          shopError={shopError}
          onUnlockItem={handleUnlockItem}
          onBuyColor={handleBuyColor}
          challenges={challenges}
          onClaimChallenge={handleClaimChallenge}
          party={party}
          matchLobby={matchLobby}
          myClientId={myClientId}
          wsConnected={wsConnected}
          wsError={wsError}
          muted={muted}
          soundVolume={soundVolume}
          onChangeSoundVolume={setSoundVolume}
          onToggleMute={toggleMute}
          onPlaySolo={startSoloMatch}
          onPlayGuest={startGuestMatch}
          onCreateParty={createParty}
          onJoinParty={joinParty}
          onLeaveParty={leaveParty}
          onTogglePartyReady={togglePartyReady}
          onCreatePrivateMatch={createPrivateMatch}
          onJoinMatch={joinMatch}
          onLeaveMatch={leaveMatch}
          onUpdateMatchConfig={updateMatchConfig}
          onStartPrivateMatch={startPrivateMatch}
        />
      )}

      {/* In-Game OpenFront HUD + Live Leaderboard (Matching Screenshot 1) */}
      {mode !== 'menu' && snapshot && (
        <GameHUD
          snapshot={snapshot}
          myPlayer={myPlayer}
          account={account}
          unlockedItems={unlockedItems}
          attackRatio={attackRatio}
          onSelectAttackRatio={setAttackRatio}
          activeBuildTool={activeBuildTool}
          onSelectBuildTool={setActiveBuildTool}
          onTriggerInstantWeapon={handleTriggerInstantWeapon}
          onAdminAction={(cfg) => {
            if (mode === 'solo' && soloEngineRef.current) {
              Object.assign(soloEngineRef.current.config, cfg);
            } else if (mode === 'multiplayer') {
              sendWs({ type: 'admin:action', config: cfg });
            }
          }}
          onAdminGrant={handleAdminGrant}
          hoverPreview={hoverPreview}
          hoverEntity={hoverEntity}
          muted={muted}
          onToggleMute={() => {
            const next = !muted;
            setMuted(next);
            soundEngine.setMuted(next);
          }}
          onZoomAction={(action) => setZoomSignal({ action, nonce: Date.now() })}
          onStartNow={() => {
            if (mode === 'solo' && soloEngineRef.current) {
              soloEngineRef.current.startNowIfSpawning();
              setSnapshot(soloEngineRef.current.getSnapshot());
              setFullRedrawSignal((n) => n + 1);
            }
          }}
          onToggleAlly={(targetPlayerId) => {
            if (mode === 'solo' && soloEngineRef.current) {
              soloEngineRef.current.toggleAlly(myPlayerId, targetPlayerId);
              setSnapshot(soloEngineRef.current.getSnapshot());
            } else if (mode === 'multiplayer') {
              sendWs({ type: 'game:ally', targetPlayerId });
            }
          }}
          onUpgradeStructures={upgradeStructures}
          onSpreadStructures={spreadStructures}
          onExitMatch={handleExitToMenu}
          onPlayAgain={mode === 'solo' && soloConfigRef.current ? replaySoloMatch : undefined}
        />
      )}
    </div>
  );
}
