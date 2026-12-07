import type { AssetManager } from './assets';
import type { ClipDef, ClipKey } from './types';
import { WorldRenderer, type EnvName, type Surface } from './world';
import { drawObstacle, isOverheadObstacle } from './obstacles';
import { drawCandleTrail, drawDebris, drawPickup, drawPopups } from './pickups';
import {
  clipPxScale,
  clipWorldW,
  computeBullSquash,
  computeCameraOffset,
  getBearChaseX,
  getBearWorldScale,
  getBullAnchorX,
  getDrawScale,
  getGroundY,
  getRedVignetteAlpha,
  getWhiteFlashAlpha,
  liftAtScaled,
  liftAtWorld,
  shouldHideSeparateBear,
  type SimulationState,
} from './simulation';

export interface RenderOptions {
  showAnchorAndGround: boolean;
  showHitbox: boolean;
}

function snapDev(cssVal: number, dpr: number): number {
  return Math.round(cssVal * dpr) / dpr;
}

/**
 * Crisp Canvas 2D renderer.
 * - Pre-renders parallax world layers at device resolution on load/resize/env change.
 * - Uses pxScale draw sizing so fhd, hd, and sd render at identical world size.
 * - Snaps sprite destination x and y to whole device pixels.
 * - Zero per-frame heap allocations, zero per-frame gradients or shadowBlur.
 */
/** How much bigger the baked bull+bear catch clips are drawn at the moment of the catch. */
const CATCH_ZOOM = 1.4;
const INK_FLAG = '#0E0D0C';

export class RunnerRenderer {
  private catchBlend = 0;
  private bearFade = 0;
  private lastBearX = 0;
  private lastBearFrame = 0;
  private lastBearNow = 0;

  private assets: AssetManager;
  readonly world = new WorldRenderer();
  private lastWeatherMs = 0;

  private cachedVignetteGrad: CanvasGradient | null = null;
  private cachedVigW = -1;
  private cachedVigH = -1;

  // Reusable offscreen buffer for crisp white silhouette flash
  private flashCanvas: HTMLCanvasElement;
  private flashCtx: CanvasRenderingContext2D | null;

  // Pre-allocated scratch objects
  private camOffsetOut = { x: 0, y: 0 };
  private squashOut = { sx: 1, sy: 1 };

  constructor(assets: AssetManager) {
    this.assets = assets;
    this.flashCanvas = document.createElement('canvas');
    this.flashCanvas.width = 768;
    this.flashCanvas.height = 512;
    this.flashCtx = this.flashCanvas.getContext('2d');
  }

  setEnv(env: EnvName): void {
    this.world.setEnv(env);
  }

  getSurface(): Surface {
    return this.world.getSurface();
  }

  render(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    alpha: number,
    dprUsed: number,
    opts: RenderOptions,
  ): void {
    const w = sim.viewportW;
    const h = sim.viewportH;
    const yGround = snapDev(getGroundY(sim), dprUsed);
    const bullAnchorX = getBullAnchorX(sim, alpha);
    sim.surface = this.world.getSurface();
    const isDark = this.world.isDarkPalette();
    const worldScale = getDrawScale(sim);
    const bullWidthPx = clipWorldW(sim.clips.run) * worldScale;
    const nowSec = performance.now() / 1000;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const interpScroll =
      sim.prevScrollDistance + (sim.scrollDistance - sim.prevScrollDistance) * alpha;
    const interpZoom = sim.prevCameraZoom + (sim.cameraZoom - sim.prevCameraZoom) * alpha;

    computeCameraOffset(sim, alpha, this.camOffsetOut);
    const camX = snapDev(this.camOffsetOut.x, dprUsed);
    const camY = snapDev(this.camOffsetOut.y, dprUsed);

    ctx.save();
    // Smooth zoom during Charge centered around the bull's neighborhood
    if (Math.abs(interpZoom - 1) > 0.001) {
      const zcx = bullAnchorX;
      const zcy = yGround - 80 * worldScale;
      ctx.translate(zcx, zcy);
      ctx.scale(interpZoom, interpZoom);
      ctx.translate(-zcx, -zcy);
    }
    if (camX !== 0 || camY !== 0) {
      ctx.translate(camX, camY);
    }

    // 1. Pre-rendered world (Wall Street or Dust Road)
    this.world.draw(ctx, w, h, yGround, interpScroll, dprUsed, nowSec);

    // 2. Speed streaks (white, or bronze-gold with 15,000-pt unlock / Charge)
    this.drawSpeedStreaks(ctx, sim, alpha, yGround, dprUsed);

    // 3. Test box (debug tool)
    if (sim.testBox.active) {
      const boxX = snapDev(
        sim.testBox.prevX + (sim.testBox.x - sim.testBox.prevX) * alpha,
        dprUsed,
      );
      this.drawTestBox(
        ctx,
        boxX,
        snapDev(sim.testBox.y, dprUsed),
        sim.testBox.w,
        sim.testBox.h,
        sim.testBox.kind,
      );
    }

    // 4. Pooled obstacles (3D ground hurdles & hanging overhead hazards)
    const obs = sim.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (!o.active) continue;
      const ix = snapDev(o.prevX + (o.x - o.prevX) * alpha, dprUsed);
      const sx = o.x;
      o.x = ix;
      const overhead = isOverheadObstacle(o.kind);
      if (overhead) {
        // Subtle projected shadow on the road lane directly beneath hanging hazards
        this.drawGroundShadow(ctx, ix + o.w * 0.5, yGround, o.w * 0.65, 0.72);
      } else {
        // Crisp 3D contact shadow under ground hurdles
        this.drawGroundShadow(ctx, ix + o.w * 0.5, yGround, o.w * 1.35, 0);
      }
      drawObstacle(ctx, o, worldScale, isDark);
      o.x = sx;
    }

    // 4a. Best-distance flag planted on the road (taunts you from far away)
    this.drawBestFlag(ctx, sim, bullAnchorX, yGround, worldScale, alpha, nowSec);

    // 4b. Pooled pickups (coins, Gold Bars, Shield, Magnet)
    const pickups = sim.pickups;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (!p.active) continue;
      const ix = snapDev(p.prevX + (p.x - p.prevX) * alpha, dprUsed);
      const iy = snapDev(p.prevY + (p.y - p.prevY) * alpha, dprUsed);
      drawPickup(ctx, p, ix, iy, worldScale, isDark);
    }

    // 4c. Green candle trail unlock particles (behind bull)
    drawCandleTrail(ctx, sim.candlePool, alpha, worldScale);

    // 5. Chasing bear (bear-run) — hidden during any hasBear clip.
    //    The chase bear is drawn bigger than the bear baked into the swipe/caught clips, so on hand-over
    //    it cross-fades out over ~0.22 s instead of popping.
    const fadeDt = Math.min(0.05, Math.max(0, nowSec - this.lastBearNow));
    this.lastBearNow = nowSec;
    if (shouldHideSeparateBear(sim) && this.bearFade > 0.01) {
      const bearRunClip = sim.clips['bear-run'];
      const bearBitmap = this.assets.getBitmap('bear-run');
      if (bearBitmap) {
        this.bearFade = Math.max(0, this.bearFade - fadeDt / 0.22);
        ctx.globalAlpha = this.bearFade * this.bearFade;
        this.drawClipFrame(ctx, bearBitmap, bearRunClip, this.lastBearFrame, this.lastBearX, yGround, getBearWorldScale(sim), dprUsed);
        ctx.globalAlpha = 1;
      }
    }
    if (!shouldHideSeparateBear(sim)) {
      this.bearFade = 1;
      const bearRunClip = sim.clips['bear-run'];
      const bearBitmap = this.assets.getBitmap('bear-run');
      if (bearBitmap) {
        const bearWorldScale = getBearWorldScale(sim);
        const chaseX = getBearChaseX(sim, alpha);
        const bearHalfW = clipWorldW(bearRunClip) * bearWorldScale * 0.55;
        if (chaseX + bearHalfW > -20) {
          this.drawGroundShadow(
            ctx,
            chaseX,
            yGround,
            clipWorldW(bearRunClip) * bearWorldScale * 0.56,
            0,
          );
          this.lastBearX = chaseX;
          this.lastBearFrame = sim.bearRunFrameIndex;
          this.drawClipFrame(
            ctx,
            bearBitmap,
            bearRunClip,
            sim.bearRunFrameIndex,
            chaseX,
            yGround,
            bearWorldScale,
            dprUsed,
          );
        }
      }
    }

    // 6. Charge trailing afterimages (3 ghostly bronze-tinted silhouettes behind bull)
    if (sim.chargeTimer > 0) {
      for (let i = 0; i < sim.afterimages.length; i++) {
        const a = sim.afterimages[i];
        if (!a.active) continue;
        const bmp = this.assets.getBitmap(a.clip);
        if (!bmp) continue;
        const op = (1 - a.age / a.maxAge) * 0.34;
        if (op <= 0.02) continue;
        ctx.globalAlpha = op;
        this.drawClipFrame(ctx, bmp, sim.clips[a.clip], a.frame, a.x, yGround, worldScale, dprUsed);
      }
      ctx.globalAlpha = 1;
    }

    // 7. Active bull (or combined bull+bear) clip
    let drawKey: ClipKey = sim.activeClip;
    let drawBitmap = this.assets.getBitmap(drawKey);
    let drawFrame = sim.frameIndex;
    if (!drawBitmap) {
      drawKey = 'run';
      drawBitmap = this.assets.getBitmap('run');
      drawFrame = 0;
    }
    const drawClip = sim.clips[drawKey];

    const liftWorld = liftAtWorld(drawClip, drawFrame);
    const liftNorm = Math.min(1, Math.max(0, liftWorld / sim.jumpMaxLiftWorld));
    // Catch "push-in": the baked bull+bear swipe/caught clips are drawn at the bull's size with a bear the
    // same size as the bull, which looks small next to the big chase bear. Ease them up (and slide the pair
    // toward screen centre so the bear still fits) so the confrontation feels like a camera punch-in.
    const wantCatch = drawClip.hasBear ? 1 : 0;
    this.catchBlend += (wantCatch - this.catchBlend) * Math.min(1, fadeDt * (wantCatch ? 11 : 16));
    if (Math.abs(wantCatch - this.catchBlend) < 0.004) this.catchBlend = wantCatch;
    let catchZ = 1;
    let catchShift = 0;
    if (this.catchBlend > 0.001) {
      const pxs = clipPxScale(drawClip);
      const leftExt = (drawClip.anchor[0] / pxs) * worldScale;
      const rightExt = ((drawClip.fw - drawClip.anchor[0]) / pxs) * worldScale;
      const zWanted = CATCH_ZOOM;
      const zFit = (w - 20) / Math.max(1, leftExt + rightExt);
      const zFull = Math.max(1, Math.min(zWanted, zFit));
      catchZ = 1 + (zFull - 1) * this.catchBlend;
      const needAnchor = leftExt * zFull * 0.95 + 10;
      const maxAnchor = w - 8 - rightExt * zFull;
      const targetAnchor = Math.max(bullAnchorX, Math.min(needAnchor, maxAnchor));
      catchShift = (targetAnchor - bullAnchorX) * this.catchBlend;
    }
    const shadowW = (drawClip.hasBear ? bullWidthPx * 0.95 : bullWidthPx * 0.7) * catchZ;
    const shadowCenterX =
      (drawClip.hasBear ? bullAnchorX - bullWidthPx * 0.14 * catchZ : bullAnchorX) + catchShift;
    this.drawGroundShadow(ctx, shadowCenterX, yGround, shadowW, liftNorm);

    // Power-up / unlock auras centered on bull body (behind sprite for clean silhouette)
    const auraCx = bullAnchorX;
    const auraCy = sim.hitbox.y + sim.hitbox.h * 0.5;
    const auraR = Math.max(sim.hitbox.w, sim.hitbox.h) * 0.62;
    const aliveBull = sim.state !== 'CAUGHT' && sim.state !== 'CAUGHT_HOLD';

    if (aliveBull && sim.magnetTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#2FD27A';
      ctx.lineWidth = Math.max(2.5, 3.5 * worldScale);
      ctx.setLineDash([10 * worldScale, 8 * worldScale]);
      ctx.lineDashOffset = -nowSec * 60;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.ellipse(auraCx, auraCy, auraR * 1.18, auraR * 0.98, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (aliveBull && sim.hasShield) {
      ctx.save();
      ctx.fillStyle = 'rgba(242,178,74,0.12)';
      ctx.strokeStyle = '#F2B24A';
      ctx.lineWidth = Math.max(3, 4 * worldScale);
      ctx.beginPath();
      ctx.ellipse(auraCx, auraCy, auraR * 1.08, auraR * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (aliveBull && sim.chargeTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#F2B24A';
      ctx.lineWidth = Math.max(3.5, 5 * worldScale);
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(auraCx + auraR * 0.35, auraCy, auraR * 0.88, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#C97B1A';
      ctx.lineWidth = Math.max(2, 3 * worldScale);
      ctx.beginPath();
      ctx.arc(auraCx + auraR * 0.5, auraCy, auraR * 0.98, -0.75, 0.75);
      ctx.stroke();
      ctx.restore();
    }

    if (drawBitmap) {
      computeBullSquash(sim, alpha, this.squashOut);
      const needSquash = this.squashOut.sx !== 1 || this.squashOut.sy !== 1;
      const flashAlpha = getWhiteFlashAlpha(sim, alpha);
      const snappedAnchorX = snapDev(bullAnchorX, dprUsed);
      const catchXform = catchZ !== 1 || catchShift !== 0;
      if (catchXform) {
        ctx.save();
        ctx.translate(snappedAnchorX + catchShift, yGround);
        ctx.scale(catchZ, catchZ);
        ctx.translate(-snappedAnchorX, -yGround);
      }

      if (needSquash) {
        ctx.save();
        ctx.translate(snappedAnchorX, yGround);
        ctx.scale(this.squashOut.sx, this.squashOut.sy);
        ctx.translate(-snappedAnchorX, -yGround);
        this.drawClipFrame(
          ctx,
          drawBitmap,
          drawClip,
          drawFrame,
          snappedAnchorX,
          yGround,
          worldScale,
          dprUsed,
        );
        if (flashAlpha > 0.01) {
          this.drawWhiteFlashOverlay(
            ctx,
            drawBitmap,
            drawClip,
            drawFrame,
            snappedAnchorX,
            yGround,
            worldScale,
            dprUsed,
            flashAlpha,
          );
        }
        ctx.restore();
      } else {
        this.drawClipFrame(
          ctx,
          drawBitmap,
          drawClip,
          drawFrame,
          snappedAnchorX,
          yGround,
          worldScale,
          dprUsed,
        );
        if (flashAlpha > 0.01) {
          this.drawWhiteFlashOverlay(
            ctx,
            drawBitmap,
            drawClip,
            drawFrame,
            snappedAnchorX,
            yGround,
            worldScale,
            dprUsed,
            flashAlpha,
          );
        }
      }
      if (catchXform) ctx.restore();
    }

    // 8. Pooled dust particles, smashed obstacle debris, and floating score popups
    this.drawDust(ctx, sim, alpha);
    drawDebris(ctx, sim.debrisPool, alpha, worldScale);
    drawPopups(ctx, sim.popupPool, alpha, worldScale);

    // 8b. Near sidewalk stone slabs, dark controls apron & thin foreground props IN FRONT of bull (1.24x)
    this.world.drawForeground(ctx, w, h, interpScroll, dprUsed);

    // 9. Debug overlays
    if (opts.showAnchorAndGround) {
      this.drawAnchorAndGround(ctx, sim, bullAnchorX, yGround, alpha);
    }
    if (opts.showHitbox) {
      this.drawHitboxOverlay(ctx, sim, bullAnchorX, yGround, worldScale, alpha);
    }

    ctx.restore();

    // 9a. Film layer: grade, light shafts, vignette (single pre-rendered drawImage)
    this.world.drawCinematic(ctx, w, h);
    this.drawMarketOverlay(ctx, sim, w, h);

    // 9b. Screen-space amber chevron warning ~0.8 s before hanging overhead hazards enter from the right
    this.drawOverheadWarnings(ctx, sim, alpha, w, nowSec);

    // 10. Screen-space weather (rain/lightning on storm/mud, drifting haze on dust)
    const nowMs = performance.now();
    const wdt = this.lastWeatherMs ? Math.min(0.1, (nowMs - this.lastWeatherMs) / 1000) : 0.016;
    this.lastWeatherMs = nowMs;
    this.world.drawWeather(ctx, w, h, interpScroll, nowMs / 1000, wdt);

    // 11. Screen-space red danger vignette & claw swipe flash
    let redAlpha = getRedVignetteAlpha(sim, alpha);
    const inPlay =
      sim.state === 'RUN' ||
      sim.state === 'JUMP' ||
      sim.state === 'DUCK' ||
      sim.state === 'STUMBLE' ||
      sim.state === 'SWIPE';
    if (inPlay) {
      const gapNow = sim.prevGap + (sim.gap - sim.prevGap) * alpha;
      const prox = Math.min(1, Math.max(0, (0.5 - gapNow) / 0.5));
      if (prox > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(nowSec * Math.PI * 2 * (1.1 + 2.4 * prox));
        const danger = prox * (0.22 + 0.3 * pulse);
        if (danger > redAlpha) redAlpha = danger;
      }
    }
    if (redAlpha > 0.01) {
      this.drawRedVignette(ctx, w, h, redAlpha);
    }
  }

  private drawSpeedStreaks(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    alpha: number,
    yGround: number,
    dpr: number,
  ): void {
    const speedFade = Math.min(1, sim.scrollSpeed / 200);
    if (speedFade <= 0.02) return;
    const bursting = sim.speedBurstTimer > 0;
    const isBronze = sim.unlocks.bronzeStreak || sim.chargeTimer > 0;
    ctx.fillStyle = bursting ? '#2FD27A' : isBronze ? '#F2B24A' : '#ffffff';
    const burstBoost = bursting ? 0.28 * Math.min(1, sim.speedBurstTimer / 0.6) : 0;
    ctx.globalAlpha = Math.min(0.75, (isBronze ? 0.42 : 0.22) * speedFade + burstBoost);
    const streaks = sim.speedStreaks;
    const thickness = sim.chargeTimer > 0 || bursting ? 3 : 2;
    const lenMult = sim.chargeTimer > 0 ? 1.45 : bursting ? 1.65 : 1;
    for (let i = 0; i < streaks.length; i++) {
      const s = streaks[i];
      const x = snapDev(s.prevX + (s.x - s.prevX) * alpha, dpr);
      const y = snapDev(s.yFrac * yGround, dpr);
      ctx.fillRect(x, y, s.length * lenMult, thickness);
    }
    ctx.globalAlpha = 1;
  }

  /** Checkered flag + BEST plate planted on the road at your best distance (metres). */
  private drawBestFlag(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    bullAnchorX: number,
    yGround: number,
    ws: number,
    alpha: number,
    nowSec: number,
  ): void {
    if (sim.bestDistance <= 20) return; // negative = already passed this run
    const w = sim.viewportW;
    const dist = sim.prevDistanceForFlag + (sim.distanceScore - sim.prevDistanceForFlag) * alpha;
    const x = bullAnchorX + (sim.bestDistance - dist) * 22 * ws;
    if (x < -40 || x > w + 60) return;
    const poleH = 120 * ws;
    const cell = 7 * ws;
    ctx.save();
    // finish line across the lane
    ctx.fillStyle = 'rgba(232,223,201,0.85)';
    ctx.fillRect(x - 3 * ws, yGround - 14 * ws, 6 * ws, 26 * ws);
    ctx.fillStyle = INK_FLAG;
    for (let i = 0; i < 4; i++) {
      if (i % 2 === 0) ctx.fillRect(x - 3 * ws, yGround - 14 * ws + i * 6.5 * ws, 3 * ws, 6.5 * ws);
      else ctx.fillRect(x, yGround - 14 * ws + i * 6.5 * ws, 3 * ws, 6.5 * ws);
    }
    // pole
    ctx.fillStyle = INK_FLAG;
    ctx.fillRect(x - 1.5 * ws, yGround - poleH, 3 * ws, poleH);
    // waving checker flag
    const wave = Math.sin(nowSec * 7) * 2 * ws;
    for (let cy = 0; cy < 3; cy++) {
      for (let cx = 0; cx < 4; cx++) {
        ctx.fillStyle = (cx + cy) % 2 === 0 ? INK_FLAG : '#F4F0E4';
        ctx.fillRect(x + 1.5 * ws + cx * cell, yGround - poleH + cy * cell + Math.sin(cx * 1.3 + nowSec * 7) * 1.5 * ws + wave * 0.2, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = INK_FLAG;
    ctx.lineWidth = Math.max(1.5, 2 * ws);
    ctx.strokeRect(x + 1.5 * ws, yGround - poleH, cell * 4, cell * 3);
    // BEST plate
    ctx.fillStyle = INK_FLAG;
    const pw = 34 * ws;
    ctx.fillRect(x - pw / 2, yGround - poleH - 16 * ws, pw, 13 * ws);
    ctx.fillStyle = '#F2B24A';
    ctx.font = `600 ${Math.max(8, 9 * ws)}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BEST', x, yGround - poleH - 9.5 * ws);
    ctx.restore();
  }

  private marketCv: HTMLCanvasElement | null = null;
  private marketKey = '';

  /** Gold edge glow + tint while BULL MARKET is on (pre-rendered, one blit). */
  private drawMarketOverlay(ctx: CanvasRenderingContext2D, sim: SimulationState, w: number, h: number): void {
    if (sim.bullMarketTimer <= 0) return;
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (!this.marketCv || this.marketKey !== key) {
      const cv = document.createElement('canvas');
      cv.width = Math.max(2, Math.round(w * 0.4));
      cv.height = Math.max(2, Math.round(h * 0.4));
      const c = cv.getContext('2d');
      if (c) {
        c.scale(0.4, 0.4);
        c.fillStyle = 'rgba(242,178,74,0.07)';
        c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w / 2, h * 0.5, Math.min(w, h) * 0.3, w / 2, h * 0.5, Math.max(w, h) * 0.75);
        g.addColorStop(0, 'rgba(242,178,74,0)');
        g.addColorStop(1, 'rgba(242,178,74,0.42)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
      this.marketCv = cv;
      this.marketKey = key;
    }
    const t = sim.bullMarketTimer;
    const a = Math.max(0, Math.min(1, (10 - t) / 0.4, t / 0.6));
    ctx.globalAlpha = a;
    ctx.drawImage(this.marketCv, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  /** Pulsing amber chevron warning at right edge ~0.85 s before hanging overhead hazards enter. */
  private drawOverheadWarnings(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    alpha: number,
    w: number,
    nowSec: number,
  ): void {
    if (sim.scrollSpeed < 30) return;
    const obs = sim.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (!o.active || !isOverheadObstacle(o.kind)) continue;
      const ix = o.prevX + (o.x - o.prevX) * alpha;
      // Show while approaching from off-screen right (~0.85 s lead time until leading edge enters view)
      const distOffRight = ix - w;
      if (distOffRight < -24) continue;
      const eta = distOffRight / sim.scrollSpeed;
      if (eta > 0.9) continue;

      const cy = Math.max(76, Math.min(sim.viewportH * 0.54, o.y + o.h * 0.55));
      const pulse = 0.62 + 0.38 * Math.sin(nowSec * 20);
      const rx = w - 12;

      ctx.save();
      ctx.globalAlpha = pulse;
      // Dark ink pill with bronze/amber outline
      ctx.fillStyle = 'rgba(14,13,12,0.88)';
      ctx.strokeStyle = '#F2B24A';
      ctx.lineWidth = 2.5;
      ctx.fillRect(rx - 52, cy - 16, 46, 32);
      ctx.strokeRect(rx - 52, cy - 16, 46, 32);

      // Amber double chevron pointing left + tiny DUCK cue
      ctx.strokeStyle = '#F2B24A';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(rx - 17, cy - 7);
      ctx.lineTo(rx - 24, cy);
      ctx.lineTo(rx - 17, cy + 7);
      ctx.moveTo(rx - 26, cy - 7);
      ctx.lineTo(rx - 33, cy);
      ctx.lineTo(rx - 26, cy + 7);
      ctx.stroke();

      ctx.fillStyle = '#E8DFC9';
      ctx.font = '600 9px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('DUCK', rx - 29, cy + 19);
      ctx.restore();
      break; // one clear indicator at a time
    }
  }

  private drawGroundShadow(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    yGround: number,
    baseWidth: number,
    liftNorm: number,
  ): void {
    this.world.drawShadow(ctx, centerX, yGround, baseWidth, liftNorm);
  }

  private drawClipFrame(
    ctx: CanvasRenderingContext2D,
    bitmap: ImageBitmap,
    clip: ClipDef,
    frameIndex: number,
    anchorScreenX: number,
    anchorScreenY: number,
    worldScale: number,
    dpr: number,
  ): void {
    const idx =
      frameIndex < 0 ? 0 : frameIndex >= clip.frames ? clip.frames - 1 : frameIndex | 0;
    const col = idx % clip.cols;
    const row = (idx / clip.cols) | 0;
    const sx = col * clip.fw;
    const sy = row * clip.fh;

    const px = clipPxScale(clip);
    const drawW = (clip.fw / px) * worldScale;
    const drawH = (clip.fh / px) * worldScale;
    const anchorCssX = (clip.anchor[0] / px) * worldScale;
    const anchorCssY = (clip.anchor[1] / px) * worldScale;

    const dx = snapDev(anchorScreenX - anchorCssX, dpr);
    const dy = snapDev(anchorScreenY - anchorCssY, dpr);

    ctx.drawImage(bitmap, sx, sy, clip.fw, clip.fh, dx, dy, drawW, drawH);
  }

  private drawWhiteFlashOverlay(
    ctx: CanvasRenderingContext2D,
    bitmap: ImageBitmap,
    clip: ClipDef,
    frameIndex: number,
    anchorScreenX: number,
    anchorScreenY: number,
    worldScale: number,
    dpr: number,
    flashAlpha: number,
  ): void {
    const fctx = this.flashCtx;
    if (!fctx) return;

    if (clip.fw > this.flashCanvas.width || clip.fh > this.flashCanvas.height) {
      this.flashCanvas.width = Math.max(this.flashCanvas.width, clip.fw);
      this.flashCanvas.height = Math.max(this.flashCanvas.height, clip.fh);
    }

    const idx =
      frameIndex < 0 ? 0 : frameIndex >= clip.frames ? clip.frames - 1 : frameIndex | 0;
    const col = idx % clip.cols;
    const row = (idx / clip.cols) | 0;
    const sx = col * clip.fw;
    const sy = row * clip.fh;

    fctx.globalCompositeOperation = 'source-over';
    fctx.clearRect(0, 0, clip.fw, clip.fh);
    fctx.drawImage(bitmap, sx, sy, clip.fw, clip.fh, 0, 0, clip.fw, clip.fh);
    fctx.globalCompositeOperation = 'source-atop';
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, clip.fw, clip.fh);
    fctx.globalCompositeOperation = 'source-over';

    const px = clipPxScale(clip);
    const drawW = (clip.fw / px) * worldScale;
    const drawH = (clip.fh / px) * worldScale;
    const dx = snapDev(anchorScreenX - (clip.anchor[0] / px) * worldScale, dpr);
    const dy = snapDev(anchorScreenY - (clip.anchor[1] / px) * worldScale, dpr);

    ctx.globalAlpha = flashAlpha * 0.85;
    ctx.drawImage(this.flashCanvas, 0, 0, clip.fw, clip.fh, dx, dy, drawW, drawH);
    ctx.globalAlpha = 1;
  }

  private drawRedVignette(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    redAlpha: number,
  ): void {
    if (!this.cachedVignetteGrad || this.cachedVigW !== w || this.cachedVigH !== h) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const innerR = Math.min(w, h) * 0.34;
      const outerR = Math.hypot(cx, cy);
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(194, 59, 34, 0)');
      grad.addColorStop(0.7, 'rgba(194, 59, 34, 0.28)');
      grad.addColorStop(1, 'rgba(194, 59, 34, 0.72)');
      this.cachedVignetteGrad = grad;
      this.cachedVigW = w;
      this.cachedVigH = h;
    }

    ctx.save();
    ctx.globalAlpha = redAlpha;
    ctx.fillStyle = this.cachedVignetteGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  private drawTestBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    kind: 'low' | 'high',
  ): void {
    if (kind === 'low') {
      const wickW = Math.max(2, w * 0.12);
      const cx = x + w / 2;
      const wick = h * 0.55;
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(cx - wickW / 2, y - wick, wickW, wick + h);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(x + w * 0.12, y + 2, w * 0.18, h - 4);
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      return;
    }
    const cx = x + w / 2;
    ctx.strokeStyle = '#3b2f24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.2, -10);
    ctx.lineTo(x + w * 0.2, y + 3);
    ctx.moveTo(x + w * 0.8, -10);
    ctx.lineTo(x + w * 0.8, y + 3);
    ctx.stroke();
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.max(10, Math.min(h * 0.5, w * 0.26))}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SELL', cx, y + h * 0.54);
  }

  private drawDust(ctx: CanvasRenderingContext2D, sim: SimulationState, alpha: number): void {
    const pool = sim.dustPool;
    const bronze = sim.unlocks.bronzeDust;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      // Strict surface guard: tan hoof/burst dust renders ONLY on 'dust' surface
      if ((p.kind === 'hoof' || p.kind === 'burst') && sim.surface !== 'dust') continue;
      const t = p.age / p.maxAge;
      let fill = bronze ? (i % 2 ? '#C97B1A' : '#DF9B46') : i % 2 ? '#DFBE8E' : '#C89E6B';
      let baseOpacity = p.kind === 'hoof' ? 0.58 : 0.7;
      let r = p.kind === 'hoof' ? p.radius * (0.7 + t * 1.4) : p.radius * (0.7 + t * 1.15);
      if (p.kind === 'grit') {
        fill = t < 0.4 ? '#f2f2f0' : '#8d939c';
        baseOpacity = 0.95;
        r = p.radius * (1 - t * 0.5);
      } else if (p.kind === 'mud') {
        fill = i % 2 ? '#4a3220' : '#6a4a2f';
        baseOpacity = 0.95;
        r = p.radius * (1 - t * 0.35);
      } else if (p.kind === 'splash') {
        fill = '#d8e6f2';
        baseOpacity = 0.85;
        r = p.radius * (1 - t * 0.4);
      }
      const opacity = (t < 0.65 ? 1 : (1 - t) / 0.35) * baseOpacity;
      if (opacity <= 0.01) continue;
      const px = p.prevX + (p.x - p.prevX) * alpha;
      const py = p.prevY + (p.y - p.prevY) * alpha;
      ctx.fillStyle = fill;
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawAnchorAndGround(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    xA: number,
    yGround: number,
    alpha: number,
  ): void {
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, yGround);
    ctx.lineTo(sim.viewportW, yGround);
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xA - 12, yGround);
    ctx.lineTo(xA + 12, yGround);
    ctx.moveTo(xA, yGround - 12);
    ctx.lineTo(xA, yGround + 12);
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(xA, yGround, 3.5, 0, Math.PI * 2);
    ctx.fill();

    if (!shouldHideSeparateBear(sim) && sim.gap < 0.95) {
      const bx = getBearChaseX(sim, alpha);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - 10, yGround);
      ctx.lineTo(bx + 10, yGround);
      ctx.moveTo(bx, yGround - 10);
      ctx.lineTo(bx, yGround + 10);
      ctx.stroke();
    }
  }

  private drawHitboxOverlay(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    xA: number,
    yGround: number,
    worldScale: number,
    alpha: number,
  ): void {
    const hb = sim.hitbox;
    ctx.fillStyle =
      sim.invulnTimer > 0 ? 'rgba(250, 204, 21, 0.20)' : 'rgba(34, 197, 94, 0.16)';
    ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
    ctx.strokeStyle = sim.invulnTimer > 0 ? '#facc15' : '#22c55e';
    ctx.lineWidth = 2;
    ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);

    if (sim.state === 'JUMP') {
      const liftPx = liftAtScaled(sim.clips.jump, sim.frameIndex, worldScale);
      if (liftPx > 1) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xA, yGround);
        ctx.lineTo(xA, yGround - liftPx);
        ctx.stroke();

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`lift ${Math.round(liftPx)}px`, xA + 6, yGround - 4);
      }
    }

    if (sim.testBox.active) {
      const boxX = sim.testBox.prevX + (sim.testBox.x - sim.testBox.prevX) * alpha;
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, sim.testBox.y, sim.testBox.w, sim.testBox.h);
    }
  }
}
