(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;

  const DENSITY_COUNTS = {
    low: { bubbles: 24, spores: 38 },
    medium: { bubbles: 46, spores: 78 },
    high: { bubbles: 74, spores: 125 },
  };

  /**
   * Animated deep-abyssal underwater backdrop scene with volumetric caustic rays,
   * rising bubbles, bioluminescent plankton motes, and a rotating nautilus silhouette.
   */
  class MenuBackdropScene {
    /**
     * @param {object} [options]
     * @param {import("../state/SettingsStore.js").SettingsStore} [options.settingsStore]
     */
    constructor({ settingsStore = null } = {}) {
      this.allowPause = false;
      this.settingsStore = settingsStore;

      this.bubbles = [];
      this.spores = [];
      this.caustics = [];

      this.parallaxX = 0;
      this.parallaxY = 0;
      this.dialAngle = 0;

      this._density = "high";
      this._bioluminescence = true;
      this._unsubscribe = null;
      this._spiralUnitPts = this._buildSpiralUnitTable();

      if (this.settingsStore) {
        this._unsubscribe = this.settingsStore.subscribe((settings) => {
          const densityChanged = settings.particleDensity !== this._density;
          this._density = settings.particleDensity;
          this._bioluminescence = settings.bioluminescence;
          if (densityChanged && this.bubbles.length > 0) {
            this._rebuildParticles();
          }
        });
      }
    }

    destroy() {
      if (this._unsubscribe) {
        this._unsubscribe();
        this._unsubscribe = null;
      }
    }

    _buildSpiralUnitTable() {
      const turns = 3.1;
      const maxTheta = turns * TWO_PI;
      const growth = 0.175;
      const invMax = 1 / Math.exp(growth * maxTheta);
      const pts = [];
      for (let i = 0; i <= 180; i += 1) {
        const theta = (i / 180) * maxTheta;
        const rNorm = Math.exp(growth * theta) * invMax;
        pts.push({ ux: Math.cos(theta) * rNorm, uy: Math.sin(theta) * rNorm });
      }
      return pts;
    }

    onEnter() {
      this._rebuildParticles();
      this._initCaustics();
    }

    /**
     * @param {number} dt
     * @param {object} context
     */
    update(dt, context) {
      const { input, viewport } = context;

      this.dialAngle += dt * 0.09;

      if (input.pointer.hasMoved && viewport.width > 0 && viewport.height > 0) {
        const normX = (input.pointer.x - viewport.centerX) / viewport.centerX;
        const normY = (input.pointer.y - viewport.centerY) / viewport.centerY;
        const smooth = Math.min(1, dt * 3.5);
        this.parallaxX += (normX * 28 - this.parallaxX) * smooth;
        this.parallaxY += (normY * 20 - this.parallaxY) * smooth;
      }

      for (const ray of this.caustics) {
        ray.phase += ray.speed * dt;
      }

      for (const bubble of this.bubbles) {
        bubble.ny -= bubble.riseSpeed * dt;
        bubble.swayPhase += bubble.swaySpeed * dt;
        if (bubble.ny < -0.05) {
          bubble.ny = 1.06;
          bubble.nx = Math.random();
        }
      }

      for (const spore of this.spores) {
        spore.nx += spore.vx * dt;
        spore.ny += spore.vy * dt;
        spore.pulsePhase += spore.pulseSpeed * dt;

        if (spore.nx < -0.05) spore.nx = 1.05;
        if (spore.nx > 1.05) spore.nx = -0.05;
        if (spore.ny < -0.05) spore.ny = 1.05;
        if (spore.ny > 1.05) spore.ny = -0.05;
      }
    }

    /**
     * @param {object} renderer
     * @param {object} context
     */
    render(renderer, context) {
      const { ctx, viewport } = renderer;
      const { state } = context;

      this._drawAbyssGradient(ctx, viewport);
      this._drawCaustics(ctx, viewport);
      this._drawNautilusWatermark(ctx, viewport, state.elapsedTime);
      this._drawSpores(ctx, viewport);
      this._drawBubbles(ctx, viewport);
      this._drawVignette(ctx, viewport);
    }

    _rebuildParticles() {
      const counts = DENSITY_COUNTS[this._density] || DENSITY_COUNTS.high;

      this.bubbles = [];
      for (let i = 0; i < counts.bubbles; i += 1) {
        this.bubbles.push({
          nx: Math.random(),
          ny: Math.random(),
          depth: 0.25 + Math.random() * 0.75,
          radius: 1.2 + Math.random() * 3.6,
          riseSpeed: 0.02 + Math.random() * 0.055,
          swayPhase: Math.random() * TWO_PI,
          swaySpeed: 1.0 + Math.random() * 1.8,
          swayAmp: 4 + Math.random() * 10,
          alpha: 0.14 + Math.random() * 0.34,
        });
      }

      this.spores = [];
      const tints = ["#38f2e6", "#44b8ff", "#8bffd8", "#f3c978"];
      for (let i = 0; i < counts.spores; i += 1) {
        this.spores.push({
          nx: Math.random(),
          ny: Math.random(),
          depth: 0.3 + Math.random() * 0.9,
          radius: 0.9 + Math.random() * 2.1,
          vx: (Math.random() - 0.5) * 0.016,
          vy: (Math.random() - 0.5) * 0.014 - 0.004,
          pulsePhase: Math.random() * TWO_PI,
          pulseSpeed: 1.1 + Math.random() * 2.4,
          tint: tints[i % tints.length],
        });
      }
    }

    _initCaustics() {
      this.caustics = [];
      for (let i = 0; i < 6; i += 1) {
        this.caustics.push({
          xFrac: 0.12 + i * 0.16,
          topWidth: 45 + (i % 3) * 24,
          bottomWidth: 160 + (i % 2) * 70,
          tilt: -0.18 + i * 0.06,
          phase: i * 1.1,
          speed: 0.35 + (i % 3) * 0.14,
        });
      }
    }

    _drawAbyssGradient(ctx, viewport) {
      const grad = ctx.createLinearGradient(0, 0, 0, viewport.height);
      grad.addColorStop(0, "#072038");
      grad.addColorStop(0.38, "#041224");
      grad.addColorStop(0.75, "#020a16");
      grad.addColorStop(1, "#01050c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      if (this._bioluminescence) {
        const bloom = ctx.createRadialGradient(
          viewport.centerX - this.parallaxX * 0.5,
          viewport.centerY * 0.92 - this.parallaxY * 0.5,
          20,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.58
        );
        bloom.addColorStop(0, "rgba(45, 226, 214, 0.12)");
        bloom.addColorStop(0.45, "rgba(21, 108, 160, 0.08)");
        bloom.addColorStop(1, "rgba(1, 5, 12, 0)");
        ctx.fillStyle = bloom;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }
    }

    _drawCaustics(ctx, viewport) {
      ctx.save();
      for (const ray of this.caustics) {
        const sway = Math.sin(ray.phase) * 32;
        const topX = ray.xFrac * viewport.width + sway - this.parallaxX * 0.25;
        const bottomX = topX + viewport.height * ray.tilt;

        const grad = ctx.createLinearGradient(topX, 0, bottomX, viewport.height * 0.88);
        const peakAlpha = this._bioluminescence ? 0.075 : 0.035;
        grad.addColorStop(0, `rgba(93, 226, 212, ${peakAlpha})`);
        grad.addColorStop(0.5, `rgba(60, 165, 220, ${peakAlpha * 0.45})`);
        grad.addColorStop(1, "rgba(2, 10, 22, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(topX - ray.topWidth * 0.5, 0);
        ctx.lineTo(topX + ray.topWidth * 0.5, 0);
        ctx.lineTo(bottomX + ray.bottomWidth * 0.5, viewport.height * 0.92);
        ctx.lineTo(bottomX - ray.bottomWidth * 0.5, viewport.height * 0.92);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawNautilusWatermark(ctx, viewport, elapsed) {
      const radius = Math.min(viewport.width, viewport.height) * 0.38;
      const cx = viewport.width * 0.72 - this.parallaxX * 0.45;
      const cy = viewport.centerY - this.parallaxY * 0.45;

      ctx.save();
      ctx.translate(cx, cy);

      // Outer astrolabe arcs
      ctx.strokeStyle = this._bioluminescence
        ? "rgba(77, 234, 220, 0.17)"
        : "rgba(130, 175, 210, 0.1)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TWO_PI);
      ctx.stroke();

      ctx.strokeStyle = "rgba(212, 175, 106, 0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.86, 0, TWO_PI);
      ctx.stroke();

      ctx.save();
      ctx.rotate(this.dialAngle);

      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const inner = radius * (deg % 30 === 0 ? 0.88 : 0.94);
        ctx.strokeStyle =
          deg % 30 === 0 ? "rgba(212, 175, 106, 0.25)" : "rgba(93, 226, 212, 0.12)";
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
        ctx.lineTo(Math.cos(rad) * radius, Math.sin(rad) * radius);
        ctx.stroke();
      }

      // Logarithmic nautilus spiral watermark (uses precomputed unit table)
      const spiralScale = radius * 0.78;
      ctx.strokeStyle = this._bioluminescence
        ? "rgba(93, 226, 212, 0.24)"
        : "rgba(93, 226, 212, 0.12)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < this._spiralUnitPts.length; i += 1) {
        const p = this._spiralUnitPts[i];
        const x = p.ux * spiralScale;
        const y = p.uy * spiralScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Orbiting sonar pulse node
      const pulseAngle = elapsed * 0.42;
      const pulseR = radius * 0.62;
      ctx.fillStyle = this._bioluminescence
        ? "rgba(93, 226, 212, 0.65)"
        : "rgba(93, 226, 212, 0.35)";
      ctx.beginPath();
      ctx.arc(Math.cos(pulseAngle) * pulseR, Math.sin(pulseAngle) * pulseR, 3.5, 0, TWO_PI);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    _drawSpores(ctx, viewport) {
      ctx.save();
      for (const spore of this.spores) {
        const pulse = 0.5 + 0.5 * Math.sin(spore.pulsePhase);
        const alpha = (this._bioluminescence ? 0.22 + pulse * 0.65 : 0.15 + pulse * 0.3);
        const x = spore.nx * viewport.width - this.parallaxX * spore.depth;
        const y = spore.ny * viewport.height - this.parallaxY * spore.depth;

        if (this._bioluminescence && pulse > 0.45) {
          ctx.globalAlpha = alpha * 0.28;
          ctx.fillStyle = spore.tint;
          ctx.beginPath();
          ctx.arc(x, y, spore.radius * 3.2, 0, TWO_PI);
          ctx.fill();
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = spore.tint;
        ctx.beginPath();
        ctx.arc(x, y, spore.radius, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBubbles(ctx, viewport) {
      ctx.save();
      for (const bubble of this.bubbles) {
        const sway = Math.sin(bubble.swayPhase) * bubble.swayAmp;
        const x = bubble.nx * viewport.width + sway - this.parallaxX * bubble.depth;
        const y = bubble.ny * viewport.height - this.parallaxY * bubble.depth;

        ctx.globalAlpha = bubble.alpha;
        ctx.strokeStyle = "rgba(165, 234, 255, 0.72)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, bubble.radius, 0, TWO_PI);
        ctx.stroke();

        // Specular highlight dot
        ctx.fillStyle = "rgba(230, 248, 255, 0.85)";
        ctx.beginPath();
        ctx.arc(
          x - bubble.radius * 0.32,
          y - bubble.radius * 0.32,
          Math.max(0.5, bubble.radius * 0.25),
          0,
          TWO_PI
        );
        ctx.fill();
      }
      ctx.restore();
    }

    _drawVignette(ctx, viewport) {
      const vignette = ctx.createRadialGradient(
        viewport.centerX,
        viewport.centerY,
        Math.min(viewport.width, viewport.height) * 0.3,
        viewport.centerX,
        viewport.centerY,
        Math.max(viewport.width, viewport.height) * 0.75
      );
      vignette.addColorStop(0, "rgba(1, 5, 12, 0)");
      vignette.addColorStop(1, "rgba(1, 4, 10, 0.72)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }
  }

  Nautilus.MenuBackdropScene = MenuBackdropScene;
})(globalThis);
