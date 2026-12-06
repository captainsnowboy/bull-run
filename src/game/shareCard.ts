/**
 * Client-side 1080x1350 editorial PNG Share Card generator for BULL ON CANTON.
 * Draws a crisp poster on an offscreen canvas and shares via Web Share API or downloads PNG.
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
}

export async function buildShareCardBlob(data: ShareCardData): Promise<{ blob: Blob; code: string }> {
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

  // Dark editorial ink backdrop + bronze border
  ctx.fillStyle = '#0E0D0C';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#C97B1A';
  ctx.lineWidth = 14;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = 'rgba(242,178,74,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  // Masthead
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B24A';
  ctx.font = '600 28px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText('THE MEMECOIN RODEO · BULLONCANTON.CC', W / 2, 118);

  ctx.fillStyle = '#E8DFC9';
  ctx.font = '96px Anton, Impact, sans-serif';
  ctx.fillText('BULL ON CANTON', W / 2, 224);

  // Scene preview strip
  const preview = document.createElement('canvas');
  preview.width = 180;
  preview.height = 96;
  drawEnvPreview(preview, data.env);
  ctx.save();
  ctx.strokeStyle = '#C97B1A';
  ctx.lineWidth = 6;
  ctx.drawImage(preview, 96, 266, W - 192, 270);
  ctx.strokeRect(96, 266, W - 192, 270);
  ctx.fillStyle = 'rgba(14,13,12,0.52)';
  ctx.fillRect(96, 266, W - 192, 270);
  ctx.restore();

  // Location & rank badge over preview
  ctx.fillStyle = '#E8DFC9';
  ctx.font = '600 28px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(loc.banner, W / 2, 344);
  ctx.fillStyle = '#F2B24A';
  ctx.font = '56px Anton, Impact, sans-serif';
  ctx.fillText(`RANK: ${rank.title}`, W / 2, 434);
  if (data.isDaily) {
    ctx.fillStyle = '#2FD27A';
    ctx.font = '600 24px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('DAILY SEEDED RUN', W / 2, 492);
  }

  // Hero Score block
  ctx.fillStyle = '#E8DFC9';
  ctx.font = '600 30px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText('OUTRAN THE BEAR FOR', W / 2, 622);

  ctx.fillStyle = '#F2B24A';
  ctx.font = '180px Anton, Impact, sans-serif';
  ctx.fillText(Math.floor(data.score).toLocaleString(), W / 2, 796);

  // Rubber Stamps
  const drawStamp = (label: string, cx: number, cy: number, color: string, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.font = '44px Anton, Impact, sans-serif';
    const tw = ctx.measureText(label).width + 54;
    ctx.fillStyle = 'rgba(14,13,12,0.75)';
    ctx.fillRect(-tw / 2, -36, tw, 72);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(-tw / 2, -36, tw, 72);
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 2);
    ctx.restore();
  };

  if (data.isNewBest) drawStamp('NEW BEST', W * 0.28, 868, '#2FD27A', -0.14);
  if (data.weeklyBeaten) drawStamp('WEEKLY BEATEN', W * 0.72, 868, '#C23B22', 0.12);

  // 4-cell breakdown
  const cells = [
    { label: 'DISTANCE', value: `${Math.floor(data.distanceScore)}` },
    { label: `COINS (MAX x${data.maxCombo})`, value: `${data.coins}` },
    { label: 'CLOSE CALLS', value: `${data.closeCalls}` },
    { label: 'PERFECT ARCS', value: `${data.perfectArcs}` },
  ];
  const cellW = 420;
  const cellH = 112;
  const startX = (W - cellW * 2 - 36) / 2;
  const startY = 948;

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
    ctx.font = '46px Anton, Impact, sans-serif';
    ctx.fillText(cells[i].value, x + cellW / 2, y + 92);
  }

  // Run code + footer disclaimer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B24A';
  ctx.font = '600 26px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText(`RUN ${code}`, W / 2, 1244);

  ctx.fillStyle = 'rgba(232,223,201,0.6)';
  ctx.font = '400 20px "IBM Plex Mono", ui-monospace, monospace';
  ctx.fillText('independent community meme, not affiliated. not financial advice.', W / 2, 1294);

  const blob = await new Promise<Blob>((resolve, reject) => {
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });
  return { blob, code };
}

export async function shareOrDownloadCard(data: ShareCardData): Promise<'shared' | 'downloaded'> {
  const { blob, code } = await buildShareCardBlob(data);
  const fileName = `bull-run-${code.toLowerCase()}.png`;

  try {
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({
        title: 'BULL ON CANTON',
        text: `Outran the bear for ${Math.floor(data.score)} pts on BULL RUN (RUN ${code}).`,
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
