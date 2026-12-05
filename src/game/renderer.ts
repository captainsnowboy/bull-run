import type { AssetManager } from './assets';
import type { ClipDef, ClipKey } from './types';
import { WorldRenderer, type EnvName, type Surface } from './world';
import { drawObstacle } from './obstacles';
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

interface BuildingBlock {
  offsetX: number;
  width: number;
  heightFrac: number;
}

interface ParallaxLayerCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  spanCss: number;
  heightCss: number;
  dpr: number;
}

function buildBlockStrip(
  count: number,
  minW: number,
  maxW: number,
  minH: number,
  maxH: number,
  gap: number,
  seed: number,
): { blocks: BuildingBlock[]; totalSpan: number } {
  let s = seed | 0;
  const rand = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };

  const blocks: BuildingBlock[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const width = Math.round(minW + rand() * (maxW - minW));
    const heightFrac = minH + rand() * (maxH - minH);
    blocks.push({ offsetX: cursor, width, heightFrac });
    cursor += width + gap + Math.round(rand() * gap);
  }
  return { blocks, totalSpan: cursor };
}

function snapDev(cssVal: number, dpr: number): number {
  return Math.round(cssVal * dpr) / dpr;
}

/**
 * Step 1C Crisp Canvas 2D renderer.
 * - Pre-renders parallax world layers at device resolution (dprUsed) on load/resize.
 * - Uses pxScale draw sizing so hd and sd render at identical world size.
 * - Snaps every sprite destination x and y to whole device pixels.
 * - Zero per-frame heap allocations.
 */
export class RunnerRenderer {
  private assets: AssetManager;
  readonly world = new WorldRenderer();
  private lastWeatherMs = 0;
  private farStrip = buildBlockStrip(14, 56, 130, 0.22, 0.5, 16, 0x51a7b3);
  private midStrip = buildBlockStrip(12, 64, 150, 0.14, 0.34, 22, 0x9b2c4e);

  // Offscreen device-resolution cached parallax strips
  private farCache: ParallaxLayerCache;
  private midCache: ParallaxLayerCache;

  // Cached sky & vignette gradients (rebuilt only on resize)
  private cachedSkyGrad: CanvasGradient | null = null;
  private cachedSkyH = -1;
  private cachedGroundY = -1;

  private cachedVignetteGrad: CanvasGradient | null = null;
  private cachedVigW = -1;
  private cachedVigH = -1;

  // Reusable offscreen buffer for crisp white silhouette flash (large enough for hd cells)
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

    const farCanvas = document.createElement('canvas');
    const midCanvas = document.createElement('canvas');
    this.farCache = {
      canvas: farCanvas,
      ctx: farCanvas.getContext('2d'),
      spanCss: this.farStrip.totalSpan,
      heightCss: 0,
      dpr: 0,
    };
    this.midCache = {
      canvas: midCanvas,
      ctx: midCanvas.getContext('2d'),
      spanCss: this.midStrip.totalSpan,
      heightCss: 0,
      dpr: 0,
    };
  }

  private ensureParallaxCache(
    cache: ParallaxLayerCache,
    strip: { blocks: BuildingBlock[]; totalSpan: number },
    yGround: number,
    dpr: number,
    fillColor: string,
    strokeColor: string,
  ): void {
    const targetH = Math.max(1, Math.ceil(yGround));
    if (cache.heightCss === targetH && cache.dpr === dpr) {
      return;
    }

    cache.heightCss = targetH;
    cache.dpr = dpr;
    cache.spanCss = strip.totalSpan;
    cache.canvas.width = Math.max(1, Math.round(strip.totalSpan * dpr));
    cache.canvas.height = Math.max(1, Math.round(targetH * dpr));

    const lctx = cache.ctx;
    if (!lctx) return;
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.clearRect(0, 0, strip.totalSpan, targetH);

    lctx.fillStyle = fillColor;
    lctx.strokeStyle = strokeColor;
    lctx.lineWidth = 1.25;

    const blocks = strip.blocks;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const bh = Math.round(targetH * b.heightFrac);
      const y = targetH - bh;
      lctx.fillRect(b.offsetX, y, b.width, bh + 1);
      lctx.strokeRect(b.offsetX + 0.5, y + 0.5, b.width - 1, bh + 1);
    }
  }

  setEnv(env: EnvName): void {
    this.world.setEnv(env);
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
    const worldScale = getDrawScale(sim);
    const bullWidthPx = clipWorldW(sim.clips.run) * worldScale;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const interpScroll =
      sim.prevScrollDistance + (sim.scrollDistance - sim.prevScrollDistance) * alpha;

    computeCameraOffset(sim, alpha, this.camOffsetOut);
    const camX = snapDev(this.camOffsetOut.x, dprUsed);
    const camY = snapDev(this.camOffsetOut.y, dprUsed);

    ctx.save();
    if (camX !== 0 || camY !== 0) {
      ctx.translate(camX, camY);
    }

    // 1-3. Pre-rendered Wall Street world: sky, clouds, skyline, facades, sidewalk, road
    this.world.draw(ctx, w, h, yGround, interpScroll, dprUsed, performance.now() / 1000);

    // 4. Thin horizontal speed streaks (opacity 0.25)
    this.drawSpeedStreaks(ctx, sim, alpha, yGround, dprUsed);

    // 5. Test box (if active)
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

    // 5b. Pooled obstacles (soft shadow under ground ones; birds get a shadow on the road)
    const obs = sim.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (!o.active) continue;
      const ix = snapDev(o.prevX + (o.x - o.prevX) * alpha, dprUsed);
      const sx = o.x;
      o.x = ix;
      const flying = o.kind === 'pigeon' || o.kind === 'plane';
      const hangs = o.kind === 'banner' || o.kind === 'wreckingBall';
      if (!hangs) {
        const lift = flying ? Math.min(1, (yGround - (o.y + o.h)) / (260 * worldScale)) : 0;
        this.drawGroundShadow(ctx, ix + o.w / 2, yGround, o.w * (flying ? 0.7 : 1.1), flying ? 0.55 + lift * 0.4 : 0);
      }
      drawObstacle(ctx, o, worldScale);
      o.x = sx;
    }

    // 6. Chasing bear (bear-run) — hidden automatically during any hasBear clip!
    if (!shouldHideSeparateBear(sim)) {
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

    // Ground shadow under the bull (shrinks & fades with liftAt)
    const liftWorld = liftAtWorld(drawClip, drawFrame);
    const liftNorm = Math.min(1, Math.max(0, liftWorld / sim.jumpMaxLiftWorld));
    const shadowW = drawClip.hasBear ? bullWidthPx * 0.95 : bullWidthPx * 0.7;
    const shadowCenterX = drawClip.hasBear ? bullAnchorX - bullWidthPx * 0.14 : bullAnchorX;
    this.drawGroundShadow(ctx, shadowCenterX, yGround, shadowW, liftNorm);

    if (drawBitmap) {
      computeBullSquash(sim, alpha, this.squashOut);
      const needSquash = this.squashOut.sx !== 1 || this.squashOut.sy !== 1;
      const flashAlpha = getWhiteFlashAlpha(sim, alpha);
      const snappedAnchorX = snapDev(bullAnchorX, dprUsed);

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
    }

    // 8. Pooled dust particles (hoof-strike puffs + impact burst)
    this.drawDust(ctx, sim, alpha);

    // 9. Debug overlays: anchor & ground line
    if (opts.showAnchorAndGround) {
      this.drawAnchorAndGround(ctx, sim, bullAnchorX, yGround, alpha);
    }

    // 10. Debug overlays: hitbox & lift indicator
    if (opts.showHitbox) {
      this.drawHitboxOverlay(ctx, sim, bullAnchorX, yGround, worldScale, alpha);
    }

    ctx.restore();

    // 10b. Weather (storm palette only)
    const nowMs = performance.now();
    const wdt = this.lastWeatherMs ? Math.min(0.1, (nowMs - this.lastWeatherMs) / 1000) : 0.016;
    this.lastWeatherMs = nowMs;
    this.world.drawWeather(ctx, w, h, interpScroll, nowMs / 1000, wdt);

    // 11. Screen-space brief red vignette flash on claw swipe impact (frame 9)
    let redAlpha = getRedVignetteAlpha(sim, alpha);
    // Danger glow: the closer the bear (gap < 0.5), the stronger and faster the red edge pulse.
    const inPlay =
      sim.state === 'RUN' || sim.state === 'JUMP' || sim.state === 'DUCK' ||
      sim.state === 'STUMBLE' || sim.state === 'SWIPE';
    if (inPlay) {
      const gapNow = sim.prevGap + (sim.gap - sim.prevGap) * alpha;
      const prox = Math.min(1, Math.max(0, (0.5 - gapNow) / 0.5));
      if (prox > 0) {
        const pulse = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * Math.PI * 2 * (1.1 + 2.4 * prox));
        const danger = prox * (0.22 + 0.30 * pulse);
        if (danger > redAlpha) redAlpha = danger;
      }
    }
    if (redAlpha > 0.01) {
      this.drawRedVignette(ctx, w, h, redAlpha);
    }
  }

  private drawCachedParallax(
    ctx: CanvasRenderingContext2D,
    cache: ParallaxLayerCache,
    scrollX: number,
    viewportW: number,
    yGround: number,
    dpr: number,
  ): void {
    const span = cache.spanCss;
    const offset = ((scrollX % span) + span) % span;
    const destY = snapDev(yGround - cache.heightCss, dpr);
    for (let base = -offset; base < viewportW + span; base += span) {
      ctx.drawImage(
        cache.canvas,
        0,
        0,
        cache.canvas.width,
        cache.canvas.height,
        snapDev(base, dpr),
        destY,
        span,
        cache.heightCss,
      );
    }
  }

  private drawSpeedStreaks(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    alpha: number,
    yGround: number,
    dpr: number,
  ): void {
    const speedFade = Math.min(1, sim.scrollSpeed / 220);
    if (speedFade <= 0.02) return;
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.25 * speedFade;
    const streaks = sim.speedStreaks;
    for (let i = 0; i < streaks.length; i++) {
      const s = streaks[i];
      const x = snapDev(s.prevX + (s.x - s.prevX) * alpha, dpr);
      const y = snapDev(s.yFrac * yGround, dpr);
      ctx.fillRect(x, y, s.length, 2);
    }
    ctx.globalAlpha = 1;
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

  getSurface(): Surface {
    return this.world.getSurface();
  }

  /**
   * Draws a sprite frame using pxScale draw sizing and whole-device-pixel snapping:
   * drawW = (fw / pxScale) * worldScale, drawH = (fh / pxScale) * worldScale
   */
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
      grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      grad.addColorStop(0.7, 'rgba(220, 38, 38, 0.28)');
      grad.addColorStop(1, 'rgba(220, 38, 38, 0.72)');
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

  /** Red candle (low, jump over) and hanging SELL sign (high, duck under). Pure vector, no gradients. */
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

  private drawDust(
    ctx: CanvasRenderingContext2D,
    sim: SimulationState,
    alpha: number,
  ): void {
    const pool = sim.dustPool;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      const t = p.age / p.maxAge;
      let fill = '#e5dac7';
      let baseOpacity = p.kind === 'hoof' ? 0.55 : 0.72;
      let r = p.kind === 'hoof' ? p.radius * (0.65 + t * 1.35) : p.radius * (0.65 + t * 0.85);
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
      const opacity = (t < 0.7 ? 1 : (1 - t) / 0.3) * baseOpacity;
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
