(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;

  const DENSITY_MAP = {
    low: { motes: 26, bubbles: 14 },
    medium: { motes: 48, bubbles: 24 },
    high: { motes: 76, bubbles: 36 },
  };

  /**
   * Deep underwater environment renderer for Crushing Depths (Level 2+) featuring
   * blue-to-dark-navy depth gradients, cyan bioluminescent lighting, floating particles,
   * and atmospheric depth fog.
   */
  class DepthEnvironment {
    constructor() {
      this.motes = [];
      this.bubbles = [];
      this.rays = [];
      this.density = "high";
      this.theme = "abyss"; // "abyss" (Level 2) | "trench" (Level 3+)
      this.bioluminescence = true;
      this.enabled = false;
      this._waveTime = 0;
    }

    /**
     * @param {{ enabled: boolean, theme?: string, density?: string, bioluminescence?: boolean }} options
     */
    configure({ enabled, theme = "abyss", density = "high", bioluminescence = true }) {
      const densityChanged = density !== this.density;
      const themeChanged = theme !== this.theme;
      this.enabled = Boolean(enabled);
      this.theme = theme;
      this.density = density;
      this.bioluminescence = Boolean(bioluminescence);

      if (this.enabled && (this.motes.length === 0 || densityChanged || themeChanged)) {
        this._rebuildParticles();
      }
      if (this.enabled && this.rays.length === 0) {
        this._initRays();
      }
    }

    /**
     * @param {number} dt
     * @param {number} [surgeIntensity=0]
     * @param {number} [disturbanceIntensity=0]
     * @param {number} [eclipseIntensity=0]
     */
    update(dt, surgeIntensity = 0, disturbanceIntensity = 0, eclipseIntensity = 0) {
      if (!this.enabled) return;

      const activity = Math.max(surgeIntensity, disturbanceIntensity * 0.9, eclipseIntensity * 0.7);
      this._waveTime += dt * (1 + activity * 1.65);
      const speedBoost = 1 + activity * 1.45;

      for (const ray of this.rays) {
        ray.phase += ray.speed * speedBoost * dt;
      }

      for (const mote of this.motes) {
        mote.nx += mote.vx * speedBoost * dt;
        mote.ny += mote.vy * speedBoost * dt;
        mote.phase += mote.pulseSpeed * dt;

        if (mote.nx < -0.04) mote.nx = 1.04;
        if (mote.nx > 1.04) mote.nx = -0.04;
        if (mote.ny < -0.04) mote.ny = 1.04;
        if (mote.ny > 1.04) mote.ny = -0.04;
      }

      for (const bubble of this.bubbles) {
        bubble.ny -= bubble.riseSpeed * speedBoost * dt;
        bubble.swayPhase += bubble.swaySpeed * speedBoost * dt;
        if (bubble.ny < -0.05) {
          bubble.ny = 1.06;
          bubble.nx = Math.random();
        }
      }
    }

    /**
     * Renders deep blue-to-dark-navy gradient, bioluminescent shafts, and drifting particles.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     * @param {number} parallaxX
     * @param {number} parallaxY
     */
    renderBackdrop(ctx, viewport, parallaxX, parallaxY) {
      if (!this.enabled) return;

      const isTrench = this.theme === "trench";
      const isCelestial = this.theme === "celestial_abyss";
      const isFinalPortal = this.theme === "final_portal";

      // Smooth depth gradient (abyss, violet trench, celestial abyss, or deep black-navy-violet-cyan Final Portal)
      const depthGrad = ctx.createLinearGradient(0, 0, 0, viewport.height);
      if (isFinalPortal) {
        depthGrad.addColorStop(0, "#000105");
        depthGrad.addColorStop(0.28, "#030b1f");
        depthGrad.addColorStop(0.68, "#0d0626");
        depthGrad.addColorStop(1, "#000003");
      } else if (isCelestial) {
        depthGrad.addColorStop(0, "#020612");
        depthGrad.addColorStop(0.35, "#061534");
        depthGrad.addColorStop(0.7, "#0b0829");
        depthGrad.addColorStop(1, "#010106");
      } else if (isTrench) {
        depthGrad.addColorStop(0, "#081c3a");
        depthGrad.addColorStop(0.36, "#06112c");
        depthGrad.addColorStop(0.72, "#0a0a24");
        depthGrad.addColorStop(1, "#02030b");
      } else {
        depthGrad.addColorStop(0, "#0b345c");
        depthGrad.addColorStop(0.35, "#06213d");
        depthGrad.addColorStop(0.72, "#031224");
        depthGrad.addColorStop(1, "#010712");
      }
      ctx.fillStyle = depthGrad;
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      // Atmospheric bioluminescent / cosmic nebula glow
      if (this.bioluminescence) {
        const bioGlow = ctx.createRadialGradient(
          viewport.centerX - parallaxX * 0.4,
          viewport.centerY * 0.85 - parallaxY * 0.4,
          16,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.58
        );
        if (isFinalPortal) {
          const portalPulse = 0.82 + 0.18 * Math.sin(this._waveTime * 1.6);
          bioGlow.addColorStop(0, `rgba(78, 242, 228, ${0.22 * portalPulse})`);
          bioGlow.addColorStop(0.35, `rgba(192, 132, 252, ${0.18 * portalPulse})`);
          bioGlow.addColorStop(0.68, "rgba(56, 189, 248, 0.08)");
          bioGlow.addColorStop(1, "rgba(0, 0, 3, 0)");
        } else if (isCelestial) {
          const celPulse = 0.85 + 0.15 * Math.sin(this._waveTime * 1.3);
          bioGlow.addColorStop(0, `rgba(78, 242, 228, ${0.19 * celPulse})`);
          bioGlow.addColorStop(0.38, `rgba(139, 123, 255, ${0.16 * celPulse})`);
          bioGlow.addColorStop(0.7, "rgba(96, 184, 255, 0.08)");
          bioGlow.addColorStop(1, "rgba(1, 1, 6, 0)");
        } else if (isTrench) {
          bioGlow.addColorStop(0, "rgba(139, 123, 255, 0.14)");
          bioGlow.addColorStop(0.45, "rgba(78, 242, 228, 0.08)");
          bioGlow.addColorStop(1, "rgba(2, 3, 11, 0)");
        } else {
          bioGlow.addColorStop(0, "rgba(78, 242, 228, 0.13)");
          bioGlow.addColorStop(0.45, "rgba(42, 145, 212, 0.08)");
          bioGlow.addColorStop(1, "rgba(1, 7, 18, 0)");
        }
        ctx.fillStyle = bioGlow;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

      // Soft underwater / cosmic depth light shafts
      ctx.save();
      for (const ray of this.rays) {
        const topX = ray.xFrac * viewport.width + Math.sin(ray.phase) * 26 - parallaxX * 0.2;
        const bottomX = topX + viewport.height * ray.tilt;
        const rayGrad = ctx.createLinearGradient(topX, 0, bottomX, viewport.height * 0.85);
        const alpha = this.bioluminescence
          ? (isFinalPortal ? 0.08 : isCelestial ? 0.07 : isTrench ? 0.055 : 0.065)
          : 0.025;
        if (isFinalPortal) {
          rayGrad.addColorStop(0, `rgba(192, 132, 252, ${alpha})`);
          rayGrad.addColorStop(0.5, `rgba(78, 242, 228, ${alpha * 0.65})`);
          rayGrad.addColorStop(1, "rgba(0, 0, 3, 0)");
        } else if (isCelestial) {
          rayGrad.addColorStop(0, `rgba(96, 184, 255, ${alpha})`);
          rayGrad.addColorStop(0.5, `rgba(139, 123, 255, ${alpha * 0.6})`);
          rayGrad.addColorStop(1, "rgba(1, 1, 6, 0)");
        } else if (isTrench) {
          rayGrad.addColorStop(0, `rgba(139, 123, 255, ${alpha})`);
          rayGrad.addColorStop(0.55, `rgba(78, 242, 228, ${alpha * 0.55})`);
          rayGrad.addColorStop(1, "rgba(2, 3, 11, 0)");
        } else {
          rayGrad.addColorStop(0, `rgba(78, 242, 228, ${alpha})`);
          rayGrad.addColorStop(0.55, `rgba(56, 152, 218, ${alpha * 0.45})`);
          rayGrad.addColorStop(1, "rgba(1, 7, 18, 0)");
        }

        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(topX - ray.topW * 0.5, 0);
        ctx.lineTo(topX + ray.topW * 0.5, 0);
        ctx.lineTo(bottomX + ray.bottomW * 0.5, viewport.height * 0.88);
        ctx.lineTo(bottomX - ray.bottomW * 0.5, viewport.height * 0.88);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Floating underwater motes & rising micro-bubbles
      ctx.save();
      for (const mote of this.motes) {
        const pulse = 0.5 + 0.5 * Math.sin(mote.phase);
        const alpha = (this.bioluminescence ? 0.18 + pulse * 0.45 : 0.12 + pulse * 0.22);
        const x = mote.nx * viewport.width - parallaxX * mote.depth;
        const y = mote.ny * viewport.height - parallaxY * mote.depth;

        if (this.bioluminescence && pulse > 0.5) {
          ctx.globalAlpha = alpha * 0.26;
          ctx.fillStyle = mote.tint;
          ctx.beginPath();
          ctx.arc(x, y, mote.radius * 2.8, 0, TWO_PI);
          ctx.fill();
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = mote.tint;
        ctx.beginPath();
        ctx.arc(x, y, mote.radius, 0, TWO_PI);
        ctx.fill();
      }

      for (const bubble of this.bubbles) {
        const sway = Math.sin(bubble.swayPhase) * bubble.swayAmp;
        const x = bubble.nx * viewport.width + sway - parallaxX * bubble.depth;
        const y = bubble.ny * viewport.height - parallaxY * bubble.depth;

        ctx.globalAlpha = bubble.alpha;
        ctx.strokeStyle = "rgba(154, 232, 255, 0.65)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, bubble.radius, 0, TWO_PI);
        ctx.stroke();
      }
      ctx.restore();
    }

    /**
     * Renders subtle depth fog & crushing-abyss vignette around the edges.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    renderDepthFog(ctx, viewport) {
      if (!this.enabled) return;

      const isTrench = this.theme === "trench";
      const isCelestial = this.theme === "celestial_abyss";
      const isFinalPortal = this.theme === "final_portal";
      const fogGrad = ctx.createLinearGradient(0, viewport.height * 0.5, 0, viewport.height);
      fogGrad.addColorStop(0, "rgba(2, 4, 16, 0)");
      fogGrad.addColorStop(
        1,
        isFinalPortal
          ? "rgba(12, 4, 30, 0.82)"
          : isCelestial
            ? "rgba(4, 3, 18, 0.78)"
            : isTrench
              ? "rgba(6, 4, 20, 0.72)"
              : "rgba(1, 6, 16, 0.56)"
      );
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, viewport.height * 0.5, viewport.width, viewport.height * 0.5);

      const vignette = ctx.createRadialGradient(
        viewport.centerX,
        viewport.centerY,
        Math.min(viewport.width, viewport.height) * 0.3,
        viewport.centerX,
        viewport.centerY,
        Math.max(viewport.width, viewport.height) * 0.78
      );
      vignette.addColorStop(0, "rgba(2, 4, 16, 0)");
      vignette.addColorStop(
        1,
        isFinalPortal
          ? "rgba(1, 1, 8, 0.8)"
          : isCelestial
            ? "rgba(1, 2, 12, 0.76)"
            : isTrench
              ? "rgba(3, 2, 14, 0.72)"
              : "rgba(1, 5, 14, 0.58)"
      );
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    /**
     * Renders subtle underwater distortion ripples during pressure surges,
     * screen-edge warning/critical vignettes, and cyan safe-recovery pulse.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     * @param {{
     *   pressureState: string,
     *   surgePhase: string,
     *   surgeIntensity: number,
     *   stabilizePulse: number,
     * }} fx
     */
    renderPressureEffects(
      ctx,
      viewport,
      {
        pressureState,
        surgePhase,
        surgeIntensity,
        disturbancePhase = "idle",
        disturbanceIntensity = 0,
        eclipsePhase = "idle",
        eclipseIntensity = 0,
        stabilizePulse,
        finaleIntensity = 0,
      }
    ) {
      // Subtle visibility / eclipse lighting disruption around outer perimeter (keeps puzzle core clear)
      const veilStrength = Math.max(
        surgeIntensity * 0.75,
        disturbanceIntensity,
        eclipseIntensity * 1.05
      );
      if (this.enabled && veilStrength > 0.03) {
        const hazeGrad = ctx.createRadialGradient(
          viewport.centerX,
          viewport.centerY,
          Math.min(viewport.width, viewport.height) * 0.27,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.72
        );
        hazeGrad.addColorStop(0, "rgba(2, 4, 14, 0)");
        hazeGrad.addColorStop(
          1,
          eclipseIntensity > 0.2
            ? `rgba(1, 2, 10, ${Math.min(0.62, veilStrength * 0.52)})`
            : `rgba(6, 8, 24, ${veilStrength * 0.34})`
        );
        ctx.fillStyle = hazeGrad;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

      // Animated outer cosmic rift filaments in celestial / final portal abyss (preserves puzzle center clarity)
      const isCosmicTheme = this.theme === "celestial_abyss" || this.theme === "final_portal";
      if (isCosmicTheme && this.bioluminescence) {
        ctx.save();
        const outerR = Math.min(viewport.width, viewport.height) * 0.46;
        const ringCount = this.theme === "final_portal" ? 4 : 3;
        for (let a = 0; a < ringCount; a += 1) {
          const rot = this._waveTime * (a % 2 === 0 ? 0.2 : -0.16) + a * 1.65;
          ctx.strokeStyle =
            a % 2 === 0
              ? this.theme === "final_portal"
                ? "rgba(192, 132, 252, 0.16)"
                : "rgba(139, 123, 255, 0.13)"
              : "rgba(78, 242, 228, 0.13)";
          ctx.lineWidth = this.theme === "final_portal" ? 1.6 : 1.4;
          ctx.beginPath();
          ctx.arc(viewport.centerX, viewport.centerY, outerR + a * 18, rot, rot + 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Glowing radial celestial energy waves during disturbances / surges / finale in cosmic or final portal abyss
      const energyWaveAmp = Math.max(disturbanceIntensity, surgeIntensity * 0.8, finaleIntensity);
      if (this.enabled && isCosmicTheme && energyWaveAmp > 0.06) {
        ctx.save();
        const maxR = Math.min(viewport.width, viewport.height) * 0.52;
        const waveCount = finaleIntensity > 0.05 ? 3 : 2;
        for (let w = 0; w < waveCount; w += 1) {
          const progress = (this._waveTime * 0.54 + w * (1 / waveCount)) % 1;
          const ringR = maxR * (0.24 + progress * 0.86);
          ctx.globalAlpha = energyWaveAmp * (1 - progress) * (finaleIntensity > 0.05 ? 0.56 : 0.44);
          ctx.strokeStyle = w % 2 === 0 ? "#4ef2e4" : "#a78bfa";
          ctx.lineWidth = 2.4 - progress;
          ctx.beginPath();
          ctx.arc(viewport.centerX, viewport.centerY, ringR, 0, TWO_PI);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle underwater refraction / distortion wave bands during surge or disturbance
      const waveAmp = Math.max(surgeIntensity, disturbanceIntensity * 0.85);
      if (this.enabled && waveAmp > 0.04) {
        ctx.save();
        const bandCount = 7;
        const stepY = viewport.height / (bandCount + 1);
        ctx.lineWidth = 1.4;
        for (let i = 1; i <= bandCount; i += 1) {
          const baseY = stepY * i;
          const alpha = waveAmp * (0.045 + 0.03 * Math.sin(this._waveTime * 2 + i));
          ctx.strokeStyle =
            disturbanceIntensity > surgeIntensity
              ? `rgba(154, 134, 255, ${Math.max(0, alpha * 1.15)})`
              : `rgba(110, 224, 255, ${Math.max(0, alpha)})`;
          ctx.beginPath();
          for (let x = 0; x <= viewport.width; x += 36) {
            const waveY =
              baseY +
              Math.sin(x * 0.012 + this._waveTime * 3.2 + i * 0.9) * (4 + waveAmp * 7);
            if (x === 0) ctx.moveTo(x, waveY);
            else ctx.lineTo(x, waveY);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Screen-edge warning / elevated / critical / surge / eclipse border pulse
      const isSurge = surgePhase === "active" || surgePhase === "warning";
      const isDisturb = disturbancePhase === "active" || disturbancePhase === "warning";
      const isEclipse = eclipsePhase === "active" || eclipsePhase === "warning";
      if (pressureState !== "safe" || isSurge || isDisturb || isEclipse) {
        const pulse =
          0.5 + 0.5 * Math.sin(this._waveTime * (pressureState === "critical" ? 7 : 4));
        const isCritOrActive = pressureState === "critical" || surgePhase === "active";
        const isWarn = pressureState === "warning" || surgePhase === "warning";
        const edgeAlpha = isCritOrActive
          ? 0.18 + pulse * 0.16
          : isWarn
            ? 0.1 + pulse * 0.1
            : 0.06 + pulse * 0.07;
        const rgb = isCritOrActive
          ? "255, 86, 102"
          : isWarn
            ? "255, 184, 92"
            : isEclipse && pressureState === "safe"
              ? "96, 184, 255"
              : isDisturb && pressureState === "safe"
                ? "154, 134, 255"
                : "255, 224, 120";

        const edgeGrad = ctx.createRadialGradient(
          viewport.centerX,
          viewport.centerY,
          Math.min(viewport.width, viewport.height) * 0.36,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.72
        );
        edgeGrad.addColorStop(0, `rgba(${rgb}, 0)`);
        edgeGrad.addColorStop(1, `rgba(${rgb}, ${edgeAlpha})`);
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

      // Safe-pressure stabilization recovery glow
      if (stabilizePulse > 0.01) {
        const safeGrad = ctx.createRadialGradient(
          viewport.centerX,
          viewport.centerY,
          Math.min(viewport.width, viewport.height) * 0.35,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.75
        );
        safeGrad.addColorStop(0, "rgba(78, 242, 228, 0)");
        safeGrad.addColorStop(1, `rgba(78, 242, 228, ${stabilizePulse * 0.22})`);
        ctx.fillStyle = safeGrad;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

      // Dramatic finale portal underwater illumination
      if (finaleIntensity > 0.01) {
        const finaleGrad = ctx.createRadialGradient(
          viewport.centerX,
          viewport.centerY,
          12,
          viewport.centerX,
          viewport.centerY,
          Math.max(viewport.width, viewport.height) * 0.65
        );
        if (this.theme === "final_portal") {
          finaleGrad.addColorStop(0, `rgba(78, 242, 228, ${finaleIntensity * 0.28})`);
          finaleGrad.addColorStop(0.42, `rgba(192, 132, 252, ${finaleIntensity * 0.26})`);
          finaleGrad.addColorStop(1, "rgba(0, 0, 3, 0)");
        } else if (this.theme === "celestial_abyss") {
          finaleGrad.addColorStop(0, `rgba(96, 184, 255, ${finaleIntensity * 0.26})`);
          finaleGrad.addColorStop(0.42, `rgba(139, 123, 255, ${finaleIntensity * 0.22})`);
          finaleGrad.addColorStop(1, "rgba(1, 1, 6, 0)");
        } else if (this.theme === "trench") {
          finaleGrad.addColorStop(0, `rgba(78, 242, 228, ${finaleIntensity * 0.24})`);
          finaleGrad.addColorStop(0.42, `rgba(139, 123, 255, ${finaleIntensity * 0.2})`);
          finaleGrad.addColorStop(1, "rgba(2, 3, 11, 0)");
        } else {
          finaleGrad.addColorStop(0, `rgba(78, 242, 228, ${finaleIntensity * 0.22})`);
          finaleGrad.addColorStop(0.45, `rgba(70, 184, 255, ${finaleIntensity * 0.14})`);
          finaleGrad.addColorStop(1, "rgba(1, 5, 14, 0)");
        }
        ctx.fillStyle = finaleGrad;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }
    }

    _rebuildParticles() {
      const counts = DENSITY_MAP[this.density] || DENSITY_MAP.high;
      const tints =
        this.theme === "final_portal"
          ? ["#4ef2e4", "#c084fc", "#38bdf8", "#a855f7", "#e9d5ff"]
          : this.theme === "celestial_abyss"
            ? ["#60b8ff", "#4ef2e4", "#a78bfa", "#e0f2fe"]
            : this.theme === "trench"
              ? ["#4ef2e4", "#9a86ff", "#c084fc", "#46b8ff"]
              : ["#4ef2e4", "#46b8ff", "#8defff"];

      this.motes = [];
      for (let i = 0; i < counts.motes; i += 1) {
        this.motes.push({
          nx: Math.random(),
          ny: Math.random(),
          depth: 0.25 + Math.random() * 0.85,
          radius: 0.8 + Math.random() * 1.8,
          vx: (Math.random() - 0.5) * 0.012,
          vy: (Math.random() - 0.5) * 0.01 - 0.003,
          phase: Math.random() * TWO_PI,
          pulseSpeed: 1.0 + Math.random() * 2.2,
          tint: tints[i % tints.length],
        });
      }

      this.bubbles = [];
      for (let i = 0; i < counts.bubbles; i += 1) {
        this.bubbles.push({
          nx: Math.random(),
          ny: Math.random(),
          depth: 0.3 + Math.random() * 0.7,
          radius: 1.2 + Math.random() * 2.8,
          riseSpeed: 0.018 + Math.random() * 0.04,
          swayPhase: Math.random() * TWO_PI,
          swaySpeed: 1.0 + Math.random() * 1.6,
          swayAmp: 3 + Math.random() * 7,
          alpha: 0.14 + Math.random() * 0.26,
        });
      }
    }

    _initRays() {
      this.rays = [];
      for (let i = 0; i < 4; i += 1) {
        this.rays.push({
          xFrac: 0.18 + i * 0.22,
          topW: 40 + (i % 2) * 28,
          bottomW: 150 + (i % 2) * 55,
          tilt: -0.14 + i * 0.08,
          phase: i * 1.25,
          speed: 0.32 + i * 0.08,
        });
      }
    }
  }

  Nautilus.DepthEnvironment = DepthEnvironment;
})(globalThis);
