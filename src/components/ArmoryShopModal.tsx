import React, { useEffect, useRef, useState } from 'react';
import { Atom, Check, Shield, X } from 'lucide-react';
import { ARMORY_CATALOG, ArmoryItemDef, ArmoryItemId } from '../shared/types';
import { DecodedWorldMap } from '../shared/worldBinary';
import { MAP_HEIGHT, MAP_WIDTH } from '../shared/worldCatalog';
import {
  drawBomberSprite,
  drawCargoPlaneSprite,
  drawCarrierSprite,
  drawFighterJetSprite,
  drawMissileSprite,
  drawOpenFrontExplosion,
  drawStructureBadge,
} from './canvasTextures';

export const PREMIUM_SHOP_COLORS = [
  { name: 'Imperial Gold', hex: '#eab308', price: 2500 },
  { name: 'Royal Crimson', hex: '#b91c1c', price: 2500 },
  { name: 'Arctic Cyan', hex: '#06b6d4', price: 3000 },
  { name: 'Obsidian Purple', hex: '#7e22ce', price: 4000 },
  { name: 'Emerald Jade', hex: '#059669', price: 3500 },
  { name: 'Solar Flare', hex: '#f97316', price: 4500 },
];

export function ArmoryItemVectorIcon({
  id,
  className = 'w-5 h-5',
}: {
  id: ArmoryItemId;
  className?: string;
}) {
  switch (id) {
    case 'emp':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3" />
        </svg>
      );
    case 'cluster':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M11 4h2v7l-1 2.5L11 11V4zM6.2 7.2l1.8.6-1.9 6.2-1.4 1.8-.3-2.3 1.8-6.3zM17.8 7.2l-1.8.6 1.9 6.2 1.4 1.8.3-2.3-1.8-6.3zM9 15h2v4l-1 1.5L9 19v-4zm4 0h2v4l-1 1.5L13 19v-4z" />
        </svg>
      );
    case 'reinforcements':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M9 5V2.5M7 4.5a3.5 3.5 0 0 1 4-2M15.5 4.5a3.5 3.5 0 0 0-4-2" />
          <rect x="7" y="7" width="10" height="14" rx="2" fill="currentColor" fillOpacity="0.2" />
          <rect x="9.2" y="9.5" width="5.6" height="3.2" rx="0.6" />
          <circle cx="10.2" cy="15.8" r="0.8" fill="currentColor" />
          <circle cx="13.8" cy="15.8" r="0.8" fill="currentColor" />
          <path d="M10 18.2h4" />
        </svg>
      );
    case 'artillery':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M4 14h15l1 2v2H3v-2l1-2zM6.5 12.5 14 5l2.2 2.2-6 6H6.5v-.7z" />
          <circle cx="6.5" cy="19.5" r="1.6" />
          <circle cx="11.5" cy="19.5" r="1.6" />
          <circle cx="16.5" cy="19.5" r="1.6" />
        </svg>
      );
    case 'fighter_jet':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M12 2 14.2 8.5 20.5 13v2.2l-6.3-1.8-.6 4.1 2.4 1.8v1.7L12 19.8 8 21v-1.7l2.4-1.8-.6-4.1-6.3 1.8V13l6.3-4.5L12 2z" />
        </svg>
      );
    case 'carrier':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M2.5 14h19l-2.4 4.5H5L2.5 14zM6 12.5h5v-2.2H7.2L6 12.5zm7-2.2h3.5V8H13v2.3zM5 13h14v1H5v-1z" />
        </svg>
      );
    case 'orbital':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M9.5 9.5 14.5 14.5l-2.2 2.2-5-5 2.2-2.2zM4 6.5 7.5 3l3.2 3.2-3.5 3.5L4 6.5zm9.3 9.3 3.5-3.5 3.2 3.2-3.5 3.5-3.2-3.2zM13.5 7.5l3-3 1.5 1.5-3 3-1.5-1.5z" />
          <path d="M5 19l4-4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'meteor':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <path d="M4.5 4.5 11 10M7.5 3.2 13 8.2M3.2 7.5 8.5 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="14.5" cy="14.5" r="5.5" />
          <circle cx="13" cy="13" r="1.2" fill="#b85020" />
          <circle cx="16.2" cy="15.8" r="1" fill="#b85020" />
        </svg>
      );
  }
}

const ArmoryTacticalPreview: React.FC<{
  item: ArmoryItemDef;
  worldMap: DecodedWorldMap | null;
}> = ({ item, worldMap }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Build crisp cropped Africa/Mediterranean/Atlantic region preview once from worldMap
  useEffect(() => {
    const off = document.createElement('canvas');
    off.width = 620;
    off.height = 380;
    const ctx = off.getContext('2d')!;
    ctx.fillStyle = '#2d6fa8';
    ctx.fillRect(0, 0, off.width, off.height);

    if (worldMap) {
      // Render Central/West Africa crop (same iconic framing as the Armory preview)
      const sx0 = Math.floor(MAP_WIDTH * 0.44);
      const sy0 = Math.floor(MAP_HEIGHT * 0.38);
      const sw = Math.floor(MAP_WIDTH * 0.2);
      const sh = Math.floor(MAP_HEIGHT * 0.36);

      const temp = document.createElement('canvas');
      temp.width = sw;
      temp.height = sh;
      const tctx = temp.getContext('2d')!;
      const img = tctx.createImageData(sw, sh);
      const d = img.data;

      const countryPalette: [number, number, number][] = [
        [102, 168, 224],
        [201, 149, 102],
        [192, 118, 128],
        [214, 179, 88],
        [163, 204, 106],
        [194, 165, 116],
        [147, 122, 186],
        [96, 178, 152],
      ];

      for (let py = 0; py < sh; py++) {
        const wy = sy0 + py;
        const row = wy * MAP_WIDTH;
        for (let px = 0; px < sw; px++) {
          const wx = sx0 + px;
          const idx = row + wx;
          const terr = worldMap.terrainGrid[idx];
          const cid = worldMap.countryGrid[idx];
          const p = (py * sw + px) * 4;
          if (terr === 0) {
            const nearLand =
              worldMap.terrainGrid[idx - 1] !== 0 ||
              worldMap.terrainGrid[idx + 1] !== 0 ||
              worldMap.terrainGrid[idx - MAP_WIDTH] !== 0 ||
              worldMap.terrainGrid[idx + MAP_WIDTH] !== 0;
            d[p] = nearLand ? 68 : 42;
            d[p + 1] = nearLand ? 138 : 108;
            d[p + 2] = nearLand ? 198 : 166;
            d[p + 3] = 255;
          } else {
            const isBorder =
              worldMap.countryGrid[idx - 1] !== cid ||
              worldMap.countryGrid[idx + 1] !== cid ||
              worldMap.countryGrid[idx - MAP_WIDTH] !== cid ||
              worldMap.countryGrid[idx + MAP_WIDTH] !== cid;
            const col =
              cid > 0
                ? countryPalette[cid % countryPalette.length]
                : ([166, 184, 128] as [number, number, number]);
            const shade = isBorder ? 0.62 : 1.0;
            d[p] = Math.round(col[0] * shade);
            d[p + 1] = Math.round(col[1] * shade);
            d[p + 2] = Math.round(col[2] * shade);
            d[p + 3] = 255;
          }
        }
      }
      tctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(temp, 0, 0, off.width, off.height);
    }

    // Crisp nation labels matching the Armory tactical diorama
    const labels = [
      { name: 'Nigeria', sub: '52K', x: 108, y: 74, size: 22 },
      { name: 'Chad', sub: '20.6K', x: 256, y: 66, size: 20 },
      { name: 'Sudan', sub: '33.1K', x: 378, y: 80, size: 17 },
      { name: 'Cameroon', sub: '16K', x: 206, y: 175, size: 12 },
      { name: 'Ethiopia', sub: '28.6K', x: 465, y: 146, size: 15 },
      { name: 'Angola', sub: '22.1K', x: 235, y: 315, size: 18 },
      { name: 'Zambia', sub: '10.3K', x: 342, y: 342, size: 14 },
      { name: 'Madagascar', sub: '15.6K', x: 492, y: 318, size: 9 },
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const lb of labels) {
      ctx.font = `800 ${lb.size}px "Plus Jakarta Sans", sans-serif`;
      ctx.strokeStyle = 'rgba(10,12,18,0.85)';
      ctx.lineWidth = 4;
      ctx.strokeText(lb.name, lb.x, lb.y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(lb.name, lb.x, lb.y);

      ctx.font = `700 ${Math.max(10, lb.size - 7)}px "JetBrains Mono", monospace`;
      ctx.lineWidth = 3;
      ctx.strokeText(lb.sub, lb.x, lb.y + lb.size * 0.85);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(lb.sub, lb.x, lb.y + lb.size * 0.85);
    }

    baseCanvasRef.current = off;
  }, [worldMap]);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      const base = baseCanvasRef.current;
      if (!canvas || !base) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const t = ((now - start) / 1000) % 4.0;
      const p = t / 4.0; // 0..1 loop

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0, canvas.width, canvas.height);

      const timeSec = now / 1000;
      const cx = 310;
      const cy = 205;

      if (item.id === 'meteor') {
        // Meteor impact carves ocean basin + multi-stage molten crater blast
        if (p > 0.27) {
          ctx.save();
          const craterGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 62);
          craterGrad.addColorStop(0, '#184b7a');
          craterGrad.addColorStop(0.75, '#2d6fa8');
          craterGrad.addColorStop(1, '#4b92c9');
          ctx.fillStyle = craterGrad;
          ctx.strokeStyle = '#183d63';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(cx, cy, 58, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        if (p < 0.28) {
          const mp = p / 0.28;
          const mx = cx - 180 * (1 - mp);
          const my = cy - 190 * (1 - mp);
          ctx.save();
          const trailGrad = ctx.createLinearGradient(mx - 65, my - 68, mx, my);
          trailGrad.addColorStop(0, 'rgba(251, 146, 60, 0)');
          trailGrad.addColorStop(1, 'rgba(253, 224, 71, 0.92)');
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(mx - 65, my - 68);
          ctx.lineTo(mx, my);
          ctx.stroke();
          drawMissileSprite(ctx, mx, my, Math.atan2(190, 180), 1.45, 'meteor', mp, timeSec);
          ctx.restore();
        } else if (p < 0.68) {
          const ep = (p - 0.28) / 0.4;
          drawOpenFrontExplosion(ctx, cx, cy, 88, 'meteor', ep, 404);
        }
      } else if (item.id === 'emp') {
        // Textured SAM + Defense Post badges disabled by incoming EMP missile & lightning burst
        const disabled = p > 0.34;
        drawStructureBadge(ctx, cx - 44, cy - 22, 13, 'sam', '#ef4444', disabled, timeSec);
        drawStructureBadge(ctx, cx + 46, cy + 18, 13, 'defense', '#ef4444', disabled, timeSec);

        if (p < 0.34) {
          const mp = p / 0.34;
          const sx = 80;
          const sy = 55;
          const mx = sx + (cx - sx) * mp;
          const my = sy + (cy - sy) * mp - Math.sin(mp * Math.PI) * 34;
          const ang = Math.atan2(
            cy - sy - Math.cos(mp * Math.PI) * Math.PI * 34,
            cx - sx
          );
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo((sx + cx) / 2, (sy + cy) / 2 - 34, mx, my);
          ctx.stroke();
          ctx.setLineDash([]);
          drawMissileSprite(ctx, mx, my, ang, 1.35, 'emp', mp, timeSec);
          ctx.restore();
        } else {
          const ep = Math.min(1, (p - 0.34) / 0.6);
          drawOpenFrontExplosion(ctx, cx, cy, 92, 'emp', ep, 909);
        }
      } else if (item.id === 'cluster') {
        const bursts = [
          [0, 0],
          [-38, -26],
          [40, -20],
          [-30, 32],
          [34, 30],
        ];
        if (p < 0.38) {
          const mp = p / 0.38;
          const my = 26 + mp * (cy - 26);
          drawMissileSprite(ctx, cx, my, Math.PI / 2, 1.4, 'cluster', mp, timeSec);
        } else {
          const ep = Math.min(1, (p - 0.38) / 0.52);
          bursts.forEach(([ox, oy], idx) => {
            const delay = idx * 0.05;
            const localP = Math.max(0, Math.min(1, (ep - delay) / (1 - delay)));
            if (localP > 0) {
              drawOpenFrontExplosion(ctx, cx + ox, cy + oy, 36, 'cluster', localP, 300 + idx * 19);
            }
          });
        }
      } else if (item.id === 'reinforcements') {
        ctx.save();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.85 - p * 0.55;
        ctx.beginPath();
        ctx.arc(128, 86, 22 + p * 64, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 1 - Math.max(0, (p - 0.7) / 0.3);
        ctx.font = '800 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10, 12, 18, 0.9)';
        ctx.lineWidth = 4;
        ctx.strokeText('+20% SOLDIERS', 142, 128 - p * 18);
        ctx.fillStyle = '#4ade80';
        ctx.fillText('+20% SOLDIERS', 142, 128 - p * 18);
        ctx.restore();
      } else if (item.id === 'artillery') {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(210, 190, 96, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        drawStructureBadge(ctx, 210, 190, 14, 'artillery', '#a3e635', false, timeSec);

        const sp = (p * 1.8) % 1;
        if (sp < 0.78) {
          const fp = sp / 0.78;
          const sx = 210 + fp * 84;
          const sy = 190 - Math.sin(fp * Math.PI) * 42 + fp * 14;
          ctx.save();
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(210, 190);
          ctx.quadraticCurveTo(252, 142, sx, sy);
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(sx, sy, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const ep = (sp - 0.78) / 0.22;
          drawOpenFrontExplosion(ctx, 294, 204, 24, 'cluster', ep, 777);
        }
      } else if (item.id === 'fighter_jet') {
        // Textured Airport launching Cargo Plane + patrolling Fighter Jet
        drawStructureBadge(ctx, 196, 175, 14, 'airport', '#38bdf8', false, timeSec);
        drawStructureBadge(ctx, 435, 152, 12, 'airport', '#38bdf8', false, timeSec);

        // Cargo route dashed corridor + Cargo Plane texture
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(196, 175);
        ctx.lineTo(435, 152);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const cgx = 196 + p * (435 - 196);
        const cgy = 175 + p * (152 - 175);
        drawCargoPlaneSprite(
          ctx,
          cgx,
          cgy,
          Math.atan2(152 - 175, 435 - 196),
          1.25,
          '#38bdf8',
          false,
          timeSec
        );

        // Orbiting Fighter Jet escort
        const ang = p * Math.PI * 2;
        const fx = 215 + Math.cos(ang) * 82;
        const fy = 175 + Math.sin(ang) * 54;
        const heading = Math.atan2(Math.cos(ang) * 54, -Math.sin(ang) * 82);
        drawFighterJetSprite(ctx, fx, fy, heading, 1.35, '#38bdf8', false, 0.85, timeSec);
      } else if (item.id === 'carrier') {
        // Offshore Aircraft Carrier launching bombers inland
        const shx = 88;
        const shy = 235;
        drawCarrierSprite(ctx, shx, shy, -0.18, 1.45, '#38bdf8', timeSec);
        const bp = (p * 1.5) % 1;
        if (bp < 0.78) {
          const fp = bp / 0.78;
          const bx = shx + fp * 195;
          const by = shy - fp * 34;
          drawBomberSprite(ctx, bx, by, Math.atan2(-34, 195), 1.3, '#38bdf8');
        } else {
          const ep = (bp - 0.78) / 0.22;
          drawOpenFrontExplosion(ctx, shx + 195, shy - 34, 34, 'cluster', ep, 512);
        }
      } else if (item.id === 'orbital') {
        // Vertical Orbital Laser Beam strike + crimson plasma detonation
        ctx.save();
        const beamAlpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.35);
        if (beamAlpha > 0) {
          ctx.globalAlpha = beamAlpha;
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
          ctx.lineWidth = 18;
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, cy);
          ctx.stroke();

          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, cy);
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(cx, 0);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
        ctx.restore();

        drawOpenFrontExplosion(ctx, cx, cy, 74, 'orbital', p, 616);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [item]);

  return (
    <canvas
      ref={canvasRef}
      width={620}
      height={380}
      className="w-full h-full object-cover block rounded-lg border border-white/12 bg-[#1a2c44] shadow-inner"
    />
  );
};

interface ArmoryShopModalProps {
  worldMap: DecodedWorldMap | null;
  plutonium: number;
  unlockedItems: ArmoryItemId[];
  unlockedColors: string[];
  playerColor: string;
  shopBusy: boolean;
  shopError: string | null;
  onUnlockItem: (itemId: ArmoryItemId) => Promise<void>;
  onUnlockColor: (colorHex: string) => Promise<void>;
  onSelectColor: (colorHex: string) => void;
  onClose: () => void;
}

export const ArmoryShopModal: React.FC<ArmoryShopModalProps> = ({
  worldMap,
  plutonium,
  unlockedItems,
  unlockedColors,
  playerColor,
  shopBusy,
  shopError,
  onUnlockItem,
  onUnlockColor,
  onSelectColor,
  onClose,
}) => {
  const [tab, setTab] = useState<'armory' | 'colors'>('armory');
  const [selectedId, setSelectedId] = useState<ArmoryItemId>('cluster');

  const selectedItem =
    ARMORY_CATALOG.find((a) => a.id === selectedId) || ARMORY_CATALOG[0];
  const isOwned = unlockedItems.includes(selectedItem.id);
  const canAfford = plutonium >= selectedItem.plutoniumCost;
  const progressPct = Math.min(
    100,
    Math.round((plutonium / selectedItem.plutoniumCost) * 100)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 pointer-events-auto">
      <div className="w-full max-w-[1060px] rounded-xl border border-white/15 bg-[#191d24] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col gap-4 max-h-[92vh] overflow-y-auto">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-wider text-white uppercase">
              {tab === 'armory' ? 'ARMORY' : 'BANNER COLORS'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {tab === 'armory'
                ? 'Unlock once, keep it forever. Earn Plutonium by playing matches.'
                : 'Customize your empire territory colors with Plutonium.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#12151b] p-1">
              <button
                type="button"
                onClick={() => setTab('armory')}
                className={`px-3 py-1 rounded text-xs font-bold uppercase tracking-wide transition-colors ${
                  tab === 'armory'
                    ? 'bg-sky-600/30 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Armory
              </button>
              <button
                type="button"
                onClick={() => setTab('colors')}
                className={`px-3 py-1 rounded text-xs font-bold uppercase tracking-wide transition-colors ${
                  tab === 'colors'
                    ? 'bg-sky-600/30 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Colors
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-md border border-sky-400/40 bg-[#121b27] px-3.5 py-1.5">
              <Atom className="w-4 h-4 text-sky-400" />
              <span className="font-mono-num text-sm font-extrabold text-sky-200">
                {plutonium.toLocaleString()}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-white/15 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              title="Close Shop"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {shopError && (
          <div className="rounded-md border border-rose-500/45 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {shopError}
          </div>
        )}

        {tab === 'armory' ? (
          <>
            {/* Upper Tactical Preview + Item Detail Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-7 min-h-[260px] lg:h-[340px]">
                <ArmoryTacticalPreview item={selectedItem} worldMap={worldMap} />
              </div>

              <div className="lg:col-span-5 rounded-lg border border-white/12 bg-[#161a21] p-5 flex flex-col justify-between">
                <div>
                  <span
                    className="inline-block rounded-[3px] px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase text-slate-950 mb-2.5"
                    style={{ backgroundColor: selectedItem.tagColor }}
                  >
                    {selectedItem.categoryLabel}
                  </span>

                  <h3 className="font-display text-2xl font-extrabold tracking-wider text-white uppercase leading-tight">
                    {selectedItem.name}
                  </h3>

                  <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                    {selectedItem.description}
                  </p>

                  <ul className="mt-4 space-y-2">
                    {selectedItem.bullets.map((b) => (
                      <li
                        key={b}
                        className="flex items-center gap-2.5 text-xs font-extrabold tracking-wider text-slate-100 uppercase"
                      >
                        <span className="w-1.5 h-1.5 bg-amber-300 shrink-0" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5 mt-5 border-t border-white/8">
                  {isOwned ? (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-300">
                        It&apos;s on your Arsenal dock in every match.
                      </p>
                      <div className="w-full flex items-center justify-center gap-2 rounded-md border border-amber-400/50 bg-[#3a3418] py-3 text-xs font-extrabold tracking-wider text-amber-200 uppercase">
                        <Check className="w-4 h-4" />
                        <span>UNLOCKED</span>
                      </div>
                    </div>
                  ) : canAfford ? (
                    <button
                      type="button"
                      disabled={shopBusy}
                      onClick={() => onUnlockItem(selectedItem.id)}
                      className="w-full flex items-center justify-center gap-2 rounded-md border border-sky-400/75 bg-[#142538] hover:bg-[#1a324b] disabled:opacity-60 py-3.5 text-xs font-extrabold tracking-wider text-sky-200 uppercase transition-colors"
                    >
                      <Atom className="w-4 h-4 text-sky-400" />
                      <span>
                        {shopBusy
                          ? 'UNLOCKING...'
                          : `UNLOCK ${selectedItem.plutoniumCost.toLocaleString()}`}
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-md border border-sky-400/55 bg-[#111926] px-4 py-3 space-y-2">
                      <div className="flex items-center justify-center gap-2 text-xs font-mono-num font-extrabold text-sky-200">
                        <Atom className="w-4 h-4 text-sky-400" />
                        <span>
                          {plutonium.toLocaleString()} /{' '}
                          {selectedItem.plutoniumCost.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-400 transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom 8-Card Armory Grid (excluding Rapid Reload, 2X Plutonium, Plutonium Plus) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
              {ARMORY_CATALOG.map((item) => {
                const owned = unlockedItems.includes(item.id);
                const selected = item.id === selectedItem.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`flex flex-col items-center justify-between rounded-lg border px-2 py-3 text-center transition-colors ${
                      selected
                        ? 'border-cyan-400 bg-[#152d38]'
                        : 'border-white/12 bg-[#161a21] hover:bg-[#1e232c]'
                    }`}
                  >
                    <div
                      className="w-10 h-10 rounded-md flex items-center justify-center text-white mb-2.5 shadow-sm"
                      style={{ backgroundColor: item.iconBg }}
                    >
                      <ArmoryItemVectorIcon id={item.id} className="w-5 h-5" />
                    </div>
                    <div className="text-[11px] font-extrabold text-white leading-tight mb-1.5 line-clamp-1">
                      {item.name}
                    </div>
                    {owned ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-amber-300 uppercase">
                        <Check className="w-3 h-3" />
                        OWNED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono-num font-extrabold text-sky-300">
                        <Atom className="w-3 h-3 text-sky-400" />
                        {item.plutoniumCost.toLocaleString()}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          /* Banner Colors Tab (using Plutonium) */
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PREMIUM_SHOP_COLORS.map((item) => {
                const owned = unlockedColors.includes(item.hex);
                const equipped = playerColor === item.hex;
                return (
                  <div
                    key={item.hex}
                    className="rounded-lg border border-white/12 bg-[#14181f] p-3.5 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-7 h-7 rounded-md border border-white/25"
                        style={{ backgroundColor: item.hex }}
                      />
                      <div>
                        <div className="text-sm font-bold text-white">{item.name}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Shield className="w-3 h-3" />
                          Banner Color
                        </div>
                      </div>
                    </div>
                    {owned ? (
                      <button
                        type="button"
                        onClick={() => onSelectColor(item.hex)}
                        className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase ${
                          equipped
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20'
                        }`}
                      >
                        {equipped ? 'Equipped' : 'Equip'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={shopBusy || plutonium < item.price}
                        onClick={() => onUnlockColor(item.hex)}
                        className="rounded-md bg-sky-600/30 border border-sky-400/50 hover:bg-sky-600/45 disabled:opacity-45 px-3 py-1.5 text-xs font-mono-num font-bold text-sky-200 flex items-center gap-1"
                      >
                        <Atom className="w-3.5 h-3.5 text-sky-400" />
                        {item.price.toLocaleString()}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
