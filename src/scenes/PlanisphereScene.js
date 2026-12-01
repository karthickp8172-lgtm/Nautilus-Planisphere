(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;

  /**
   * Starter celestial/nautilus planisphere scene demonstrating the engine loop,
   * HiDPI Canvas 2D rendering, pointer/keyboard input, and camera zoom.
   */
  class PlanisphereScene {
    /**
     * @param {object} [options]
     * @param {(metrics: { bearingDeg: number, zoom: number }) => void} [options.onMetrics]
     * @param {import("../state/SettingsStore.js").SettingsStore} [options.settingsStore]
     */
    constructor({ onMetrics = null, settingsStore = null } = {}) {
      this.onMetrics = onMetrics;
      this.settingsStore = settingsStore;
      this.allowPause = true;

      this.currentLevel = 1;
      this.sectorName = "Sector 01 — Abyssal Gate";

      this.stars = [];
      this.bearing = 0;
      this.targetBearing = 0;
      this.autoDriftSpeed = 0.08;

      this.zoom = 1;
      this.targetZoom = 1;

      this.parallaxX = 0;
      this.parallaxY = 0;
      this._metricsTimer = 0;

      this._density = "high";
      this._bioluminescence = true;

      if (this.settingsStore) {
        this.settingsStore.subscribe((settings) => {
          const densityChanged = settings.particleDensity !== this._density;
          this._density = settings.particleDensity;
          this._bioluminescence = settings.bioluminescence;
          if (densityChanged && this.stars.length > 0) {
            this._generateStars(this._starCountForDensity());
          }
        });
      }
    }

    /**
     * @param {object} context
     * @param {{ level?: number, sectorName?: string } | null} [payload]
     */
    onEnter(context, payload = null) {
      this.currentLevel = payload && payload.level ? payload.level : 1;
      this.sectorName =
        payload && payload.sectorName ? payload.sectorName : "Sector 01 — Abyssal Gate";

      this._generateStars(this._starCountForDensity());
      this.bearing = 0;
      this.targetBearing = 0;
      this.zoom = 1;
      this.targetZoom = 1;
      this.parallaxX = 0;
      this.parallaxY = 0;
      this._emitMetrics();
      void context;
    }

    _starCountForDensity() {
      if (this._density === "low") return 80;
      if (this._density === "medium") return 130;
      return 180;
    }

    /**
     * @param {number} dt
     * @param {object} context
     */
    update(dt, context) {
      const { input, viewport } = context;

      const rotateSpeed = 1.6;
      if (input.isKeyDown("KeyA") || input.isKeyDown("ArrowLeft")) {
        this.targetBearing -= rotateSpeed * dt;
      }
      if (input.isKeyDown("KeyD") || input.isKeyDown("ArrowRight")) {
        this.targetBearing += rotateSpeed * dt;
      }

      const zoomSpeed = 1.1;
      if (input.isKeyDown("KeyW") || input.isKeyDown("ArrowUp")) {
        this.targetZoom += zoomSpeed * dt;
      }
      if (input.isKeyDown("KeyS") || input.isKeyDown("ArrowDown")) {
        this.targetZoom -= zoomSpeed * dt;
      }

      if (input.pointer.wheelDelta !== 0) {
        this.targetZoom -= input.pointer.wheelDelta * 0.0012;
      }

      if (input.pointer.isDown && (input.pointer.dx !== 0 || input.pointer.dy !== 0)) {
        this.targetBearing += input.pointer.dx * 0.006;
      } else {
        this.targetBearing += this.autoDriftSpeed * dt;
      }

      if (input.pointer.hasMoved && viewport.width > 0 && viewport.height > 0) {
        const normX = (input.pointer.x - viewport.centerX) / viewport.centerX;
        const normY = (input.pointer.y - viewport.centerY) / viewport.centerY;
        const lerpFactor = Math.min(1, dt * 4);
        this.parallaxX += (normX * 24 - this.parallaxX) * lerpFactor;
        this.parallaxY += (normY * 24 - this.parallaxY) * lerpFactor;
      }

      this.targetZoom = Math.max(0.6, Math.min(2.2, this.targetZoom));

      const smooth = Math.min(1, dt * 10);
      this.bearing += (this.targetBearing - this.bearing) * smooth;
      this.zoom += (this.targetZoom - this.zoom) * smooth;

      for (const star of this.stars) {
        star.phase += star.twinkleSpeed * dt;
      }

      this._metricsTimer += dt;
      if (this._metricsTimer >= 0.08) {
        this._metricsTimer = 0;
        this._emitMetrics();
      }
    }

    /**
     * @param {object} renderer
     * @param {object} context
     */
    render(renderer, context) {
      const { ctx, viewport } = renderer;
      const { state, engine } = context;

      this._drawBackdropGlow(ctx, viewport);
      this._drawStarfield(ctx, viewport);
      this._drawPlanisphere(ctx, viewport, state.elapsedTime);

      if (engine.isPaused) {
        this._drawPausedOverlay(ctx, viewport);
      }
    }

    /**
     * @param {number} count
     */
    _generateStars(count) {
      this.stars = [];
      for (let i = 0; i < count; i += 1) {
        this.stars.push({
          nx: Math.random(),
          ny: Math.random(),
          depth: 0.2 + Math.random() * 0.8,
          radius: 0.6 + Math.random() * 1.6,
          phase: Math.random() * TWO_PI,
          twinkleSpeed: 1.2 + Math.random() * 2.5,
          tint: Math.random() > 0.8 ? "#5de2d4" : Math.random() > 0.65 ? "#f5d79b" : "#dce8f8",
        });
      }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawBackdropGlow(ctx, viewport) {
      const maxRadius = Math.max(viewport.width, viewport.height) * 0.65;
      const grad = ctx.createRadialGradient(
        viewport.centerX,
        viewport.centerY,
        10,
        viewport.centerX,
        viewport.centerY,
        maxRadius
      );
      grad.addColorStop(0, "#10243d");
      grad.addColorStop(0.55, "#081324");
      grad.addColorStop(1, "#050b14");

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawStarfield(ctx, viewport) {
      for (const star of this.stars) {
        const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(star.phase));
        const x = star.nx * viewport.width - this.parallaxX * star.depth;
        const y = star.ny * viewport.height - this.parallaxY * star.depth;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.tint;
        ctx.beginPath();
        ctx.arc(x, y, star.radius, 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     * @param {number} elapsed
     */
    _drawPlanisphere(ctx, viewport, elapsed) {
      const baseRadius = Math.min(viewport.width, viewport.height) * 0.34 * this.zoom;

      ctx.save();
      ctx.translate(viewport.centerX, viewport.centerY);

      ctx.strokeStyle = "rgba(212, 175, 106, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius, 0, TWO_PI);
      ctx.stroke();

      ctx.strokeStyle = "rgba(212, 175, 106, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.88, 0, TWO_PI);
      ctx.stroke();

      ctx.save();
      ctx.rotate(this.bearing);

      for (let deg = 0; deg < 360; deg += 5) {
        const rad = (deg * Math.PI) / 180;
        const isMajor = deg % 30 === 0;
        const isMedium = deg % 10 === 0;
        const innerR = baseRadius * (isMajor ? 0.88 : isMedium ? 0.92 : 0.95);
        const outerR = baseRadius;

        ctx.strokeStyle = isMajor
          ? "rgba(212, 175, 106, 0.88)"
          : "rgba(212, 175, 106, 0.35)";
        ctx.lineWidth = isMajor ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * innerR, Math.sin(rad) * innerR);
        ctx.lineTo(Math.cos(rad) * outerR, Math.sin(rad) * outerR);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(93, 226, 212, 0.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-baseRadius * 0.86, 0);
      ctx.lineTo(baseRadius * 0.86, 0);
      ctx.moveTo(0, -baseRadius * 0.86);
      ctx.lineTo(0, baseRadius * 0.86);
      ctx.stroke();

      this._drawNautilusSpiral(ctx, baseRadius * 0.82);

      const orbitAngle = elapsed * 0.5;
      const orbitR = baseRadius * 0.62;
      const nodeX = Math.cos(orbitAngle) * orbitR;
      const nodeY = Math.sin(orbitAngle) * orbitR;

      ctx.strokeStyle = "rgba(93, 226, 212, 0.26)";
      ctx.beginPath();
      ctx.arc(0, 0, orbitR, 0, TWO_PI);
      ctx.stroke();

      if (this._bioluminescence) {
        ctx.fillStyle = "rgba(93, 226, 212, 0.22)";
        ctx.beginPath();
        ctx.arc(nodeX, nodeY, 11, 0, TWO_PI);
        ctx.fill();
      }

      ctx.fillStyle = "#5de2d4";
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, 4.5, 0, TWO_PI);
      ctx.fill();

      ctx.restore();

      ctx.fillStyle = "#d4af6a";
      ctx.beginPath();
      ctx.moveTo(0, -baseRadius - 12);
      ctx.lineTo(-6, -baseRadius - 2);
      ctx.lineTo(6, -baseRadius - 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#d4af6a";
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, TWO_PI);
      ctx.fill();

      ctx.restore();
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} maxRadius
     */
    _drawNautilusSpiral(ctx, maxRadius) {
      const turns = 3.25;
      const maxTheta = turns * TWO_PI;
      const growth = 0.175;
      const scale = maxRadius / Math.exp(growth * maxTheta);
      const steps = 220;

      ctx.strokeStyle = "rgba(93, 226, 212, 0.78)";
      ctx.lineWidth = 1.75;
      ctx.beginPath();

      for (let i = 0; i <= steps; i += 1) {
        const theta = (i / steps) * maxTheta;
        const r = scale * Math.exp(growth * theta);
        const x = Math.cos(theta) * r;
        const y = Math.sin(theta) * r;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = "rgba(212, 175, 106, 0.28)";
      ctx.lineWidth = 1;
      for (let theta = Math.PI * 0.5; theta <= maxTheta; theta += Math.PI * 0.35) {
        const rOuter = scale * Math.exp(growth * theta);
        const rInner = theta > TWO_PI ? scale * Math.exp(growth * (theta - TWO_PI)) : 0;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);

        ctx.beginPath();
        ctx.moveTo(cos * rInner, sin * rInner);
        ctx.lineTo(cos * rOuter, sin * rOuter);
        ctx.stroke();
      }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawPausedOverlay(ctx, viewport) {
      ctx.save();
      ctx.fillStyle = "rgba(5, 11, 20, 0.45)";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#d4af6a";
      ctx.fillText("PAUSED — PRESS SPACE TO RESUME", viewport.centerX, viewport.centerY);
      ctx.restore();
    }

    _emitMetrics() {
      if (!this.onMetrics) return;
      const rawDeg = ((this.bearing * 180) / Math.PI) % 360;
      const bearingDeg = rawDeg < 0 ? rawDeg + 360 : rawDeg;
      this.onMetrics({
        bearingDeg,
        zoom: this.zoom,
      });
    }
  }

  Nautilus.PlanisphereScene = PlanisphereScene;
})(globalThis);
