import React, { useEffect, useRef, useState } from 'react';
import {
  Atom,
  Check,
  Copy,
  Crown,
  Gift,
  Lock,
  LogOut,
  Play,
  Settings,
  ShoppingBag,
  Sliders,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ArmoryItemId,
  DailyChallenge,
  GameConfig,
  MatchLobbyInfo,
  PLAYER_COLOR_PALETTE,
  PartyState,
  UserAccountProfile,
} from '../shared/types';
import { DecodedWorldMap } from '../shared/worldBinary';
import { MAP_HEIGHT, MAP_WIDTH } from '../shared/worldCatalog';
import { ArmoryShopModal } from './ArmoryShopModal';

interface MainMenuProps {
  worldMap: DecodedWorldMap | null;
  account: UserAccountProfile | null;
  authError: string | null;
  authLoading: boolean;
  onRegister: (username: string, password: string, color: string, ownerSetupKey: string) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  onLogout: () => void;
  playerColor: string;
  onChangePlayerColor: (color: string) => void;
  plutonium: number;
  unlockedColors: string[];
  unlockedItems: ArmoryItemId[];
  shopBusy: boolean;
  shopError: string | null;
  onUnlockItem: (itemId: ArmoryItemId) => Promise<void>;
  onBuyColor: (color: string) => Promise<void>;
  challenges: DailyChallenge[];
  onClaimChallenge: (id: string) => void;
  party: PartyState | null;
  matchLobby: MatchLobbyInfo | null;
  myClientId: string;
  wsConnected: boolean;
  wsError: string | null;
  muted: boolean;
  soundVolume: number;
  onChangeSoundVolume: (volume: number) => void;
  onToggleMute: () => void;
  onPlaySolo: (config: GameConfig) => void;
  onPlayGuest: (username: string, config: GameConfig) => void;
  onCreateParty: () => void;
  onJoinParty: (code: string) => void;
  onLeaveParty: () => void;
  onTogglePartyReady: (ready: boolean) => void;
  onCreatePrivateMatch: (config: GameConfig, fromParty: boolean) => void;
  onJoinMatch: (code: string) => void;
  onLeaveMatch: () => void;
  onUpdateMatchConfig: (config: Partial<GameConfig>) => void;
  onStartPrivateMatch: () => void;
}

type ActiveModal = 'none' | 'party' | 'invite' | 'private_setup' | 'shop' | 'rewards' | 'settings';

const DailyChallengeCountdown: React.FC = () => {
  const [countdown, setCountdown] = useState<string>(() => formatUtcCountdown());

  useEffect(() => {
    const timer = window.setInterval(() => setCountdown(formatUtcCountdown()), 1000);
    return () => clearInterval(timer);
  }, []);

  return <span className="text-[11px] font-mono-num font-bold text-slate-300">NEW IN {countdown}</span>;
};

function formatUtcCountdown(): string {
  const now = new Date();
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnight - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

const WorldMiniThumb: React.FC<{ worldMap: DecodedWorldMap | null }> = ({ worldMap }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 78;
    const h = 50;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0d151d';
    ctx.fillRect(0, 0, w, h);

    if (!worldMap) return;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const { terrainGrid } = worldMap;

    for (let py = 0; py < h; py++) {
      const sy = Math.min(MAP_HEIGHT - 1, Math.floor((py / h) * MAP_HEIGHT));
      const rowOffset = sy * MAP_WIDTH;
      for (let px = 0; px < w; px++) {
        const sx = Math.min(MAP_WIDTH - 1, Math.floor((px / w) * MAP_WIDTH));
        const terr = terrainGrid[rowOffset + sx];
        const i = (py * w + px) * 4;
        if (terr === 0) {
          data[i] = 14;
          data[i + 1] = 24;
          data[i + 2] = 34;
          data[i + 3] = 255;
        } else if (terr === 5) {
          data[i] = 188;
          data[i + 1] = 200;
          data[i + 2] = 192;
          data[i + 3] = 255;
        } else {
          data[i] = 152;
          data[i + 1] = 184;
          data[i + 2] = 104;
          data[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [worldMap]);

  return (
    <canvas
      ref={canvasRef}
      className="w-[78px] h-[50px] rounded-[4px] border border-white/15 shrink-0 block"
    />
  );
};

export const MainMenu: React.FC<MainMenuProps> = ({
  worldMap,
  account,
  authError,
  authLoading,
  onRegister,
  onLogin,
  onLogout,
  playerColor,
  onChangePlayerColor,
  plutonium,
  unlockedColors,
  unlockedItems,
  shopBusy,
  shopError,
  onUnlockItem,
  onBuyColor,
  challenges,
  onClaimChallenge,
  party,
  matchLobby,
  myClientId,
  wsConnected,
  wsError,
  muted,
  soundVolume,
  onChangeSoundVolume,
  onToggleMute,
  onPlaySolo,
  onPlayGuest,
  onCreateParty,
  onJoinParty,
  onLeaveParty,
  onTogglePartyReady,
  onCreatePrivateMatch,
  onJoinMatch,
  onLeaveMatch,
  onUpdateMatchConfig,
  onStartPrivateMatch,
}) => {
  const [modal, setModal] = useState<ActiveModal>('none');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Account creation / sign-in state
  const [authTab, setAuthTab] = useState<'register' | 'login'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [ownerSetupKey, setOwnerSetupKey] = useState('');
  const [authLocalError, setAuthLocalError] = useState<string | null>(null);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [guestUsername, setGuestUsername] = useState('Commander');
  const [guestError, setGuestError] = useState<string | null>(null);

  // Solo / Host config state (Win percentage strictly 75%..99%)
  const [winPct, setWinPct] = useState<number>(80);
  const [speedMult, setSpeedMult] = useState<1 | 1.5 | 2>(1);
  const [spawnRealStates, setSpawnRealStates] = useState<boolean>(true);
  const [spawnTribes, setSpawnTribes] = useState<boolean>(true);
  const [infiniteTroops, setInfiniteTroops] = useState<boolean>(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLocalError(null);
    const uname = authUsername.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(uname)) {
      setAuthLocalError('Username must be 3–20 characters (letters, numbers, or underscores).');
      return;
    }
    if (authPassword.length < 6) {
      setAuthLocalError('Password must be at least 6 characters.');
      return;
    }
    if (authTab === 'register') {
      if (authPassword !== authConfirmPassword) {
        setAuthLocalError('Passwords do not match.');
        return;
      }
      await onRegister(uname, authPassword, playerColor, ownerSetupKey);
    } else {
      await onLogin(uname, authPassword);
    }
  };

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const username = guestUsername.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      setGuestError('Use 3–20 letters, numbers, or underscores.');
      return;
    }
    setGuestError(null);
    onPlayGuest(username, buildConfig(false));
  };

  useEffect(() => {
    if (!account && modal !== 'none' && modal !== 'settings') {
      setModal('none');
    }
  }, [account, modal]);

  const isPartyHost = party ? party.hostId === myClientId : false;
  const isMatchHost = matchLobby ? matchLobby.hostId === myClientId : false;
  const myPartyMember = party?.members.find((m) => m.clientId === myClientId);

  const buildConfig = (isPrivate: boolean): GameConfig => ({
    winPercentage: Math.max(75, Math.min(99, winPct)),
    speedMultiplier: speedMult,
    spawnRealStates,
    spawnTribes,
    infiniteTroops,
    isPrivate,
  });

  const copyInvite = (type: 'party' | 'match', code: string) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('party');
    url.searchParams.delete('match');
    url.searchParams.set(type, code);
    navigator.clipboard.writeText(url.toString()).catch(() => {});
    setCopiedText(code);
    setTimeout(() => setCopiedText(null), 2200);
  };

  const handleJoinCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    if (code.startsWith('PTY-')) {
      onJoinParty(code);
      setModal('party');
    } else if (code.startsWith('OF-')) {
      onJoinMatch(code);
    } else {
      onJoinParty(`PTY-${code}`);
    }
    setJoinCodeInput('');
  };

  const allAvailableColors = Array.from(new Set([...PLAYER_COLOR_PALETTE.slice(0, 8), ...unlockedColors]));

  return (
    <div className="menu-shell fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
      {/* Top Row: Left Daily Challenges + Center Main Panel */}
      <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between gap-5 flex-1 min-h-0">
        {/* Top-Left Column: Daily Challenges (Matching Screenshot 2) + Active Party Box */}
        <div className="w-full max-w-[300px] flex flex-col gap-3 shrink-0 pointer-events-auto">
          <div className="rounded-lg border border-white/15 bg-[#1b1f26]/92 p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)] backdrop-blur-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[13px] font-extrabold tracking-wider text-white uppercase">
                DAILY CHALLENGES
              </span>
              <DailyChallengeCountdown />
            </div>

            <div className="space-y-2">
              {challenges.map((ch) => {
                const pct = Math.min(100, (ch.progress / ch.target) * 100);
                const done = ch.progress >= ch.target;
                return (
                  <div
                    key={ch.id}
                    className="rounded-[5px] border border-white/8 bg-[#12151b]/95 px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-slate-100 truncate">{ch.title}</span>
                      {done && !ch.claimed ? (
                        <button
                          onClick={() => onClaimChallenge(ch.id)}
                          className="rounded-[4px] bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400 shrink-0"
                        >
                          CLAIM +{ch.rewardPlutonium.toLocaleString()}
                        </button>
                      ) : done ? (
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <span className="text-[11px] font-mono-num font-bold text-sky-300 shrink-0 flex items-center gap-1">
                          <Atom className="w-3.5 h-3.5 text-sky-400" />
                          {ch.rewardPlutonium.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <div className="flex-1 h-[4px] rounded-full bg-slate-700/80 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono-num font-bold text-slate-300">
                        {Math.min(ch.progress, ch.target)}/{ch.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Party Card if in a Party */}
          {party && (
            <div className="rounded-lg border border-sky-400/35 bg-[#191d25]/94 p-3.5 shadow-xl backdrop-blur-md">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Party · {party.partyCode}
                  </span>
                </div>
                <button
                  onClick={() => copyInvite('party', party.partyCode)}
                  className="text-[11px] font-bold text-sky-300 hover:text-sky-200 flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  {copiedText === party.partyCode ? 'Copied!' : 'Invite'}
                </button>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {party.members.map((m) => (
                  <div
                    key={m.clientId}
                    className="flex items-center justify-between rounded bg-black/35 px-2.5 py-1 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: m.color }}
                      />
                      <span className="text-slate-100 font-medium truncate">{m.name}</span>
                      {m.isHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                    </div>
                    <span
                      className={`text-[10px] font-bold ${
                        m.ready ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {m.ready ? 'READY' : 'WAITING'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Center Main Menu Card (Matching Screenshot 2 Center Panel, NO Public Matches!) */}
        <div className="menu-panel w-full max-w-[540px] my-auto rounded-[10px] border border-white/15 bg-[#181c23]/94 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.68)] backdrop-blur-md pointer-events-auto">
          {wsError && (
            <div className="mb-3 rounded-[5px] border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {wsError}
            </div>
          )}

          {/* Guest play is the quick path; accounts are optional for solo games. */}
          {!account ? (
            <div>
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Play className="w-4 h-4 fill-current text-emerald-400" />
                  <span className="font-display text-base font-extrabold tracking-wide text-white uppercase">
                    Ready to Play
                  </span>
                </div>
                <span className="text-[11px] font-bold text-slate-400 uppercase">
                  World 2064×1090
                </span>
              </div>

              <form onSubmit={handleGuestSubmit} className="space-y-3">
                <div>
                  <label htmlFor="guest-username" className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                    Choose a username
                  </label>
                  <input
                    id="guest-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={20}
                    autoComplete="nickname"
                    value={guestUsername}
                    onChange={(e) => {
                      setGuestUsername(e.target.value);
                      setGuestError(null);
                    }}
                    placeholder="3–20 letters, numbers, or _"
                    className="w-full rounded-[5px] border border-white/15 bg-[#101318] px-3 py-3 text-base font-semibold text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                  {guestError && <p className="mt-1 text-xs text-rose-300">{guestError}</p>}
                  <p className="mt-1.5 text-[11px] text-slate-400">No password or account needed. Guest games are solo and progress is not saved.</p>
                </div>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-[6px] border border-emerald-400/70 bg-emerald-700/70 py-3 text-sm font-extrabold tracking-wider text-white transition hover:bg-emerald-600/80"
                >
                  <Play className="h-4 w-4 fill-current" /> Play as Guest
                </button>
              </form>

              <button
                type="button"
                onClick={() => setShowAccountForm((visible) => !visible)}
                className="mt-3 w-full rounded-[5px] border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-slate-400 transition hover:border-white/20 hover:text-slate-200"
                aria-expanded={showAccountForm}
              >
                {showAccountForm ? 'Hide account options' : 'Have an account? Sign in · Create account'}
              </button>

              {showAccountForm && <div className="mt-4 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span className="font-display text-base font-extrabold tracking-wide text-white uppercase">
                    Saved Account
                  </span>
                </div>
                <span className="text-[11px] font-bold text-slate-400 uppercase">
                  Optional
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-[6px] bg-[#11141a] p-1 border border-white/10 mb-4">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setAuthLocalError(null);
                  }}
                  className={`rounded-[4px] py-2 text-xs font-extrabold tracking-wider uppercase transition-colors ${
                    authTab === 'register'
                      ? 'bg-[#665b1e] text-white border border-[#968632]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthLocalError(null);
                  }}
                  className={`rounded-[4px] py-2 text-xs font-extrabold tracking-wider uppercase transition-colors ${
                    authTab === 'login'
                      ? 'bg-[#142c21] text-emerald-300 border border-emerald-500/70'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
              </div>

              {(authLocalError || authError) && (
                <div className="mb-3 rounded-[5px] border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {authLocalError || authError}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-300 mb-1">
                    Username (unique account ID)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    autoComplete="username"
                    value={authUsername}
                    onChange={(e) => setAuthUsername(e.target.value)}
                    placeholder="3–20 chars (letters, numbers, _)"
                    className="w-full rounded-[5px] border border-white/15 bg-[#101318] px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    maxLength={72}
                    autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-[5px] border border-white/15 bg-[#101318] px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {authTab === 'register' && authUsername.trim().toLowerCase() === 'pumpkin' && (
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-amber-300 mb-1">
                      Owner Setup Key (Pumpkin only)
                    </label>
                    <input
                      type="password"
                      value={ownerSetupKey}
                      onChange={(e) => setOwnerSetupKey(e.target.value)}
                      autoComplete="off"
                      placeholder="Paste the new key from your hosting settings"
                      className="w-full rounded-[5px] border border-amber-400/30 bg-[#101318] px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">This key is checked once to claim the single owner account. Never share it.</p>
                  </div>
                )}

                {authTab === 'register' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-300 mb-1">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        maxLength={72}
                        autoComplete="new-password"
                        value={authConfirmPassword}
                        onChange={(e) => setAuthConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-[5px] border border-white/15 bg-[#101318] px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-[5px] border border-white/10 bg-[#101318] px-3 py-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        Empire Color
                      </span>
                      <div className="flex items-center gap-1.5">
                        {PLAYER_COLOR_PALETTE.slice(0, 6).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onChangePlayerColor(c)}
                            className={`w-5 h-5 rounded-[3px] transition-transform ${
                              playerColor === c
                                ? 'ring-2 ring-white scale-110'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c }}
                            title="Select Empire Color"
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className={`w-full rounded-[6px] py-3 text-sm font-extrabold tracking-wider uppercase text-white transition-colors ${
                    authTab === 'register'
                      ? 'bg-[#665b1e] hover:bg-[#776a24] border border-[#968632]'
                      : 'bg-[#142c21] hover:bg-[#1a3b2c] border border-emerald-500/75 text-emerald-200'
                  } disabled:opacity-60`}
                >
                  {authLoading
                    ? 'VERIFYING...'
                    : authTab === 'register'
                    ? 'CREATE ACCOUNT & ENTER'
                    : 'SIGN IN & ENTER'}
                </button>
              </form>
              </div>}
            </div>
          ) : matchLobby ? (
            <div>
              <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Private Match Lobby
                  </div>
                  <div className="text-lg font-extrabold text-white flex items-center gap-2 mt-0.5">
                    <span>Room {matchLobby.matchCode}</span>
                    <button
                      onClick={() => copyInvite('match', matchLobby.matchCode)}
                      className="rounded-[4px] bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedText === matchLobby.matchCode ? 'Copied Link!' : 'Copy Invite'}
                    </button>
                  </div>
                </div>
                <button
                  onClick={onLeaveMatch}
                  className="rounded-[5px] border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Leave
                </button>
              </div>

              {/* Host Controls: Win Percentage 75% to 99% */}
              <div className="rounded-[6px] border border-white/10 bg-[#12151b] p-3.5 mb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    Territory Needed to Win
                  </span>
                  <span className="font-mono-num text-sm font-extrabold text-amber-300">
                    {matchLobby.config.winPercentage}%
                  </span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={99}
                  step={1}
                  disabled={!isMatchHost}
                  value={matchLobby.config.winPercentage}
                  onChange={(e) =>
                    onUpdateMatchConfig({ winPercentage: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400 cursor-pointer disabled:opacity-60"
                />
                <div className="flex justify-between text-[10px] font-mono-num text-slate-500">
                  <span>75%</span>
                  <span>85%</span>
                  <span>99%</span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/8 text-xs">
                  <span className="text-slate-300 font-medium">Game Speed</span>
                  <div className="flex gap-1">
                    {([1, 1.5, 2] as const).map((sp) => (
                      <button
                        key={sp}
                        disabled={!isMatchHost}
                        onClick={() => onUpdateMatchConfig({ speedMultiplier: sp })}
                        className={`px-2.5 py-1 rounded-[4px] font-mono-num font-bold ${
                          matchLobby.config.speedMultiplier === sp
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        } disabled:opacity-60`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Players in Match Lobby */}
              <div className="mb-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Commanders ({matchLobby.members.length}) · 232 Real States · 130 Tribes
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {matchLobby.members.map((m) => (
                    <div
                      key={m.clientId}
                      className="flex items-center justify-between rounded-[5px] bg-[#12151b] border border-white/8 px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-sm"
                          style={{ backgroundColor: m.color }}
                        />
                        <span className="font-semibold text-white">{m.name}</span>
                        {m.isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                      </div>
                      <span className="text-[11px] text-emerald-400 font-semibold">Joined</span>
                    </div>
                  ))}
                </div>
              </div>

              {isMatchHost ? (
                <button
                  onClick={onStartPrivateMatch}
                  className="w-full flex items-center justify-center gap-2 rounded-[6px] bg-[#665b1e] hover:bg-[#776a24] border border-[#968632] py-3.5 text-sm font-extrabold tracking-wider text-white transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>LAUNCH PRIVATE MATCH</span>
                </button>
              ) : (
                <div className="w-full rounded-[6px] border border-white/10 bg-black/30 py-3 text-center text-xs font-semibold text-slate-300">
                  Waiting for host to start the match...
                </div>
              )}
            </div>
          ) : (
            /* Authenticated Main Menu Center Panel */
            <div>
              {/* Top Bar: Authenticated Account Username + Color Swatches + Coins + Sign Out */}
              <div className="mb-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Signed-In Account
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-mono-num font-bold text-sky-300 flex items-center gap-1.5">
                      <Atom className="w-3.5 h-3.5 text-sky-400" />
                      {plutonium.toLocaleString()} PLUTONIUM
                    </span>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="text-[11px] font-bold text-slate-400 hover:text-rose-300 flex items-center gap-1 uppercase"
                    >
                      <LogOut className="w-3 h-3" />
                      Sign Out
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 rounded-[5px] border border-white/15 bg-[#101318] px-3 py-2">
                    <span
                      className="w-3 h-3 rounded-[2px] shrink-0"
                      style={{ backgroundColor: playerColor }}
                    />
                    <span className="text-sm font-extrabold text-white truncate">
                      {account.username}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 rounded-[5px] border border-white/12 bg-[#101318] p-1.5">
                    {allAvailableColors.slice(0, 6).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onChangePlayerColor(c)}
                        className={`w-5 h-5 rounded-[3px] transition-transform ${
                          playerColor === c
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c }}
                        title="Select Empire Color"
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* WORLD Mode Row Card (Matching Screenshot 2 map row layout) */}
              <div className="rounded-[6px] border border-white/12 bg-[#11141a]/95 p-3 mb-3.5">
                <div className="flex items-center justify-between gap-3.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <WorldMiniThumb worldMap={worldMap} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-[17px] font-extrabold tracking-wide text-white">
                          WORLD
                        </span>
                        <span className="rounded-[3px] bg-[#2a2614] border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#facc15] uppercase">
                          REAL WORLD
                        </span>
                      </div>
                      <div className="text-[11px] font-bold tracking-wide text-slate-400 uppercase mt-0.5 truncate">
                        232 STATES · 130 TRIBES · 2064×1090
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => onPlaySolo(buildConfig(false))}
                    className="rounded-[5px] bg-[#142c21] hover:bg-[#1a3b2c] border border-emerald-500/75 px-5 py-2.5 text-xs font-extrabold tracking-wider text-emerald-300 transition-colors whitespace-nowrap shrink-0 uppercase"
                  >
                    PLAY SOLO
                  </button>
                </div>

                {/* Quick Solo Win % & Speed Row */}
                <div className="mt-3 pt-2.5 border-t border-white/8 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap uppercase">
                      Win Goal
                    </span>
                    <input
                      type="range"
                      min={75}
                      max={99}
                      value={winPct}
                      onChange={(e) => setWinPct(Number(e.target.value))}
                      className="flex-1 accent-amber-400 cursor-pointer"
                    />
                    <span className="font-mono-num font-bold text-amber-300 w-9 text-right">
                      {winPct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {([1, 1.5, 2] as const).map((sp) => (
                      <button
                        key={sp}
                        onClick={() => setSpeedMult(sp)}
                        className={`px-2 py-0.5 rounded-[4px] font-mono-num text-[11px] font-bold ${
                          speedMult === sp
                            ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                            : 'bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Olive-Gold PLAY PRIVATE MATCH CTA (Exact match to Screenshot 2) */}
              <button
                onClick={() => setModal('private_setup')}
                className="w-full flex items-center justify-center gap-2.5 rounded-[6px] bg-[#665b1e] hover:bg-[#776a24] border border-[#968632] py-3.5 text-[15px] font-extrabold tracking-wider text-white shadow-lg transition-colors mb-3"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>PLAY PRIVATE MATCH</span>
              </button>

              {/* Join Friend's Party or Private Match Code */}
              <form onSubmit={handleJoinCodeSubmit} className="flex items-center gap-2 mb-3">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="Party or Private Match Code (PTY-XXXX / OF-XXXX)"
                  className="flex-1 rounded-[5px] border border-white/10 bg-[#11141a] px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-[5px] border border-white/15 bg-white/8 hover:bg-white/15 px-4 py-2 text-xs font-extrabold tracking-wider text-white transition-colors whitespace-nowrap uppercase"
                >
                  JOIN
                </button>
              </form>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setModal('settings')}
                  className="text-[11px] font-bold tracking-wider text-emerald-400 underline underline-offset-4 hover:text-emerald-300 uppercase"
                >
                  CONTROLS &amp; AUDIO
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Spacer so the world map shows cleanly like Screenshot 2 (NO Featured List!) */}
        <div className="hidden lg:block w-[260px] shrink-0" />
      </div>

      {/* Bottom Action Dock (Matching Screenshot 2, excluding Coming Soon / Inventory / Leaderboard) */}
      <div className="flex items-center justify-center gap-3 pt-2 pointer-events-auto">
        {account ? (
          <>
            <button
              onClick={() => setModal('party')}
              className="flex h-[84px] w-[112px] flex-col items-center justify-center rounded-[6px] border border-white/15 bg-[#1c2028]/95 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#252a34]"
            >
              <Users className="mb-2 h-5 w-5" />
              <span className="text-[11px] font-extrabold tracking-wider">PARTY</span>
            </button>

            <button
              onClick={() => setModal('invite')}
              className="flex h-[84px] w-[112px] flex-col items-center justify-center rounded-[6px] border border-white/15 bg-[#1c2028]/95 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#252a34]"
            >
              <UserPlus className="mb-2 h-5 w-5" />
              <span className="text-[11px] font-extrabold tracking-wider">INVITE</span>
            </button>

            <button
              onClick={() => setModal('shop')}
              className="flex h-[84px] w-[112px] flex-col items-center justify-center rounded-[6px] border border-emerald-400/45 bg-[#154f2f] text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#1a623b]"
            >
              <ShoppingBag className="mb-2 h-5 w-5" />
              <span className="text-[11px] font-extrabold tracking-wider">SHOP</span>
            </button>

            <button
              onClick={() => setModal('rewards')}
              className="flex h-[84px] w-[112px] flex-col items-center justify-center rounded-[6px] border border-white/15 bg-[#1c2028]/95 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#252a34]"
            >
              <Gift className="mb-2 h-5 w-5" />
              <span className="text-[11px] font-extrabold tracking-wider">REWARDS</span>
            </button>

            <button
              onClick={() => setModal('settings')}
              className="flex h-[84px] w-[112px] flex-col items-center justify-center rounded-[6px] border border-white/15 bg-[#1c2028]/95 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#252a34]"
            >
              <Settings className="mb-2 h-5 w-5" />
              <span className="text-[11px] font-extrabold tracking-wider">SETTINGS</span>
            </button>
          </>
        ) : (
          <button
            onClick={() => setModal('settings')}
            className="flex items-center gap-2 rounded-md border border-white/15 bg-[#1c2028]/95 px-4 py-2 text-xs font-bold tracking-wide text-slate-200 shadow-lg transition-colors hover:bg-[#252a34]"
          >
            <Settings className="h-4 w-4" />
            CONTROLS &amp; AUDIO
          </button>
        )}
      </div>

      {/* Full Armory Shop Modal */}
      {modal === 'shop' && account && (
        <ArmoryShopModal
          worldMap={worldMap}
          plutonium={plutonium}
          unlockedItems={unlockedItems}
          unlockedColors={unlockedColors}
          playerColor={playerColor}
          shopBusy={shopBusy}
          shopError={shopError}
          onUnlockItem={onUnlockItem}
          onUnlockColor={onBuyColor}
          onSelectColor={onChangePlayerColor}
          onClose={() => setModal('none')}
        />
      )}

      {/* Other Modals */}
      {modal !== 'none' && modal !== 'shop' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 pointer-events-auto">
          <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#191c23] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
                {modal === 'party' && <><Users className="w-4 h-4 text-sky-400" /> Party Lobby</>}
                {modal === 'invite' && <><UserPlus className="w-4 h-4 text-emerald-400" /> Invite Friends</>}
                {modal === 'private_setup' && <><Sliders className="w-4 h-4 text-amber-400" /> Host Private Match</>}
                {modal === 'rewards' && <><Gift className="w-4 h-4 text-amber-400" /> Challenge Rewards</>}
                {modal === 'settings' && <><Settings className="w-4 h-4 text-slate-300" /> Audio & Controls</>}
              </h3>
              <button
                onClick={() => setModal('none')}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* PARTY MODAL */}
            {modal === 'party' && (
              <div className="space-y-4">
                {!wsConnected && (
                  <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2.5">
                    Connecting to multiplayer server...
                  </div>
                )}

                {!party ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-300">
                      Create a Party to group up with friends, share an invite link, and launch private world matches together.
                    </p>
                    <button
                      onClick={onCreateParty}
                      className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 py-2.5 text-xs font-extrabold text-white transition-colors"
                    >
                      Create New Party
                    </button>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (joinCodeInput.trim()) onJoinParty(joinCodeInput.trim().toUpperCase());
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value)}
                        placeholder="Enter Party Code (PTY-XXXX)"
                        className="flex-1 rounded-lg border border-white/15 bg-[#111318] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-white/10 hover:bg-white/20 px-4 py-2 text-xs font-bold text-white"
                      >
                        Join
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-lg bg-[#111318] border border-white/10 px-3 py-2">
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase">Party Code</div>
                        <div className="text-sm font-mono-num font-bold text-sky-300">
                          {party.partyCode}
                        </div>
                      </div>
                      <button
                        onClick={() => copyInvite('party', party.partyCode)}
                        className="rounded bg-sky-600/25 border border-sky-400/40 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-600/35 flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedText === party.partyCode ? 'Copied Link!' : 'Copy Invite Link'}
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {party.members.map((m) => (
                        <div
                          key={m.clientId}
                          className="flex items-center justify-between rounded bg-[#12151b] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-sm"
                              style={{ backgroundColor: m.color }}
                            />
                            <span className="font-semibold text-white">{m.name}</span>
                            {m.isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                          </div>
                          <span
                            className={`text-[11px] font-bold ${
                              m.ready ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            {m.ready ? 'Ready' : 'Not Ready'}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        onClick={onLeaveParty}
                        className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/10"
                      >
                        Leave Party
                      </button>
                      <button
                        onClick={() => onTogglePartyReady(!myPartyMember?.ready)}
                        className="flex-1 rounded-lg border border-emerald-400/30 bg-emerald-600/20 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-600/30"
                      >
                        {myPartyMember?.ready ? 'Unready' : 'Ready Up'}
                      </button>
                      {isPartyHost && (
                        <button
                          onClick={() => {
                            onCreatePrivateMatch(buildConfig(true), true);
                            setModal('none');
                          }}
                          className="flex-1 rounded-lg bg-[#7d6e22] hover:bg-[#938228] py-2 text-xs font-extrabold text-white"
                        >
                          Launch Match
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* INVITE MODAL */}
            {modal === 'invite' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-300">
                  Send a Party or Match invite link to your friends so they join your exact world match!
                </p>
                {!party && !matchLobby && (
                  <button
                    onClick={onCreateParty}
                    className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 py-2.5 text-xs font-extrabold text-white"
                  >
                    Generate Party Invite Link
                  </button>
                )}
                {party && (
                  <div className="rounded-lg border border-white/10 bg-[#111318] p-3 flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-slate-400">Active Party Code</div>
                      <div className="font-mono-num text-base font-bold text-sky-300">
                        {party.partyCode}
                      </div>
                    </div>
                    <button
                      onClick={() => copyInvite('party', party.partyCode)}
                      className="rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-bold text-white flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedText === party.partyCode ? 'Copied!' : 'Copy Invite'}
                    </button>
                  </div>
                )}
                {matchLobby && (
                  <div className="rounded-lg border border-white/10 bg-[#111318] p-3 flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-slate-400">Private Match Code</div>
                      <div className="font-mono-num text-base font-bold text-amber-300">
                        {matchLobby.matchCode}
                      </div>
                    </div>
                    <button
                      onClick={() => copyInvite('match', matchLobby.matchCode)}
                      className="rounded-lg bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 flex items-center gap-1.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedText === matchLobby.matchCode ? 'Copied!' : 'Copy Match Link'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* PRIVATE MATCH HOST SETUP MODAL (75% - 99% Win Threshold!) */}
            {modal === 'private_setup' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-white/10 bg-[#12151b] p-3.5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-200">
                      Win Condition (% of World)
                    </span>
                    <span className="font-mono-num text-base font-extrabold text-amber-300">
                      {winPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={99}
                    step={1}
                    value={winPct}
                    onChange={(e) => setWinPct(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono-num text-slate-500 mt-1">
                    <span>75% Min</span>
                    <span>85%</span>
                    <span>99% Max</span>
                  </div>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Game Speed</span>
                    <div className="flex gap-1">
                      {([1, 1.5, 2] as const).map((sp) => (
                        <button
                          key={sp}
                          onClick={() => setSpeedMult(sp)}
                          className={`px-2.5 py-1 rounded font-mono-num font-bold ${
                            speedMult === sp
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-white/5 text-slate-300'
                          }`}
                        >
                          {sp}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-300">Spawn All Real-World States (232)</span>
                    <input
                      type="checkbox"
                      checked={spawnRealStates}
                      onChange={(e) => setSpawnRealStates(e.target.checked)}
                      className="accent-amber-400"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-300">Spawn Regional Tribes (130)</span>
                    <input
                      type="checkbox"
                      checked={spawnTribes}
                      onChange={(e) => setSpawnTribes(e.target.checked)}
                      className="accent-amber-400"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-300">Chaos Mode (Infinite Troops)</span>
                    <input
                      type="checkbox"
                      checked={infiniteTroops}
                      onChange={(e) => setInfiniteTroops(e.target.checked)}
                      className="accent-amber-400"
                    />
                  </label>
                </div>

                <button
                  onClick={() => {
                    onCreatePrivateMatch(buildConfig(true), Boolean(party));
                    setModal('none');
                  }}
                  className="w-full rounded-lg bg-[#7d6e22] hover:bg-[#938228] border border-amber-400/40 py-2.5 text-xs font-extrabold tracking-wider text-white"
                >
                  {party ? 'CREATE PRIVATE MATCH WITH PARTY' : 'CREATE PRIVATE MATCH'}
                </button>
              </div>
            )}

            {/* REWARDS MODAL */}
            {modal === 'rewards' && (
              <div className="space-y-2.5">
                {challenges.map((ch) => {
                  const ready = ch.progress >= ch.target && !ch.claimed;
                  return (
                    <div
                      key={ch.id}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12151b] px-3 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">{ch.title}</div>
                        <div className="text-[11px] text-slate-400">
                          Progress: {Math.min(ch.progress, ch.target)}/{ch.target} · Reward:{' '}
                          <span className="text-sky-300 font-mono-num">
                            +{ch.rewardPlutonium.toLocaleString()} Plutonium
                          </span>
                        </div>
                      </div>
                      {ready ? (
                        <button
                          onClick={() => onClaimChallenge(ch.id)}
                          className="rounded bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          Claim
                        </button>
                      ) : ch.claimed ? (
                        <span className="text-emerald-400 font-bold">Claimed</span>
                      ) : (
                        <span className="text-slate-500 font-semibold">Locked</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* SETTINGS MODAL */}
            {modal === 'settings' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-[#12151b] border border-white/10 p-3">
                  <span className="font-semibold text-slate-200">Sound Effects (Expansion & Combat)</span>
                  <button
                    onClick={onToggleMute}
                    className="flex items-center gap-1.5 rounded bg-white/10 hover:bg-white/20 px-3 py-1.5 font-bold text-white"
                  >
                    {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                    <span>{muted ? 'Muted' : 'Enabled'}</span>
                  </button>
                </div>
                <label className="block rounded-lg bg-[#12151b] border border-white/10 p-3">
                  <div className="flex items-center justify-between font-semibold text-slate-200">
                    <span>Master Volume</span>
                    <span className="font-mono-num text-slate-400">{Math.round(soundVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={soundVolume}
                    aria-label="Master volume"
                    onChange={(event) => onChangeSoundVolume(Number(event.target.value))}
                    className="mt-3 w-full cursor-pointer accent-amber-400"
                  />
                </label>
                <div className="rounded-lg bg-[#12151b] border border-white/10 p-3 space-y-1.5 text-slate-300">
                  <div className="font-bold text-white mb-1">Controls</div>
                  <div>· <strong>Left Click</strong>: Attack / Expand / Launch Naval Ship</div>
                  <div>· <strong>Scroll Wheel</strong>: Smooth Zoom to Cursor</div>
                  <div>· <strong>Drag or WASD / Arrows</strong>: Pan World Map</div>
                  <div>· <strong>Keys 1–0 &amp; E</strong>: Select Structure, Airport, or Missile</div>
                  <div>· <strong>Right Click / Esc</strong>: Cancel Active Tool</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
