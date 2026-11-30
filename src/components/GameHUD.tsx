import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Anchor,
  Building2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Factory,
  Flame,
  Handshake,
  LogOut,
  Maximize2,
  Minus,
  Plane,
  Plus,
  Radiation,
  Rocket,
  Shield,
  Ship,
  ShoppingBag,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  ARMORY_CATALOG,
  ARSENAL_EXTRA_CATALOG,
  ArmoryItemId,
  BUILD_CATALOG,
  BuildOrWeaponKey,
  CombatPreview,
  GameConfig,
  GameSnapshot,
  PlayerEntity,
  UserAccountProfile,
  isAdminUsername,
} from '../shared/types';
import { ArmoryItemVectorIcon } from './ArmoryShopModal';
import { formatCompact } from './WorldCanvas';

interface GameHUDProps {
  snapshot: GameSnapshot;
  myPlayer: PlayerEntity | null;
  account: UserAccountProfile | null;
  unlockedItems: ArmoryItemId[];
  attackRatio: number;
  onSelectAttackRatio: (r: number) => void;
  activeBuildTool: BuildOrWeaponKey | null;
  onSelectBuildTool: (key: BuildOrWeaponKey | null) => void;
  onTriggerInstantWeapon?: (key: BuildOrWeaponKey) => void;
  onAdminAction: (config: Partial<GameConfig>) => void;
  onAdminGrant: (
    username: string,
    plutonium: number,
    itemIds: ArmoryItemId[]
  ) => Promise<{ ok: boolean; message: string }>;
  hoverPreview: CombatPreview | null;
  hoverEntity: PlayerEntity | null;
  muted: boolean;
  onToggleMute: () => void;
  onZoomAction: (action: 'in' | 'out' | 'fit') => void;
  onStartNow: () => void;
  onToggleAlly: (targetId: number) => void;
  onExitMatch: () => void;
  onPlayAgain?: () => void;
}

const ATTACK_RATIOS = [0.1, 0.25, 0.35, 0.5, 0.75];

function StructureIcon({ itemKey }: { itemKey: BuildOrWeaponKey }) {
  switch (itemKey) {
    case 'city':
      return <Building2 className="w-4 h-4" />;
    case 'factory':
      return <Factory className="w-4 h-4" />;
    case 'port':
      return <Anchor className="w-4 h-4" />;
    case 'defense':
      return <Shield className="w-4 h-4" />;
    case 'sam':
      return <Crosshair className="w-4 h-4" />;
    case 'silo':
      return <Rocket className="w-4 h-4" />;
    case 'atom':
      return <Radiation className="w-4 h-4" />;
    case 'warship':
      return <Ship className="w-4 h-4" />;
    case 'hydrogen':
      return <Flame className="w-4 h-4" />;
    case 'mirv':
      return <Zap className="w-4 h-4" />;
    case 'airport':
      return <Plane className="w-4 h-4" />;
    case 'emp':
    case 'cluster':
    case 'reinforcements':
    case 'artillery':
    case 'fighter_jet':
    case 'carrier':
    case 'orbital':
    case 'meteor':
      return <ArmoryItemVectorIcon id={itemKey} className="w-4 h-4" />;
  }
}

function getOwnedCount(p: PlayerEntity | null, key: BuildOrWeaponKey): number {
  if (!p) return 0;
  switch (key) {
    case 'city':
      return p.cityCount;
    case 'factory':
      return p.factoryCount;
    case 'port':
      return p.portCount;
    case 'defense':
      return p.defensePostCount;
    case 'sam':
      return p.samCount;
    case 'silo':
      return p.siloCount;
    case 'artillery':
      return p.artilleryCount;
    case 'airport':
      return p.airportCount;
    default:
      return 0;
  }
}

export const GameHUD: React.FC<GameHUDProps> = ({
  snapshot,
  myPlayer,
  account,
  unlockedItems,
  attackRatio,
  onSelectAttackRatio,
  activeBuildTool,
  onSelectBuildTool,
  onTriggerInstantWeapon,
  onAdminAction,
  onAdminGrant,
  hoverPreview,
  hoverEntity,
  muted,
  onToggleMute,
  onZoomAction,
  onStartNow,
  onToggleAlly,
  onExitMatch,
  onPlayAgain,
}) => {
  const [leaderboardOpen, setLeaderboardOpen] = useState(true);
  const [arsenalOpen, setArsenalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminCostMult, setAdminCostMult] = useState<number>(snapshot.config?.expansionCostMultiplier ?? 1.0);
  const [adminInfiniteTroops, setAdminInfiniteTroops] = useState<boolean>(Boolean(snapshot.config?.infiniteTroops));
  const [adminInfiniteGold, setAdminInfiniteGold] = useState<boolean>(Boolean(snapshot.config?.infiniteGold));
  const [adminDisabledItems, setAdminDisabledItems] = useState<BuildOrWeaponKey[]>(snapshot.config?.disabledItems || []);
  const [adminStructureLimits, setAdminStructureLimits] = useState<Record<string, number>>(snapshot.config?.structureLimits || {});
  const [adminGrantUsername, setAdminGrantUsername] = useState('');
  const [adminGrantPlutonium, setAdminGrantPlutonium] = useState<number>(0);
  const [adminGrantItems, setAdminGrantItems] = useState<ArmoryItemId[]>([]);
  const [adminGrantBusy, setAdminGrantBusy] = useState(false);
  const [adminGrantStatus, setAdminGrantStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const submitAdminGrant = async () => {
    if (adminGrantBusy) return;
    setAdminGrantBusy(true);
    setAdminGrantStatus(null);
    const result = await onAdminGrant(
      adminGrantUsername.trim(),
      Math.max(0, Math.floor(adminGrantPlutonium || 0)),
      adminGrantItems
    );
    setAdminGrantStatus(result);
    setAdminGrantBusy(false);
  };

  useEffect(() => {
    if (snapshot.config) {
      if (snapshot.config.expansionCostMultiplier !== undefined) setAdminCostMult(snapshot.config.expansionCostMultiplier);
      if (snapshot.config.infiniteTroops !== undefined) setAdminInfiniteTroops(snapshot.config.infiniteTroops);
      if (snapshot.config.infiniteGold !== undefined) setAdminInfiniteGold(snapshot.config.infiniteGold);
      if (snapshot.config.disabledItems) setAdminDisabledItems(snapshot.config.disabledItems);
      if (snapshot.config.structureLimits) setAdminStructureLimits(snapshot.config.structureLimits);
    }
  }, [snapshot.config]);

  const unlockedArsenalItems = ARSENAL_EXTRA_CATALOG.filter(
    (item) => !item.armoryReq || unlockedItems.includes(item.armoryReq)
  );
  const reinforcementsCooldownSec = myPlayer?.reinforcementsCooldownUntilTick
    ? Math.max(0, Math.ceil((myPlayer.reinforcementsCooldownUntilTick - snapshot.tick) / 20))
    : 0;

  const sendsTroops = myPlayer ? Math.floor(myPlayer.troops * attackRatio) : 0;
  const troopFillPct = myPlayer
    ? Math.min(100, (myPlayer.troops / Math.max(1, myPlayer.maxTroops)) * 100)
    : 0;

  const topPlayers = snapshot.players
    .filter((p) => p.isAlive && p.tiles > 0)
    .slice(0, 8);

  const winner = snapshot.winnerId
    ? snapshot.players.find((p) => p.id === snapshot.winnerId) || null
    : null;

  const isUnderAttack = Boolean(
    snapshot.phase === 'playing' &&
      myPlayer &&
      myPlayer.isAlive &&
      (myPlayer.underAttackUntilTick || 0) >= snapshot.tick
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar: Left Controls, Center Spawn/Combat Ticker, Right Leaderboard */}
      <div className="flex items-start justify-between gap-4 p-3">
        {/* Top-Left Controls */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#181b22]/92 p-1.5 backdrop-blur-md shadow-lg">
            <button
              onClick={onExitMatch}
              title="Leave Match"
              className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lobby</span>
            </button>
            <div className="h-4 w-px bg-white/10" />
            <button
              onClick={() => onZoomAction('out')}
              title="Zoom Out"
              className="rounded p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onZoomAction('fit')}
              title="Fit Full World Map"
              className="rounded px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-colors flex items-center gap-1"
            >
              <Maximize2 className="w-3 h-3" />
              <span>World</span>
            </button>
            <button
              onClick={() => onZoomAction('in')}
              title="Zoom In"
              className="rounded p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <div className="h-4 w-px bg-white/10" />
            <button
              onClick={onToggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="rounded p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
            {isAdminUsername(account?.username) && (
              <>
                <div className="h-4 w-px bg-white/10" />
                <button
                  onClick={() => setAdminModalOpen(true)}
                  title="Pumpkin's Admin Panel"
                  className="flex items-center gap-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 px-2.5 py-1.5 text-xs font-bold text-amber-300 transition-colors whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>Admin</span>
                </button>
              </>
            )}
          </div>

          {/* Kill / Annexation Feed */}
          {snapshot.recentKillFeed.length > 0 && (
            <div className="flex flex-col gap-1 max-w-[260px]">
              {snapshot.recentKillFeed.slice(0, 3).map((item, i) => (
                <div
                  key={`${item}-${i}`}
                  className="rounded bg-[#14171d]/85 border border-white/8 px-2.5 py-1 text-[11px] font-medium text-slate-300 truncate"
                >
                  {item}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Center Spawn Phase Prompt or Live Hover Battle Calculator */}
        <div className="flex flex-col items-center gap-2">
          {snapshot.phase === 'spawning' && (
            <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-amber-400/40 bg-[#1a1d24]/95 px-4 py-2.5 shadow-xl backdrop-blur-md">
              <div className="text-xs sm:text-sm font-semibold text-amber-100">
                Click any country or landmass to place your capital
                <span className="ml-2 font-mono-num text-amber-300">
                  {snapshot.spawnTimer.toFixed(1)}s
                </span>
              </div>
              <button
                onClick={onStartNow}
                className="rounded bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
              >
                Start Now
              </button>
            </div>
          )}

          {activeBuildTool && (
            <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-sky-400/40 bg-[#171b24]/95 px-3.5 py-1.5 shadow-lg">
              <span className="text-xs font-semibold text-sky-200">
                Targeting:{' '}
                <strong className="text-white">
                  {BUILD_CATALOG.find((b) => b.key === activeBuildTool)?.label ||
                    ARSENAL_EXTRA_CATALOG.find((b) => b.key === activeBuildTool)?.label}
                </strong>{' '}
                — Click map to deploy (Right-click or Esc to cancel)
              </span>
              <button
                onClick={() => onSelectBuildTool(null)}
                className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-white/20"
              >
                Cancel
              </button>
            </div>
          )}

          {snapshot.phase === 'playing' && hoverPreview && !activeBuildTool && (
            <div className="rounded-lg border border-white/12 bg-[#161920]/92 px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-sm flex items-center gap-3">
              <span className="font-semibold text-slate-100">
                {hoverPreview.targetName}
                {hoverPreview.targetIsTribe ? ' (Tribe)' : ''}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono-num text-amber-300">
                Send {formatCompact(hoverPreview.attackerSendTroops)}
              </span>
              {hoverPreview.targetId > 0 && (
                <>
                  <span className="text-slate-400">vs</span>
                  <span className="font-mono-num text-rose-300">
                    Def {formatCompact(hoverPreview.targetDefensePower)}
                  </span>
                </>
              )}
              <span className="text-slate-400">·</span>
              <span
                className={`font-mono-num font-bold ${
                  hoverPreview.estimatedWinChance >= 65
                    ? 'text-emerald-400'
                    : hoverPreview.estimatedWinChance >= 40
                    ? 'text-amber-300'
                    : 'text-rose-400'
                }`}
              >
                {hoverPreview.estimatedWinChance}% Win
              </span>
              {hoverPreview.isNaval && (
                <span className="text-sky-300 font-semibold">· Naval Ship</span>
              )}
            </div>
          )}

          {snapshot.phase === 'playing' && !hoverPreview && hoverEntity && (
            <div className="rounded-lg border border-white/10 bg-[#161920]/88 px-3 py-1 text-xs text-slate-300">
              {hoverEntity.name} · {hoverEntity.pctOfWorld.toFixed(2)}% world ·{' '}
              <span className="font-mono-num text-amber-300">{formatCompact(hoverEntity.troops)}</span> troops
            </div>
          )}
        </div>

        {/* Top-Right Live Leaderboard */}
        <div className="pointer-events-auto w-[270px] rounded-lg border border-white/10 bg-[#171a21]/92 shadow-xl backdrop-blur-md overflow-hidden">
          <button
            onClick={() => setLeaderboardOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 bg-white/[0.03] hover:bg-white/[0.06] transition-colors border-b border-white/10"
          >
            <div className="flex items-center gap-2">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-xs font-bold tracking-wide text-slate-100 uppercase">
                Leaderboard
              </span>
              <span className="text-[11px] font-mono-num text-slate-400">
                Goal {snapshot.winPercentage}%
              </span>
            </div>
            {leaderboardOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {leaderboardOpen && (
            <div className="divide-y divide-white/[0.06] max-h-[260px] overflow-y-auto">
              {topPlayers.map((p, idx) => {
                const isMe = myPlayer?.id === p.id;
                const isAlly = myPlayer?.allies.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs ${
                      isMe ? 'bg-amber-500/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-4 font-mono-num text-[11px] text-slate-400">
                        {idx + 1}.
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span
                        className={`truncate font-medium ${
                          isMe ? 'text-amber-200 font-bold' : 'text-slate-200'
                        }`}
                      >
                        {p.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      <span className="font-mono-num text-[11px] text-slate-400">
                        {formatCompact(p.troops)}
                      </span>
                      <span className="font-mono-num font-bold text-slate-100 w-12 text-right">
                        {p.pctOfWorld.toFixed(1)}%
                      </span>
                      {!isMe && myPlayer && snapshot.phase === 'playing' && (
                        <button
                          onClick={() => onToggleAlly(p.id)}
                          title={isAlly ? 'Break Alliance' : 'Offer Alliance'}
                          className={`p-1 rounded transition-colors ${
                            isAlly
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'text-slate-500 hover:text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <Handshake className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom OpenFront-Style HUD Bar (Matching Screenshot 1) */}
      <div className="flex flex-col items-end gap-2 p-3">
        {/* Arsenal Floating Dock above bottom-right (Unlocked Armory Items) */}
        {unlockedArsenalItems.length > 0 && snapshot.phase === 'playing' && (
          <div className="pointer-events-auto rounded-xl border border-white/15 bg-[#161921]/95 px-3 py-2 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <span className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                ARSENAL
              </span>
              <span className="text-[10px] font-mono-num text-slate-500">
                {unlockedArsenalItems.length} unlocked
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap max-w-[400px]">
              {unlockedArsenalItems.map((item) => {
                const canAfford = (myPlayer?.gold || 0) >= item.cost;
                const isSelected = activeBuildTool === item.key;
                const onCooldown = item.key === 'reinforcements' && reinforcementsCooldownSec > 0;
                const needsAirport = item.key === 'fighter_jet' && (myPlayer?.airportCount || 0) === 0;
                const needsPort = item.key === 'carrier' && (myPlayer?.portCount || 0) === 0;
                const disabled = !canAfford || onCooldown || needsAirport || needsPort;
                const armoryMeta = ARMORY_CATALOG.find((a) => a.buildKey === item.key);
                const bg = armoryMeta?.iconBg || '#334155';
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (item.key === 'reinforcements') {
                        onTriggerInstantWeapon?.('reinforcements');
                      } else {
                        onSelectBuildTool(isSelected ? null : item.key);
                      }
                    }}
                    title={`${item.label} (${formatCompact(item.cost)} gold) — ${item.shortDesc}${
                      needsAirport ? ' (Requires Airport)' : needsPort ? ' (Requires Port)' : ''
                    }`}
                    className={`flex flex-col items-center gap-1 rounded-md px-2 py-1.5 border transition-colors ${
                      isSelected
                        ? 'border-cyan-400 bg-cyan-500/20 shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                        : disabled
                        ? 'border-white/8 bg-white/[0.02] opacity-50 cursor-not-allowed'
                        : 'border-white/12 bg-white/[0.05] hover:bg-white/[0.13]'
                    }`}
                  >
                    <div
                      className="w-7 h-7 rounded-[5px] flex items-center justify-center text-white shadow-sm"
                      style={{ backgroundColor: bg }}
                    >
                      <StructureIcon itemKey={item.key} />
                    </div>
                    <span className="text-[10px] font-mono-num font-bold text-amber-300 leading-none">
                      {onCooldown
                        ? `${reinforcementsCooldownSec}s`
                        : needsAirport
                        ? 'No Airpt'
                        : needsPort
                        ? 'No Port'
                        : formatCompact(item.cost)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Structure & Weapon Guide Popover above bottom-right */}
        {arsenalOpen && (
          <div className="pointer-events-auto w-80 rounded-lg border border-white/12 bg-[#171a21]/95 p-3 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Structure &amp; Weapon Guide
              </span>
              <button
                onClick={() => setArsenalOpen(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {[...BUILD_CATALOG, ...unlockedArsenalItems].map((item) => {
                const canAfford = (myPlayer?.gold || 0) >= item.cost;
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      if (item.key === 'reinforcements') {
                        onTriggerInstantWeapon?.('reinforcements');
                      } else {
                        onSelectBuildTool(activeBuildTool === item.key ? null : item.key);
                      }
                      setArsenalOpen(false);
                    }}
                    disabled={!canAfford}
                    className={`w-full flex items-center justify-between rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                      canAfford
                        ? 'bg-white/[0.04] hover:bg-white/[0.1] text-slate-100'
                        : 'bg-white/[0.02] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <StructureIcon itemKey={item.key} />
                      <div className="truncate">
                        <div className="font-semibold">
                          {item.hotkey ? `[${item.hotkey}] ` : ''}
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{item.shortDesc}</div>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num font-bold ml-2 ${
                        canAfford ? 'text-amber-300' : 'text-rose-400/70'
                      }`}
                    >
                      {formatCompact(item.cost)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Under Attack Hotbar Notice */}
        {isUnderAttack && (
          <div className="pointer-events-auto self-center lg:self-end flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/70 bg-[#2a1219]/95 px-4 py-2 text-xs shadow-[0_8px_28px_rgba(225,29,72,0.35)] backdrop-blur-md">
            <div className="flex items-center gap-2 text-rose-200 font-extrabold tracking-wide uppercase">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>Under Attack{myPlayer?.underAttackBy ? ` by ${myPlayer.underAttackBy}` : ''}</span>
            </div>
            <span className="text-slate-200">
              Use your <strong className="text-white">Hotbar below</strong> (
              <span className="font-mono-num text-amber-300 font-bold">[4] Defense Post</span> ·{' '}
              <span className="font-mono-num text-sky-300 font-bold">[5] SAM</span> ·{' '}
              <span className="font-mono-num text-emerald-300 font-bold">[1–0]</span>) to defend!
            </span>
            <button
              onClick={() => onSelectBuildTool('defense')}
              disabled={(myPlayer?.gold || 0) < 50_000}
              className="rounded bg-rose-500 hover:bg-rose-400 disabled:bg-white/10 disabled:text-slate-400 px-2.5 py-1 text-[11px] font-extrabold text-white transition-colors whitespace-nowrap"
            >
              Build Defense [4]
            </button>
          </div>
        )}

        {/* Main Bottom HUD Strip */}
        <div
          className={`pointer-events-auto w-full rounded-xl border bg-[#171a21]/95 px-3 py-2 shadow-2xl backdrop-blur-md flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 transition-colors ${
            isUnderAttack
              ? 'border-rose-500/75 shadow-[0_0_24px_rgba(244,63,94,0.28)]'
              : 'border-white/12'
          }`}
        >
          {/* 1. Player Identity + World % */}
          <div className="flex items-center gap-2.5 min-w-[140px] pr-2.5 border-r border-white/10">
            <div
              className="w-5 h-5 rounded-sm shrink-0 border border-white/25"
              style={{ backgroundColor: myPlayer?.color || '#2563eb' }}
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate max-w-[125px]">
                {myPlayer?.name || 'Spectator'}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 whitespace-nowrap">
                {myPlayer ? `${myPlayer.pctOfWorld.toFixed(2)}% of world` : 'Observing'}
                <span className="text-slate-500"> · {snapshot.winPercentage}%</span>
              </div>
            </div>
          </div>

          {/* 2. TROOPS Readout & Segmented Bar */}
          <div className="flex flex-col min-w-[155px] pr-2.5 border-r border-white/10">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-400">
              <span>TROOPS</span>
              <span className="font-mono-num text-amber-300">
                +{myPlayer ? formatCompact(myPlayer.troopRate) : '0'}/s
              </span>
            </div>
            <div className="text-base font-bold font-mono-num leading-tight mt-0.5 whitespace-nowrap">
              <span className="text-orange-400">
                {myPlayer ? formatCompact(myPlayer.troops) : '0'}
              </span>
              <span className="text-slate-500 text-xs font-medium">
                {' '}
                / {myPlayer ? formatCompact(myPlayer.maxTroops) : '0'}
              </span>
            </div>
            <div className="relative mt-1.5 h-2 w-full rounded-sm bg-slate-800 overflow-hidden flex gap-[2px]">
              <div
                className="h-full bg-gradient-to-r from-orange-600 to-amber-400 transition-all duration-100"
                style={{ width: `${troopFillPct}%` }}
              />
              {/* Optimal growth tick marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-yellow-300 shadow-[0_0_4px_#fde047]"
                style={{ left: '45%' }}
              />
            </div>
          </div>

          {/* 3. ATTACK Ratio Selector + Live Troops Sent / Defense */}
          <div className="flex flex-col pr-2.5 border-r border-white/10">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-400 mb-1">
              <span>ATTACK</span>
              <span className="font-mono-num text-amber-300 font-bold">
                {Math.round(attackRatio * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-1">
              {ATTACK_RATIOS.map((r) => {
                const active = Math.abs(attackRatio - r) < 0.01;
                return (
                  <button
                    key={r}
                    onClick={() => onSelectAttackRatio(r)}
                    className={`px-1.5 py-1 rounded text-xs font-mono-num font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-amber-500/25 text-amber-300 border border-amber-400/70'
                        : 'bg-white/[0.06] text-slate-300 border border-white/10 hover:bg-white/[0.12]'
                    }`}
                  >
                    {Math.round(r * 100)}%
                  </button>
                );
              })}
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-slate-300 whitespace-nowrap">
              Sends <span className="text-amber-300 font-semibold">{formatCompact(sendsTroops)}</span>
              <span className="text-slate-500 mx-1">·</span>
              Def <span className="text-sky-300 font-semibold">{myPlayer ? formatCompact(myPlayer.defensePower) : '0'}</span>
            </div>
          </div>

          {/* 4. GOLD Readout */}
          <div className="flex flex-col min-w-[92px] pr-2.5 border-r border-white/10">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-400">
              <span>GOLD</span>
              <span className="font-mono-num text-emerald-400">
                +{myPlayer ? formatCompact(myPlayer.goldRate) : '0'}/s
              </span>
            </div>
            <div className="text-lg font-bold font-mono-num text-yellow-400 leading-tight mt-0.5 whitespace-nowrap">
              {myPlayer ? formatCompact(myPlayer.gold) : '0'}
            </div>
          </div>

          {/* 5. Structures & Arsenal Hotbar (1-6, E, 7-0) */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {BUILD_CATALOG.map((item) => {
              const canAfford = (myPlayer?.gold || 0) >= item.cost;
              const isSelected = activeBuildTool === item.key;
              const count = getOwnedCount(myPlayer, item.key);
              const isAirport = item.key === 'airport';
              return (
                <button
                  key={item.key}
                  onClick={() => onSelectBuildTool(isSelected ? null : item.key)}
                  title={`${item.label} (${formatCompact(item.cost)}) — ${item.shortDesc}`}
                  className={`relative flex flex-col items-center justify-between rounded-md px-1.5 py-1 min-w-[41px] h-[54px] border transition-colors shrink-0 ${
                    isSelected
                      ? 'bg-sky-500/25 border-sky-400 text-white shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                      : isUnderAttack && (item.key === 'defense' || item.key === 'sam')
                      ? 'bg-rose-500/20 border-rose-400/80 text-white ring-1 ring-rose-400/60'
                      : canAfford && isAirport
                      ? 'bg-amber-500/12 border-amber-400/45 hover:bg-amber-500/22 text-amber-100'
                      : canAfford
                      ? 'bg-white/[0.06] border-white/12 hover:bg-white/[0.14] text-slate-100'
                      : 'bg-white/[0.02] border-white/5 text-slate-500'
                  }`}
                >
                  <div className="w-full flex items-center justify-between text-[9px] font-mono-num text-slate-400 leading-none">
                    <span>{item.hotkey}</span>
                    {item.category === 'structure' && <span>×{count}</span>}
                  </div>
                  <StructureIcon itemKey={item.key} />
                  <span
                    className={`text-[10px] font-mono-num font-bold leading-none ${
                      canAfford ? (isAirport ? 'text-amber-300' : 'text-emerald-300') : 'text-rose-400/80'
                    }`}
                  >
                    {formatCompact(item.cost)}
                  </span>
                </button>
              );
            })}

            {/* Green SHOP / GUIDE Button */}
            <button
              onClick={() => setArsenalOpen((v) => !v)}
              className="ml-0.5 flex flex-col items-center justify-center rounded-md bg-[#246b45] hover:bg-[#2c8254] border border-emerald-400/45 px-2.5 h-[54px] text-white transition-colors shrink-0"
            >
              <ShoppingBag className="w-4 h-4 mb-0.5" />
              <span className="text-[10px] font-bold tracking-wider">GUIDE</span>
            </button>
          </div>
        </div>
      </div>

      {/* Match Victory / End Modal */}
      {snapshot.phase === 'ended' && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-xl border border-amber-400/30 bg-[#171a21] p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-lg bg-amber-500/20 text-amber-400">
                <Crown className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">
                  {winner ? `${winner.name} Conquered the World` : 'Match Concluded'}
                </h2>
                <p className="text-xs text-slate-400">
                  Reached {winner ? winner.pctOfWorld.toFixed(1) : snapshot.winPercentage}% territory
                  (Target: {snapshot.winPercentage}%)
                </p>
              </div>
            </div>

            <div className="mb-5 rounded-lg border border-white/10 bg-black/25 overflow-hidden">
              <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/10">
                Final Top Players Leaderboard
              </div>
              <div className="divide-y divide-white/[0.06] max-h-56 overflow-y-auto">
                {snapshot.players.slice(0, 10).map((p, i) => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 font-mono-num text-slate-400">#{i + 1}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-semibold text-slate-100">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-num">
                      <span className="text-slate-400">{p.kills} annex</span>
                      <span className="font-bold text-amber-300">{p.pctOfWorld.toFixed(1)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                onClick={onExitMatch}
                className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 transition-colors"
              >
                Main Menu
              </button>
              {onPlayAgain && (
                <button
                  onClick={onPlayAgain}
                  className="rounded-lg bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors"
                >
                  Play Again
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pumpkin's Admin Panel Modal */}
      {adminModalOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg max-h-[85vh] rounded-xl border border-amber-400/40 bg-[#171a21] p-5 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-200">
                  Pumpkin&apos;s Live Admin Panel
                </h3>
              </div>
              <button
                onClick={() => setAdminModalOpen(false)}
                className="rounded px-2.5 py-1 text-xs font-semibold text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 py-3 pr-1 text-xs">
              {/* Grant Shop Items / Plutonium to an account by name */}
              <div className="rounded bg-[#12151b] border border-amber-400/30 p-3 space-y-2.5">
                <span className="block font-bold text-amber-200">
                  Grant Shop Items / Plutonium by Account Name
                </span>
                <input
                  type="text"
                  value={adminGrantUsername}
                  onChange={(e) => setAdminGrantUsername(e.target.value)}
                  placeholder="Account name (e.g. Pumpkin)"
                  className="w-full rounded border border-white/15 bg-[#111318] px-2 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={adminGrantPlutonium}
                    onChange={(e) => setAdminGrantPlutonium(parseInt(e.target.value) || 0)}
                    placeholder="Plutonium amount"
                    className="flex-1 rounded border border-white/15 bg-[#111318] px-2 py-1.5 text-xs text-white font-mono-num placeholder:text-slate-500"
                  />
                  <button
                    onClick={() => void submitAdminGrant()}
                    disabled={
                      adminGrantBusy ||
                      !adminGrantUsername.trim() ||
                      ((adminGrantPlutonium || 0) <= 0 && adminGrantItems.length === 0)
                    }
                    className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    {adminGrantBusy ? 'Granting...' : 'Grant'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {ARMORY_CATALOG.map((item) => {
                    const checked = adminGrantItems.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="flex items-center justify-between rounded bg-black/35 px-2 py-1.5 cursor-pointer hover:bg-black/50"
                      >
                        <span className="text-slate-300 font-medium truncate">{item.name}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setAdminGrantItems((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((id) => id !== item.id)
                            );
                          }}
                          className="accent-amber-400 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500">
                  Grants are permanent and saved to the account, even while offline.
                </p>
                {adminGrantStatus && (
                  <p
                    className={
                      adminGrantStatus.ok
                        ? 'text-[11px] font-semibold text-emerald-400'
                        : 'text-[11px] font-semibold text-rose-400'
                    }
                  >
                    {adminGrantStatus.message}
                  </p>
                )}
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between rounded bg-[#12151b] border border-white/10 p-2.5 cursor-pointer hover:border-amber-400/40 transition-colors">
                  <span className="font-semibold text-slate-200">Infinite Gold</span>
                  <input
                    type="checkbox"
                    checked={adminInfiniteGold}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setAdminInfiniteGold(val);
                      onAdminAction({ infiniteGold: val });
                    }}
                    className="accent-amber-400 w-4 h-4 cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between rounded bg-[#12151b] border border-white/10 p-2.5 cursor-pointer hover:border-amber-400/40 transition-colors">
                  <span className="font-semibold text-slate-200">Infinite Troops</span>
                  <input
                    type="checkbox"
                    checked={adminInfiniteTroops}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setAdminInfiniteTroops(val);
                      onAdminAction({ infiniteTroops: val });
                    }}
                    className="accent-amber-400 w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>

              {/* Expansion Cost Multiplier */}
              <div className="rounded bg-[#12151b] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-200">
                  <span>Tile Expansion Cost Multiplier</span>
                  <span className="font-mono-num text-amber-400">{adminCostMult.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={5.0}
                  step={0.1}
                  value={adminCostMult}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setAdminCostMult(val);
                    onAdminAction({ expansionCostMultiplier: val });
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Disable Items / Bombs / Structures */}
              <div className="rounded bg-[#12151b] border border-white/10 p-3 space-y-2">
                <span className="block font-bold text-slate-200">Disable Specific Items, Bombs & Structures</span>
                <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {[
                    { key: 'city' as BuildOrWeaponKey, label: 'City' },
                    { key: 'factory' as BuildOrWeaponKey, label: 'Factory' },
                    { key: 'port' as BuildOrWeaponKey, label: 'Port' },
                    { key: 'defense' as BuildOrWeaponKey, label: 'Defense Post' },
                    { key: 'sam' as BuildOrWeaponKey, label: 'SAM Battery' },
                    { key: 'silo' as BuildOrWeaponKey, label: 'Missile Silo' },
                    { key: 'airport' as BuildOrWeaponKey, label: 'Airport' },
                    { key: 'artillery' as BuildOrWeaponKey, label: 'Artillery' },
                    { key: 'atom' as BuildOrWeaponKey, label: 'Atom Bomb' },
                    { key: 'hydrogen' as BuildOrWeaponKey, label: 'Hydrogen Bomb' },
                    { key: 'mirv' as BuildOrWeaponKey, label: 'MIRV Strike' },
                    { key: 'warship' as BuildOrWeaponKey, label: 'Warship' },
                    { key: 'emp' as BuildOrWeaponKey, label: 'EMP' },
                    { key: 'cluster' as BuildOrWeaponKey, label: 'Cluster Bomb' },
                    { key: 'reinforcements' as BuildOrWeaponKey, label: 'Reinforcements' },
                    { key: 'fighter_jet' as BuildOrWeaponKey, label: 'Fighter Jet' },
                    { key: 'carrier' as BuildOrWeaponKey, label: 'Aircraft Carrier' },
                    { key: 'orbital' as BuildOrWeaponKey, label: 'Orbital Strike' },
                    { key: 'meteor' as BuildOrWeaponKey, label: 'Meteor' },
                  ].map((item) => {
                    const isDisabled = adminDisabledItems.includes(item.key);
                    return (
                      <label
                        key={item.key}
                        className="flex items-center justify-between rounded bg-black/35 px-2 py-1.5 cursor-pointer hover:bg-black/50"
                      >
                        <span className="text-slate-300 font-medium truncate">{item.label}</span>
                        <input
                          type="checkbox"
                          checked={isDisabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const nextList = checked
                              ? [...adminDisabledItems, item.key]
                              : adminDisabledItems.filter((k) => k !== item.key);
                            setAdminDisabledItems(nextList);
                            onAdminAction({ disabledItems: nextList });
                          }}
                          className="accent-rose-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Structure Limits */}
              <div className="rounded bg-[#12151b] border border-white/10 p-3 space-y-2">
                <span className="block font-bold text-slate-200">Structure / Tile Limits (0 = Unlimited)</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'city', label: 'City Limit' },
                    { key: 'factory', label: 'Factory Limit' },
                    { key: 'port', label: 'Port Limit' },
                    { key: 'defense', label: 'Defense Limit' },
                    { key: 'sam', label: 'SAM Limit' },
                    { key: 'silo', label: 'Silo Limit' },
                    { key: 'artillery', label: 'Artillery Limit' },
                    { key: 'airport', label: 'Airport Limit' },
                  ].map((s) => {
                    const limitVal = adminStructureLimits[s.key] ?? 0;
                    return (
                      <div key={s.key} className="flex flex-col gap-1 bg-black/35 p-2 rounded">
                        <span className="text-slate-300 font-medium">{s.label}</span>
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={limitVal}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 0;
                            const nextLimits = { ...adminStructureLimits, [s.key]: val };
                            setAdminStructureLimits(nextLimits);
                            onAdminAction({ structureLimits: nextLimits });
                          }}
                          className="rounded border border-white/15 bg-[#111318] px-2 py-1 text-xs text-white font-mono-num"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

