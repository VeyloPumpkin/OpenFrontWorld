import { BattleExplosion, MissileFlight, StructureType } from '../shared/types';

function hash01(seed: number): number {
  let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Multi-stage OpenFront-inspired tactical explosion renderer:
 * - Ground scorch ring
 * - Crisp expanding shockwave front + secondary compression ring
 * - Deterministic billowing fireball / smoke cloud lobes
 * - Initial white-hot thermal flash core
 * - Radial ember sparks / ejecta / lightning arcs
 */
export function drawOpenFrontExplosion(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  worldRadiusPx: number,
  kind: BattleExplosion['kind'],
  progress: number, // 0..1
  seed: number
): void {
  const t = Math.max(0, Math.min(1, progress));
  const easeOut = 1 - Math.pow(1 - t, 2.4);
  const fade = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

  ctx.save();

  if (kind === 'emp') {
    // Electromagnetic pulse dome + staggered shock rings + crackling lightning arcs
    const outerR = worldRadiusPx * (0.25 + easeOut * 0.92);
    const domeGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, outerR);
    domeGrad.addColorStop(0, `rgba(186, 230, 253, ${0.42 * fade})`);
    domeGrad.addColorStop(0.55, `rgba(56, 189, 248, ${0.24 * fade})`);
    domeGrad.addColorStop(0.88, `rgba(37, 99, 235, ${0.18 * fade})`);
    domeGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Triple expanding EM shock rings
    for (let ring = 0; ring < 3; ring++) {
      const rt = Math.max(0, t - ring * 0.14);
      if (rt <= 0 || rt >= 1) continue;
      const rr = worldRadiusPx * (0.18 + (1 - Math.pow(1 - rt, 2)) * 0.96);
      ctx.globalAlpha = Math.max(0, (1 - rt) * 0.92);
      ctx.strokeStyle = ring === 0 ? '#e0f2fe' : ring === 1 ? '#38bdf8' : '#60a5fa';
      ctx.lineWidth = Math.max(1.2, (3.2 - ring * 0.7) * (1 - rt * 0.5));
      ctx.beginPath();
      ctx.arc(sx, sy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crackling radial lightning arcs
    ctx.globalAlpha = fade * 0.9;
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.6;
    const arcCount = 8;
    for (let i = 0; i < arcCount; i++) {
      const baseAng = (i / arcCount) * Math.PI * 2 + hash01(seed + i * 17) * 0.5;
      const len = outerR * (0.55 + hash01(seed + i * 31) * 0.42);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (let seg = 1; seg <= 4; seg++) {
        const frac = seg / 4;
        const jitter = (hash01(seed + i * 53 + seg * 11 + Math.floor(t * 16)) - 0.5) * 0.42;
        const a = baseAng + jitter;
        ctx.lineTo(sx + Math.cos(a) * len * frac, sy + Math.sin(a) * len * frac);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'intercept') {
    const r = worldRadiusPx * (0.3 + easeOut * 0.95);
    ctx.globalAlpha = fade;
    // Smoke puff + crisp cyan-white star airburst
    ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();

    if (t < 0.55) {
      const starR = r * 0.85 * (1 - t / 0.55);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx - starR, sy);
      ctx.lineTo(sx + starR, sy);
      ctx.moveTo(sx, sy - starR);
      ctx.lineTo(sx, sy + starR);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'sink') {
    const r = worldRadiusPx * (0.35 + easeOut * 1.1);
    ctx.globalAlpha = fade;
    // Ocean foam splash ring + oil smoke
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const ang = hash01(seed + i * 19) * Math.PI * 2;
      const dist = r * 0.32 * easeOut;
      ctx.fillStyle = 'rgba(51, 65, 85, 0.55)';
      ctx.beginPath();
      ctx.arc(sx + Math.cos(ang) * dist, sy + Math.sin(ang) * dist - t * 6, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Nuke / Hydrogen / MIRV / Cluster / Orbital / Meteor multi-stage OpenFront explosion
  const isHeavy = kind === 'hydrogen' || kind === 'mirv' || kind === 'orbital' || kind === 'meteor';
  const blastR = Math.max(8, worldRadiusPx * (0.28 + easeOut * 0.88));

  // 1. Ground thermal scorch shadow
  ctx.globalAlpha = fade * (isHeavy ? 0.52 : 0.42);
  const scorchGrad = ctx.createRadialGradient(sx, sy, blastR * 0.1, sx, sy, blastR * 1.05);
  scorchGrad.addColorStop(0, 'rgba(15, 10, 8, 0.85)');
  scorchGrad.addColorStop(0.6, 'rgba(41, 24, 16, 0.45)');
  scorchGrad.addColorStop(1, 'rgba(15, 10, 8, 0)');
  ctx.fillStyle = scorchGrad;
  ctx.beginPath();
  ctx.arc(sx, sy, blastR * 1.05, 0, Math.PI * 2);
  ctx.fill();

  // 2. Crisp expanding shockwave ring (signature OpenFront blast front)
  const shockR = worldRadiusPx * (0.25 + Math.pow(t, 0.55) * 1.25);
  ctx.globalAlpha = Math.max(0, (1 - t) * 0.92);
  ctx.strokeStyle =
    kind === 'orbital'
      ? '#fda4af'
      : kind === 'hydrogen'
      ? '#fef08a'
      : kind === 'meteor'
      ? '#fdba74'
      : '#fed7aa';
  ctx.lineWidth = Math.max(1.5, (isHeavy ? 4.2 : 2.8) * (1 - t * 0.65));
  ctx.beginPath();
  ctx.arc(sx, sy, shockR, 0, Math.PI * 2);
  ctx.stroke();

  if (isHeavy && t < 0.7) {
    ctx.globalAlpha = Math.max(0, (0.7 - t) * 0.65);
    ctx.strokeStyle = kind === 'orbital' ? '#f43f5e' : '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, shockR * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Billowing outer smoke / ash lobes
  const lobeCount = isHeavy ? 11 : 8;
  for (let i = 0; i < lobeCount; i++) {
    const a = (i / lobeCount) * Math.PI * 2 + (hash01(seed + i * 13) - 0.5) * 0.4;
    const dist = blastR * (0.28 + hash01(seed + i * 29) * 0.34) * easeOut;
    const lx = sx + Math.cos(a) * dist;
    const ly = sy + Math.sin(a) * dist - t * (isHeavy ? 9 : 5);
    const lr = blastR * (0.26 + hash01(seed + i * 41) * 0.16);

    ctx.globalAlpha = fade * (0.55 + 0.25 * (1 - t));
    ctx.fillStyle =
      t < 0.32
        ? kind === 'orbital'
          ? '#be123c'
          : '#c2410c'
        : t < 0.65
        ? '#57534e'
        : '#292524';
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Inner fiery plasma fireball gradient
  const fireScale = t < 0.45 ? 0.55 + (t / 0.45) * 0.32 : Math.max(0.25, 0.87 - (t - 0.45) * 0.9);
  const fireR = blastR * fireScale;
  ctx.globalAlpha = fade * Math.max(0.18, 1 - t * 0.55);
  const fireGrad = ctx.createRadialGradient(sx, sy - t * 3, fireR * 0.08, sx, sy, fireR);
  if (kind === 'orbital') {
    fireGrad.addColorStop(0, '#ffffff');
    fireGrad.addColorStop(0.32, '#fda4af');
    fireGrad.addColorStop(0.7, '#e11d48');
    fireGrad.addColorStop(1, 'rgba(136, 19, 55, 0)');
  } else {
    fireGrad.addColorStop(0, '#ffffff');
    fireGrad.addColorStop(0.26, '#fef08a');
    fireGrad.addColorStop(0.58, '#f97316');
    fireGrad.addColorStop(0.86, '#9a3412');
    fireGrad.addColorStop(1, 'rgba(67, 20, 7, 0)');
  }
  ctx.fillStyle = fireGrad;
  ctx.beginPath();
  ctx.arc(sx, sy - t * 2, fireR, 0, Math.PI * 2);
  ctx.fill();

  // 5. Blinding initial flash core (0..0.24)
  if (t < 0.24) {
    const flashAlpha = 1 - t / 0.24;
    ctx.globalAlpha = flashAlpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy, blastR * (0.42 + flashAlpha * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Flying ember sparks / meteor ejecta debris
  const sparkCount = isHeavy ? 14 : 8;
  for (let i = 0; i < sparkCount; i++) {
    const ang = (i / sparkCount) * Math.PI * 2 + hash01(seed + i * 71) * 0.45;
    const reach = shockR * (0.45 + hash01(seed + i * 97) * 0.72);
    const px = sx + Math.cos(ang) * reach;
    const py = sy + Math.sin(ang) * reach;
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.9);
    ctx.fillStyle = kind === 'orbital' ? '#fecdd3' : i % 2 === 0 ? '#fde047' : '#fb923c';
    ctx.beginPath();
    ctx.arc(px, py, isHeavy ? 2.1 : 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Top-down Cargo Plane texture:
 * Quad-engine freighter airliner with swept wings, engine pods, cockpit visor,
 * faction/gold cargo stripes, nav lights, and soft altitude shadow.
 */
export function drawCargoPlaneSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  liveryColor: string,
  isSeized: boolean,
  timeSec: number
): void {
  ctx.save();

  // Altitude shadow offset
  ctx.save();
  ctx.translate(sx + 4.5 * scale, sy + 6 * scale);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(8, 12, 18, 0.32)';
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(1, -2.2);
  ctx.lineTo(-3.5, -10.5);
  ctx.lineTo(-6, -10.5);
  ctx.lineTo(-3.5, -2);
  ctx.lineTo(-8, -1.6);
  ctx.lineTo(-10, -4.5);
  ctx.lineTo(-11.2, -4.5);
  ctx.lineTo(-9.8, 0);
  ctx.lineTo(-11.2, 4.5);
  ctx.lineTo(-10, 4.5);
  ctx.lineTo(-8, 1.6);
  ctx.lineTo(-3.5, 2);
  ctx.lineTo(-6, 10.5);
  ctx.lineTo(-3.5, 10.5);
  ctx.lineTo(1, 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Main Cargo Plane body
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Quad turbine engine pods under swept wings
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.7;
  const engines = [
    [-1.2, -4.8],
    [-2.8, -7.8],
    [-1.2, 4.8],
    [-2.8, 7.8],
  ];
  for (const [ex, ey] of engines) {
    ctx.fillRect(ex, ey - 1, 3.2, 2);
    ctx.strokeRect(ex, ey - 1, 3.2, 2);
  }

  // Swept main wings & horizontal stabilizer tail
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(2.4, -1.8);
  ctx.lineTo(-3.2, -11.2);
  ctx.lineTo(-5.8, -11.2);
  ctx.lineTo(-2.6, -1.8);
  ctx.lineTo(-7.2, -1.4);
  ctx.lineTo(-9.8, -4.8);
  ctx.lineTo(-11.4, -4.8);
  ctx.lineTo(-9.6, 0);
  ctx.lineTo(-11.4, 4.8);
  ctx.lineTo(-9.8, 4.8);
  ctx.lineTo(-7.2, 1.4);
  ctx.lineTo(-2.6, 1.8);
  ctx.lineTo(-5.8, 11.2);
  ctx.lineTo(-3.2, 11.2);
  ctx.lineTo(2.4, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wingtip cargo accent bars
  ctx.fillStyle = isSeized ? '#38bdf8' : '#f59e0b';
  ctx.fillRect(-5.3, -10.8, 1.8, 1.8);
  ctx.fillRect(-5.3, 9.0, 1.8, 1.8);

  // Wide cargo fuselage
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.quadraticCurveTo(9.5, -2.3, 5.5, -2.3);
  ctx.lineTo(-7.5, -2.0);
  ctx.lineTo(-10.5, -0.7);
  ctx.lineTo(-10.5, 0.7);
  ctx.lineTo(-7.5, 2.0);
  ctx.lineTo(5.5, 2.3);
  ctx.quadraticCurveTo(9.5, 2.3, 11, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Livery stripe + dorsal cargo hatch outline
  ctx.fillStyle = isSeized ? '#0ea5e9' : liveryColor;
  ctx.fillRect(-6.8, -0.9, 10.5, 1.8);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-1.5, -0.7, 4.2, 1.4);

  // Cockpit windshield visor
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(9.4, 0);
  ctx.lineTo(7.1, -1.4);
  ctx.lineTo(6.3, 0);
  ctx.lineTo(7.1, 1.4);
  ctx.closePath();
  ctx.fill();

  // Blinking wingtip navigation beacons
  const pulse = Math.sin(timeSec * 7) > 0.25 ? 0.95 : 0.35;
  ctx.fillStyle = `rgba(248, 113, 113, ${pulse})`;
  ctx.beginPath();
  ctx.arc(-4.6, -11.0, 1.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(74, 222, 128, ${pulse})`;
  ctx.beginPath();
  ctx.arc(-4.6, 11.0, 1.0, 0, Math.PI * 2);
  ctx.fill();

  // Hijacked/seized indicator ring
  if (isSeized) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * Supersonic Fighter Jet texture with delta wings, twin tail fins, cockpit, and afterburner.
 */
export function drawFighterJetSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string,
  isRefueling: boolean,
  fuelFrac: number,
  timeSec: number
): void {
  ctx.save();

  // Shadow
  ctx.save();
  ctx.translate(sx + 3.5 * scale, sy + 5 * scale);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(8, 12, 18, 0.3)';
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5.5, -7);
  ctx.lineTo(-3.2, 0);
  ctx.lineTo(-5.5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Twin afterburner exhaust flame when flying
  if (!isRefueling) {
    const flame = 4.5 + Math.sin(timeSec * 36) * 1.4;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.beginPath();
    ctx.moveTo(-6, -1.6);
    ctx.lineTo(-6 - flame, -1.0);
    ctx.lineTo(-6, -0.3);
    ctx.moveTo(-6, 0.3);
    ctx.lineTo(-6 - flame, 1.0);
    ctx.lineTo(-6, 1.6);
    ctx.fill();
  }

  // Delta wings + fuselage
  ctx.fillStyle = color;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(9.5, 0);
  ctx.lineTo(2.5, -1.8);
  ctx.lineTo(-3.5, -7.2);
  ctx.lineTo(-5.8, -7.2);
  ctx.lineTo(-4.8, -2.0);
  ctx.lineTo(-7.2, -3.4);
  ctx.lineTo(-8.0, -3.4);
  ctx.lineTo(-6.2, 0);
  ctx.lineTo(-8.0, 3.4);
  ctx.lineTo(-7.2, 3.4);
  ctx.lineTo(-4.8, 2.0);
  ctx.lineTo(-5.8, 7.2);
  ctx.lineTo(-3.5, 7.2);
  ctx.lineTo(2.5, 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tinted bubble canopy
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(3.6, 0, 2.4, 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  if (isRefueling || fuelFrac < 0.3) {
    ctx.save();
    ctx.strokeStyle = isRefueling ? '#4ade80' : '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, 10 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, fuelFrac));
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Heavy Carrier Bomber texture.
 */
export function drawBomberSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(1.5, -2.2);
  ctx.lineTo(-4.5, -8.8);
  ctx.lineTo(-6.6, -8.0);
  ctx.lineTo(-3.6, -1.6);
  ctx.lineTo(-7.2, -3.2);
  ctx.lineTo(-7.8, 0);
  ctx.lineTo(-7.2, 3.2);
  ctx.lineTo(-3.6, 1.6);
  ctx.lineTo(-6.6, 8.0);
  ctx.lineTo(-4.5, 8.8);
  ctx.lineTo(1.5, 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.fillRect(-3.5, -0.9, 6.5, 1.8);
  ctx.restore();
}

/**
 * Aircraft Carrier naval texture: angled flight deck, runway dashes, island tower,
 * tiny parked deck jets, and ocean V-wake.
 */
export function drawCarrierSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Subtle ocean V-wake trailing behind stern
  const ripple = Math.sin(timeSec * 4) * 0.8;
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.lineTo(-22, -6.5 - ripple);
  ctx.moveTo(-12, 2);
  ctx.lineTo(-22, 6.5 + ripple);
  ctx.stroke();

  // Hull drop shadow
  ctx.fillStyle = 'rgba(6, 14, 24, 0.45)';
  ctx.beginPath();
  ctx.roundRect(-13.5, -5.0, 27, 11.5, 2.5);
  ctx.fill();

  // Armored angled CVN flight deck
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(13.5, -2.6);
  ctx.lineTo(13.5, 2.8);
  ctx.lineTo(4.0, 5.6);
  ctx.lineTo(-12.5, 5.2);
  ctx.lineTo(-13.5, 3.2);
  ctx.lineTo(-13.5, -4.6);
  ctx.lineTo(4.0, -5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Runway centerline dashes (amber/white)
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 0.9;
  ctx.setLineDash([2.4, 2.0]);
  ctx.beginPath();
  ctx.moveTo(-11.5, 0.2);
  ctx.lineTo(11.2, -0.6);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arresting gear wires at stern
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-9.5, -3.5);
  ctx.lineTo(-9.5, 3.5);
  ctx.moveTo(-7.5, -3.5);
  ctx.lineTo(-7.5, 3.5);
  ctx.stroke();

  // Starboard island superstructure & radar mast
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.fillRect(-2.5, -5.4, 6.2, 2.5);
  ctx.strokeRect(-2.5, -5.4, 6.2, 2.5);
  ctx.fillStyle = color;
  ctx.fillRect(-1.0, -4.7, 2.6, 1.1);

  // Tiny parked deck fighter silhouettes
  ctx.fillStyle = '#e2e8f0';
  for (const px of [-4.5, 1.5, 6.8]) {
    ctx.beginPath();
    ctx.moveTo(px + 2.0, 3.4);
    ctx.lineTo(px - 1.2, 2.1);
    ctx.lineTo(px - 1.2, 4.4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Naval Destroyer / Warship top-down texture.
 */
export function drawWarshipSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Split, animated wake with a soft highlight down the center.
  const r = Math.sin(timeSec * 4.2) * 0.8;
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(-7, -1.4);
  ctx.quadraticCurveTo(-12, -2.2 - r, -18, -5.4 - r);
  ctx.moveTo(-7, 1.4);
  ctx.quadraticCurveTo(-12, 2.2 + r, -18, 5.4 + r);
  ctx.moveTo(-7, 0);
  ctx.lineTo(-15, 0);
  ctx.stroke();

  // Hull shadow, armor plating and colored waterline make the silhouette
  // readable against both ocean and land without relying on a flat outline.
  ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
  ctx.beginPath();
  ctx.moveTo(12.5, 0);
  ctx.lineTo(5.7, -4.0);
  ctx.lineTo(-8.3, -3.5);
  ctx.lineTo(-10.5, 0);
  ctx.lineTo(-8.3, 3.5);
  ctx.lineTo(5.7, 4.0);
  ctx.closePath();
  ctx.fill();

  const hullGradient = ctx.createLinearGradient(0, -3.5, 0, 3.5);
  hullGradient.addColorStop(0, '#94a3b8');
  hullGradient.addColorStop(0.42, '#475569');
  hullGradient.addColorStop(1, '#1e293b');
  ctx.fillStyle = hullGradient;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(11.5, 0);
  ctx.lineTo(5.1, -3.5);
  ctx.lineTo(-7.7, -3.0);
  ctx.lineTo(-9.3, 0);
  ctx.lineTo(-7.7, 3.0);
  ctx.lineTo(5.1, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Armor stripe and deck markings.
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.68)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-6.4, -2.25);
  ctx.lineTo(4.3, -2.25);
  ctx.moveTo(-6.4, 2.25);
  ctx.lineTo(4.3, 2.25);
  ctx.stroke();

  // Bridge superstructure with windows and rear gun mount.
  ctx.fillStyle = '#334155';
  ctx.fillRect(-2.5, -2.0, 5.6, 4.0);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-2.5, -2.0, 5.6, 4.0);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(-1.5, -1.25, 2.8, 0.8);
  ctx.fillRect(-1.5, 0.45, 2.8, 0.8);
  ctx.fillStyle = color;
  ctx.fillRect(-6.8, -1.3, 2.1, 2.6);

  // Bow turret and barrel.
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(5.8, 0, 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(5.8, 0);
  ctx.lineTo(9.2, 0);
  ctx.moveTo(-6.1, 0);
  ctx.lineTo(-8.0, 0);
  ctx.stroke();

  // Radar mast gives the top-down model a distinctive naval silhouette.
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(0.1, 0);
  ctx.lineTo(0.1, -3.1);
  ctx.moveTo(-1.6, -3.1);
  ctx.lineTo(1.8, -3.1);
  ctx.stroke();

  ctx.restore();
}

/**
 * Troop Transport landing craft hull texture.
 */
export function drawTransportSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.32)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-5.5, -1.2);
  ctx.lineTo(-11, -3.8);
  ctx.moveTo(-5.5, 1.2);
  ctx.lineTo(-11, 3.8);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(6.5, -2.2);
  ctx.lineTo(6.5, 2.2);
  ctx.lineTo(-5.5, 3.0);
  ctx.lineTo(-6.8, 0);
  ctx.lineTo(-5.5, -3.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(-3.2, -1.5, 5.5, 3.0);

  ctx.restore();
}

/** Small cosmetic aircraft circling an airport; rendered separately from game units. */
export function drawAirportVisualPlane(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  color: string
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 1.2, 7.8, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(8.5, 0);
  ctx.lineTo(2.5, -1.1);
  ctx.lineTo(0, -4.8);
  ctx.lineTo(-1.5, -4.8);
  ctx.lineTo(-1.0, -1.1);
  ctx.lineTo(-5.8, -1.8);
  ctx.lineTo(-7.5, -3.0);
  ctx.lineTo(-8.2, -2.7);
  ctx.lineTo(-7.4, 0);
  ctx.lineTo(-8.2, 2.7);
  ctx.lineTo(-7.5, 3.0);
  ctx.lineTo(-5.8, 1.8);
  ctx.lineTo(-1.0, 1.1);
  ctx.lineTo(-1.5, 4.8);
  ctx.lineTo(0, 4.8);
  ctx.lineTo(2.5, 1.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-4.2, -0.65, 6.6, 1.3);
  ctx.restore();
}

/**
 * Oriented Missile, EMP, Cluster, Orbital Beam, and Meteor textures.
 */
export function drawMissileSprite(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  angle: number,
  scale: number,
  type: MissileFlight['type'],
  progress: number,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  if (type === 'emp') {
    // Ionized plasma jet exhaust
    const pulse = 0.75 + Math.sin(timeSec * 30) * 0.25;
    const exhaustGrad = ctx.createLinearGradient(-4, 0, -16, 0);
    exhaustGrad.addColorStop(0, `rgba(186, 230, 253, ${pulse})`);
    exhaustGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = exhaustGrad;
    ctx.beginPath();
    ctx.moveTo(-4, -2.2);
    ctx.lineTo(-15, 0);
    ctx.lineTo(-4, 2.2);
    ctx.closePath();
    ctx.fill();

    // Cobalt-steel EMP warhead body
    ctx.fillStyle = '#1e3a8a';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8.5, 0);
    ctx.lineTo(3.5, -2.4);
    ctx.lineTo(-5.5, -2.4);
    ctx.lineTo(-7.2, -4.2);
    ctx.lineTo(-5.5, 0);
    ctx.lineTo(-7.2, 4.2);
    ctx.lineTo(-5.5, 2.4);
    ctx.lineTo(3.5, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing cyan capacitor bands
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-1.5, -2.1, 1.8, 4.2);
    ctx.fillRect(2.0, -1.9, 1.5, 3.8);
    ctx.restore();
    return;
  }

  if (type === 'meteor') {
    // Blazing atmospheric re-entry aura
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 12);
    aura.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    aura.addColorStop(0.45, 'rgba(249, 115, 22, 0.7)');
    aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();

    // Jagged craggy asteroid rock core
    ctx.fillStyle = '#451a03';
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(6.5, -1);
    ctx.lineTo(3.5, -5.5);
    ctx.lineTo(-3.2, -5.2);
    ctx.lineTo(-6.5, -0.8);
    ctx.lineTo(-4.0, 5.2);
    ctx.lineTo(3.0, 5.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (type === 'cluster' && progress > 0.72) {
    // Cluster canister splits into 4 diverging bomblets on final descent
    const spread = ((progress - 0.72) / 0.28) * 7.5;
    const offsets = [
      [2, 0],
      [-2, -spread],
      [-2, spread],
      [-5, -spread * 0.45],
      [-5, spread * 0.45],
    ];
    for (const [bx, by] of offsets) {
      ctx.fillStyle = '#fb923c';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(bx, by, 3.2, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Standard Ballistic / Atom / Hydrogen / MIRV / Cluster rocket silhouette
  const isHeavy = type === 'hydrogen' || type === 'mirv';
  const s = isHeavy ? 1.25 : 1.0;
  ctx.scale(s, s);

  // Flame plume
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.moveTo(-4.5, -1.6);
  ctx.lineTo(-11.5 - Math.sin(timeSec * 32) * 2.2, 0);
  ctx.lineTo(-4.5, 1.6);
  ctx.closePath();
  ctx.fill();

  // Missile airframe
  ctx.fillStyle = type === 'mirv' ? '#9f1239' : type === 'hydrogen' ? '#b45309' : '#334155';
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(3.2, -1.9);
  ctx.lineTo(-5, -1.9);
  ctx.lineTo(-6.8, -3.8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-6.8, 3.8);
  ctx.lineTo(-5, 1.9);
  ctx.lineTo(3.2, 1.9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warhead nose stripe
  ctx.fillStyle = type === 'cluster' ? '#fb923c' : '#ef4444';
  ctx.fillRect(1.8, -1.7, 2.2, 3.4);

  ctx.restore();
}

/**
 * Polished map Structure token renderer (Airport runway/hangar, Artillery turret,
 * SAM radar dish, Defense bastion, Factory smokestacks, Port anchor, City skyline, Silo).
 */
export function drawStructureBadge(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  iconR: number,
  type: StructureType,
  ownerColor: string,
  isDisabled: boolean,
  timeSec: number,
  level = 1
): void {
  ctx.save();

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.arc(sx + 1, sy + 1.8, iconR + 0.5, 0, Math.PI * 2);
  ctx.fill();

  // Outer medallion
  ctx.fillStyle = isDisabled ? '#1e293b' : '#11151d';
  ctx.strokeStyle = isDisabled ? '#38bdf8' : ownerColor;
  ctx.lineWidth = Math.max(1.5, iconR * 0.2);
  ctx.beginPath();
  ctx.arc(sx, sy, iconR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const u = iconR * 0.58;
  ctx.fillStyle = isDisabled ? '#94a3b8' : '#f8fafc';
  ctx.strokeStyle = isDisabled ? '#94a3b8' : '#f8fafc';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.0, iconR * 0.15);

  if (type === 'city') {
    ctx.fillRect(sx - u * 0.92, sy - u * 0.2, u * 0.52, u * 1.1);
    ctx.fillRect(sx - u * 0.28, sy - u * 0.88, u * 0.6, u * 1.78);
    ctx.fillRect(sx + u * 0.42, sy - u * 0.45, u * 0.5, u * 1.35);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(sx - u * 0.12, sy - u * 0.62, u * 0.28, u * 0.2);
    ctx.fillRect(sx - u * 0.12, sy - u * 0.22, u * 0.28, u * 0.2);
  } else if (type === 'factory') {
    ctx.beginPath();
    ctx.moveTo(sx - u * 0.88, sy + u * 0.82);
    ctx.lineTo(sx - u * 0.88, sy - u * 0.12);
    ctx.lineTo(sx - u * 0.25, sy + u * 0.25);
    ctx.lineTo(sx - u * 0.25, sy - u * 0.22);
    ctx.lineTo(sx + u * 0.35, sy + u * 0.25);
    ctx.lineTo(sx + u * 0.45, sy - u * 0.82);
    ctx.lineTo(sx + u * 0.85, sy - u * 0.82);
    ctx.lineTo(sx + u * 0.88, sy + u * 0.82);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'port') {
    ctx.beginPath();
    ctx.arc(sx, sy - u * 0.58, u * 0.22, 0, Math.PI * 2);
    ctx.moveTo(sx, sy - u * 0.35);
    ctx.lineTo(sx, sy + u * 0.78);
    ctx.moveTo(sx - u * 0.48, sy - u * 0.08);
    ctx.lineTo(sx + u * 0.48, sy - u * 0.08);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy + u * 0.22, u * 0.6, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  } else if (type === 'defense') {
    ctx.beginPath();
    ctx.moveTo(sx, sy - u * 0.86);
    ctx.lineTo(sx + u * 0.74, sy - u * 0.5);
    ctx.lineTo(sx + u * 0.65, sy + u * 0.16);
    ctx.quadraticCurveTo(sx + u * 0.44, sy + u * 0.66, sx, sy + u * 0.9);
    ctx.quadraticCurveTo(sx - u * 0.44, sy + u * 0.66, sx - u * 0.65, sy + u * 0.16);
    ctx.lineTo(sx - u * 0.74, sy - u * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#11151d';
    ctx.lineWidth = Math.max(1, u * 0.2);
    ctx.beginPath();
    ctx.moveTo(sx, sy - u * 0.5);
    ctx.lineTo(sx, sy + u * 0.45);
    ctx.stroke();
  } else if (type === 'sam') {
    ctx.beginPath();
    ctx.arc(sx, sy, u * 0.64, 0, Math.PI * 2);
    ctx.moveTo(sx - u * 0.92, sy);
    ctx.lineTo(sx - u * 0.35, sy);
    ctx.moveTo(sx + u * 0.35, sy);
    ctx.lineTo(sx + u * 0.92, sy);
    ctx.moveTo(sx, sy - u * 0.92);
    ctx.lineTo(sx, sy - u * 0.35);
    ctx.moveTo(sx, sy + u * 0.35);
    ctx.lineTo(sx, sy + u * 0.92);
    ctx.stroke();
    // Radar sweep needle
    if (!isDisabled) {
      const ang = timeSec * 2.8;
      ctx.strokeStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(ang) * u * 0.6, sy + Math.sin(ang) * u * 0.6);
      ctx.stroke();
    }
  } else if (type === 'artillery') {
    ctx.fillRect(sx - u * 0.75, sy + u * 0.22, u * 1.5, u * 0.52);
    ctx.beginPath();
    ctx.arc(sx - u * 0.1, sy + u * 0.1, u * 0.38, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx - u * 0.15, sy + u * 0.05);
    ctx.lineTo(sx + u * 0.82, sy - u * 0.78);
    ctx.lineTo(sx + u * 0.98, sy - u * 0.55);
    ctx.lineTo(sx + u * 0.05, sy + u * 0.24);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'airport') {
    // Crisp asphalt runway strip + dashed center markings + mini aircraft wing cross
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.45);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-u * 0.98, -u * 0.36, u * 1.96, u * 0.72);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(0.8, u * 0.15);
    ctx.setLineDash([u * 0.28, u * 0.22]);
    ctx.beginPath();
    ctx.moveTo(-u * 0.78, 0);
    ctx.lineTo(u * 0.78, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    // Control tower pip
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-u * 0.2, -u * 0.75, u * 0.4, u * 0.3);
    ctx.restore();
  } else {
    // Missile Silo
    ctx.beginPath();
    ctx.moveTo(sx, sy - u * 0.92);
    ctx.lineTo(sx + u * 0.36, sy - u * 0.15);
    ctx.lineTo(sx + u * 0.36, sy + u * 0.55);
    ctx.lineTo(sx + u * 0.75, sy + u * 0.88);
    ctx.lineTo(sx - u * 0.75, sy + u * 0.88);
    ctx.lineTo(sx - u * 0.36, sy + u * 0.55);
    ctx.lineTo(sx - u * 0.36, sy - u * 0.15);
    ctx.closePath();
    ctx.fill();
  }

  // Level badge if upgraded
  if (level > 1) {
    const badgeR = Math.max(5.5, iconR * 0.45);
    const bx = sx + iconR * 0.72;
    const by = sy - iconR * 0.72;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = `800 ${Math.max(7, Math.round(badgeR * 1.25))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${level}`, bx, by + 0.5);
  }

  // EMP disabled flickering ring
  if (isDisabled) {
    ctx.strokeStyle = Math.sin(timeSec * 14) > 0 ? '#38bdf8' : '#7dd3fc';
    ctx.setLineDash([2.5, 2.5]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, iconR + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * Renders realistic railroad tracks between factories, cities, and ports.
 * Includes dark steel double-rails and perpendicular wooden ties/sleepers.
 */
export function drawRailroadTrack(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;

  const nx = -dy / dist;
  const ny = dx / dist;
  const tieSpacing = 7;
  const numTies = Math.floor(dist / tieSpacing);

  ctx.save();
  // 1. Wooden sleeper ties
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.75)';
  ctx.lineWidth = 1.6;
  for (let i = 1; i < numTies; i++) {
    const t = i / numTies;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    ctx.beginPath();
    ctx.moveTo(px - nx * 2.8, py - ny * 2.8);
    ctx.lineTo(px + nx * 2.8, py + ny * 2.8);
    ctx.stroke();
  }

  // 2. Parallel steel rails
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.88)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(x1 - nx * 1.5, y1 - ny * 1.5);
  ctx.lineTo(x2 - nx * 1.5, y2 - ny * 1.5);
  ctx.moveTo(x1 + nx * 1.5, y1 + ny * 1.5);
  ctx.lineTo(x2 + nx * 1.5, y2 + ny * 1.5);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders radioactive green fallout wasteland zones.
 */
export function drawFalloutZone(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radiusPx: number,
  ageSec: number,
  durationSec: number
): void {
  const lifeFrac = Math.max(0, 1 - ageSec / durationSec);
  if (lifeFrac <= 0) return;

  const pulse = Math.sin(ageSec * 3) * 0.08;
  const effAlpha = Math.min(1, lifeFrac * 1.25);

  ctx.save();
  // Vibrant toxic green ground haze
  const grad = ctx.createRadialGradient(sx, sy, radiusPx * 0.08, sx, sy, radiusPx);
  grad.addColorStop(0, `rgba(34, 197, 94, ${0.48 * effAlpha})`);
  grad.addColorStop(0.65, `rgba(22, 163, 74, ${0.32 * effAlpha})`);
  grad.addColorStop(0.92, `rgba(21, 128, 61, ${0.16 * effAlpha})`);
  grad.addColorStop(1, 'rgba(21, 128, 61, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sx, sy, radiusPx, 0, Math.PI * 2);
  ctx.fill();

  // Glowing radioactive boundary line
  ctx.strokeStyle = `rgba(74, 222, 128, ${(0.45 + pulse) * effAlpha})`;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(sx, sy, radiusPx * (0.98 + pulse * 0.5), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center radiation trefoil if zoomed in enough
  if (radiusPx > 16) {
    const iconR = Math.min(12, radiusPx * 0.32);
    ctx.strokeStyle = `rgba(187, 247, 208, ${0.7 * effAlpha})`;
    ctx.fillStyle = `rgba(34, 197, 94, ${0.65 * effAlpha})`;
    ctx.lineWidth = 1.2;
    for (let blade = 0; blade < 3; blade++) {
      const ang = (blade * Math.PI * 2) / 3 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(sx, sy, iconR, ang - 0.45, ang + 0.45);
      ctx.lineTo(sx, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sx, sy, iconR * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
