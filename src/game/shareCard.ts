/**
 * Client-side 1080x1350 editorial PNG Share Card generator for BULL RUN.
 * Supports an optional live game canvas snapshot cropped cleanly into the header banner,
 * dedicated non-overlapping stamp band, and Web Share API / PNG download fallback.
 */

import { drawEnvPreview, type EnvName } from './world';
import { getLocationDef, getRankForScore, makeRunCode } from './meta';

export interface ShareCardData {
  score: number;
  distanceScore: number;
  coinScore: number;
  coins: number;
  maxCombo: number;
  closeCalls: number;
  perfectArcs: number;
  env: EnvName;
  isDaily: boolean;
  isNewBest: boolean;
  weeklyBeaten: boolean;
  /** Optional snapshot captured from the live game canvas on CAUGHT_HOLD. */
  sceneSnapshot?: HTMLCanvasElement | null;
}

export async function buildShareCardBlob(
  data: ShareCardData,
): Promise<{ blob: Blob; code: string }> {
  const W = 1080;
  const H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const loc = getLocationDef(data.env);
  const rank = getRankForScore(data.score);
  const code = makeRunCode(data.score, data.coins, data.env, data.isDaily);

  // Editorial ink backdrop + crisp bronze frame
  ctx.fillStyle = '#0E0D0C';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#C97B1A';
  ctx.lineWidth = 14;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = 'rgba(242,178,74,0.32)';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  // Masthead: single-line BULL RUN (RUN in bronze) + single tagline
  ctx.textBaseline = 'alphabetic';
  ctx.font = '106px Anton, Impact, sans-serif';
  const bullW = ctx.measureText('BULL ').width;
  const runW = ctx.measureText('RUN').width;
  const titleStartX = (W - (bullW + runW)) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#E8DFC9';
  ctx.fillText('BULL ', titleStartX, 168);
  ctx.fillStyle = '#C97B1A';
  ctx.fillText('RUN', titleStartX + bullW, 168);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B24A';
  ctx.font = '600 26px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText('RIDE THE BULL. OUTRUN THE BEAR.', W / 2, 214);

  // Scene preview frame: prefer live game snapshot (cover-cropped around the street & bull), else env preview
  const frameX = 88;
  const frameY = 250;
  const frameW = W - 176;
  const frameH = 292;

  ctx.save();
  ctx.beginPath();
  ctx.rect(frameX, frameY, frameW, frameH);
  ctx.clip();

  const snap = data.sceneSnapshot;
  if (snap && snap.width > 0 && snap.height > 0) {
    const srcRatio = snap.width / snap.height;
    const dstRatio = frameW / frameH;
    let sx = 0;
    let sy = 0;
    let sw = snap.width;
    let sh = snap.height;
    if (srcRatio > dstRatio) {
      sw = snap.height * dstRatio;
      sx = Math.max(0, (snap.width - sw) * 0.25);
    } else {
      sh = snap.width / dstRatio;
      // Bias crop vertically toward the road lane & caught bull/bear (~46%..82% of frame)
      sy = Math.max(0, Math.min(snap.height - sh, snap.height * 0.56 - sh * 0.55));
    }
    ctx.drawImage(snap, sx, sy, sw, sh, frameX, frameY, frameW, frameH);
  } else {
    const preview = document.createElement('canvas');
    preview.width = 240;
    preview.height = 110;
    drawEnvPreview(preview, data.env);
    ctx.drawImage(preview, frameX, frameY, frameW, frameH);
  }

  // Dark editorial bottom scrim for legible location & rank bar
  ctx.fillStyle = 'rgba(14,13,12,0.58)';
  ctx.fillRect(frameX, frameY + frameH - 116, frameW, 116);
  ctx.restore();

  ctx.strokeStyle = '#C97B1A';
  ctx.lineWidth = 6;
  ctx.strokeRect(frameX, frameY, frameW, frameH);

  // Location & rank strip cleanly seated at bottom of preview frame
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E8DFC9';
  ctx.font = '600 24px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(
    `${loc.banner}${data.isDaily ? ' · DAILY RUN' : ''}`,
    W / 2,
    frameY + frameH - 72,
  );
  ctx.fillStyle = '#F2B24A';
  ctx.font = '48px Anton, Impact, sans-serif';
  ctx.fillText(`RANK: ${rank.title}`, W / 2, frameY + frameH - 22);

  // Hero score block
  ctx.fillStyle = '#E8DFC9';
  ctx.font = '600 28px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText('OUTRAN THE BEAR FOR', W / 2, 624);

  ctx.fillStyle = '#F2B24A';
  ctx.font = '178px Anton, Impact, sans-serif';
  ctx.fillText(Math.floor(data.score).toLocaleString(), W / 2, 792);

  // Dedicated non-overlapping rubber stamp band (y = 874)
  const drawStamp = (label: string, cx: number, cy: number, color: string, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.font = '40px Anton, Impact, sans-serif';
    const tw = ctx.measureText(label).width + 48;
    ctx.fillStyle = 'rgba(14,13,12,0.88)';
    ctx.fillRect(-tw / 2, -32, tw, 64);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(-tw / 2, -32, tw, 64);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 2);
    ctx.restore();
  };

  if (data.isNewBest && data.weeklyBeaten) {
    drawStamp('NEW BEST', W * 0.29, 872, '#2FD27A', -0.09);
    drawStamp('WEEKLY BEATEN', W * 0.71, 872, '#C23B22', 0.08);
  } else if (data.isNewBest) {
    drawStamp('NEW BEST', W * 0.5, 872, '#2FD27A', -0.07);
  } else if (data.weeklyBeaten) {
    drawStamp('WEEKLY BEATEN', W * 0.5, 872, '#C23B22', 0.07);
  }

  // 4-cell breakdown (cleanly spaced below stamp band)
  const cells = [
    { label: 'DISTANCE', value: `${Math.floor(data.distanceScore)}` },
    { label: `COINS (MAX x${data.maxCombo})`, value: `${data.coins}` },
    { label: 'CLOSE CALLS', value: `${data.closeCalls}` },
    { label: 'PERFECT ARCS', value: `${data.perfectArcs}` },
  ];
  const cellW = 430;
  const cellH = 114;
  const startX = (W - cellW * 2 - 36) / 2;
  const startY = 956;

  for (let i = 0; i < cells.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = startX + col * (cellW + 36);
    const y = startY + row * (cellH + 24);
    ctx.fillStyle = '#181614';
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = '#C97B1A';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, cellW, cellH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#C97B1A';
    ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(cells[i].label, x + cellW / 2, y + 40);
    ctx.fillStyle = '#E8DFC9';
    ctx.font = '48px Anton, Impact, sans-serif';
    ctx.fillText(cells[i].value, x + cellW / 2, y + 94);
  }

  // Clean Run code footer (no disclaimers or extra brands)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B24A';
  ctx.font = '600 28px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(`BULL RUN · RUN ${code}`, W / 2, 1264);

  const blob = await new Promise<Blob>((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });
  return { blob, code };
}

export async function shareOrDownloadCard(
  data: ShareCardData,
): Promise<'shared' | 'downloaded'> {
  const { blob, code } = await buildShareCardBlob(data);
  const rank = getRankForScore(data.score);
  const fileName = `bull-run-${code.toLowerCase()}.png`;

  try {
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({
        title: 'BULL RUN',
        text: `Outran the bear for ${Math.floor(data.score).toLocaleString()} pts (${rank.title}) on BULL RUN · RUN ${code}`,
        files: [file],
      });
      return 'shared';
    }
  } catch {
    // Fall back to download if user cancels or share fails
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
