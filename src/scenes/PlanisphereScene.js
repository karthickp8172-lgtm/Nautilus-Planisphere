(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;
  const ZENITH_ANGLE = -Math.PI * 0.5;

  function normalizeAngle(rad) {
    let x = (rad + Math.PI) % TWO_PI;
    if (x < 0) x += TWO_PI;
    return x - Math.PI;
  }

  /**
   * Playable celestial/nautilus planisphere scene supporting all 5 level configurations,
   * zenith node calibration, pressure gauge, depth gradients, moving hazards, and Sky Portal.
   */
  class PlanisphereScene {
    /**
     * @param {object} [options]
     * @param {(metrics: {
     *   bearingDeg: number,
     *   zoom: number,
     *   calibratedCount: number,
     *   totalNodes: number,
     *   pressure: number,
     *   hasPressureGauge: boolean,
     *   portalCharge: number,
     *   hasPortalCore: boolean,
     * }) => void} [options.onMetrics]
     * @param {import("../state/SettingsStore.js").SettingsStore} [options.settingsStore]
     * @param {import("../state/SettingsStore.js").SoundCue} [options.soundCue]
     * @param {(info: { level: number, sectorName: string, elapsed: number }) => void} [options.onLevelComplete]
     * @param {(info: { level: number, sectorName: string, reason: string }) => void} [options.onLevelFailed]
     */
    constructor({
      onMetrics = null,
      settingsStore = null,
      soundCue = null,
      onLevelComplete = null,
      onLevelFailed = null,
    } = {}) {
      this.onMetrics = onMetrics;
      this.settingsStore = settingsStore;
      this.soundCue = soundCue;
      this.onLevelComplete = onLevelComplete;
      this.onLevelFailed = onLevelFailed;
      this.allowPause = true;

      this.currentLevel = 1;
      this.levelConfig = Nautilus.getLevelConfig(1);
      this.sectorName = this.levelConfig.sectorName;

      this.stars = [];
      this.nodes = [];
      this.depthZones = [];
      this.hazards = [];

      this.bearing = 0;
      this.targetBearing = 0;
      this.autoDriftSpeed = 0.06;

      this.zoom = 1;
      this.targetZoom = 1;

      this.parallaxX = 0;
      this.parallaxY = 0;
      this._metricsTimer = 0;

      this.pressure = 0;
      this.levelElapsed = 0;
      this.portalCharge = 0;
      this.inHazardAlert = false;
      this.outcome = null; // null | "won" | "failed"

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
      const requestedId = payload && payload.level ? Number(payload.level) : 1;
      this.levelConfig = Nautilus.getLevelConfig(requestedId);
      this.currentLevel = this.levelConfig.id;
      this.sectorName =
        (payload && payload.sectorName) || this.levelConfig.sectorName;
      this.autoDriftSpeed = this.levelConfig.autoDriftSpeed;

      this._generateStars(this._starCountForDensity());
      this._buildLevelEntities();

      this.bearing = 0;
      this.targetBearing = 0;
      this.zoom = 1;
      this.targetZoom = 1;
      this.parallaxX = 0;
      this.parallaxY = 0;
      this.pressure = 0;
      this.levelElapsed = 0;
      this.portalCharge = 0;
      this.inHazardAlert = false;
      this.outcome = null;
      this._metricsTimer = 0;
      this._emitMetrics();
      void context;
    }

    _starCountForDensity() {
      if (this._density === "low") return 80;
      if (this._density === "medium") return 130;
      return 180;
    }

    _buildLevelEntities() {
      const cfg = this.levelConfig;
      const ringRadiiPool = [0.42, 0.56, 0.7, 0.82];
      const activeRings = ringRadiiPool.slice(0, cfg.ringCount);

      this.nodes = [];
      for (let i = 0; i < cfg.nodeCount; i += 1) {
        const span = TWO_PI - 1.1;
        const offset = 0.65 + (i / Math.max(1, cfg.nodeCount - 1)) * span;
        this.nodes.push({
          id: i + 1,
          angle: ZENITH_ANGLE + (cfg.nodeCount === 2 ? (i === 0 ? 0.9 : -1.1) : offset),
          ringFrac: activeRings[i % activeRings.length],
          charge: 0,
          calibrated: false,
          pulsePhase: i * 0.9,
        });
      }

      this.depthZones = [];
      for (let i = 0; i < cfg.depthGradients; i += 1) {
        const angle = ZENITH_ANGLE + 1.35 + (i * TWO_PI) / Math.max(1, cfg.depthGradients);
        this.depthZones.push({
          angle,
          halfArc: 0.24,
          pulsePhase: i * 1.4,
        });
      }

      this.hazards = [];
      for (let i = 0; i < cfg.movingHazards; i += 1) {
        this.hazards.push({
          worldAngle: (i * TWO_PI) / Math.max(1, cfg.movingHazards) + 0.4,
          speed: (i % 2 === 0 ? 1 : -1) * (0.45 + i * 0.14 + cfg.id * 0.05),
          halfArc: 0.18,
          ringFrac: activeRings[i % activeRings.length],
        });
      }
    }

    /**
     * @param {number} dt
     * @param {object} context
     */
    update(dt, context) {
      const { input, viewport } = context;

      if (this.outcome !== null) {
        for (const star of this.stars) {
          star.phase += star.twinkleSpeed * dt;
        }
        return;
      }

      this.levelElapsed += dt;

      const rotateSpeed = 1.65;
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

      for (const zone of this.depthZones) {
        zone.pulsePhase += dt * 2.2;
      }

      for (const hazard of this.hazards) {
        hazard.worldAngle += hazard.speed * dt;
      }

      this._updateCalibrationAndPressure(dt);

      this._metricsTimer += dt;
      if (this._metricsTimer >= 0.08) {
        this._metricsTimer = 0;
        this._emitMetrics();
      }
    }

    /**
     * @param {number} dt
     */
    _updateCalibrationAndPressure(dt) {
      const cfg = this.levelConfig;
      const toleranceRad = (cfg.alignmentToleranceDeg * Math.PI) / 180;

      // Check hazard overlap at the zenith calibration beam
      let hazardActiveAtZenith = false;
      for (const zone of this.depthZones) {
        const worldZoneAngle = zone.angle + this.bearing;
        if (Math.abs(normalizeAngle(worldZoneAngle - ZENITH_ANGLE)) <= zone.halfArc) {
          hazardActiveAtZenith = true;
          break;
        }
      }
      for (const hazard of this.hazards) {
        if (Math.abs(normalizeAngle(hazard.worldAngle - ZENITH_ANGLE)) <= hazard.halfArc) {
          hazardActiveAtZenith = true;
          break;
        }
      }
      this.inHazardAlert = hazardActiveAtZenith;

      // Update node calibration progress
      let calibratedCount = 0;
      for (const node of this.nodes) {
        node.pulsePhase += dt * 3.0;
        if (node.calibrated) {
          calibratedCount += 1;
          continue;
        }

        const worldAngle = node.angle + this.bearing;
        const delta = Math.abs(normalizeAngle(worldAngle - ZENITH_ANGLE));
        if (delta <= toleranceRad) {
          const speedFactor = hazardActiveAtZenith ? 0.45 : 1;
          node.charge = Math.min(1, node.charge + (dt / cfg.lockDuration) * speedFactor);
          if (node.charge >= 1) {
            node.calibrated = true;
            calibratedCount += 1;
            if (cfg.hasPressureGauge) {
              this.pressure = Math.max(0, this.pressure - 22);
            }
            if (this.soundCue) {
              this.soundCue.playSelect();
            }
            this._emitMetrics();
          }
        } else {
          node.charge = Math.max(0, node.charge - dt * 0.7);
        }
      }

      // Pressure accumulation on Levels 2–5
      if (cfg.hasPressureGauge) {
        let rate = cfg.pressureRate;
        if (hazardActiveAtZenith) {
          rate += 5.0;
        }
        this.pressure = Math.min(100, this.pressure + rate * dt);
        if (this.pressure >= 100) {
          this.outcome = "failed";
          this._emitMetrics();
          if (this.soundCue) {
            this.soundCue.playBack();
          }
          if (this.onLevelFailed) {
            this.onLevelFailed({
              level: this.currentLevel,
              sectorName: this.sectorName,
              reason: "Abyssal hull pressure reached 100% before sector calibration finished.",
            });
          }
          return;
        }
      }

      // Check completion (plus Final Sky Portal activation on Level 5)
      if (calibratedCount === this.nodes.length) {
        if (cfg.hasPortalCore) {
          const portalRate = hazardActiveAtZenith ? 0.35 : 0.75;
          this.portalCharge = Math.min(1, this.portalCharge + portalRate * dt);
          if (this.portalCharge >= 1) {
            this._triggerLevelComplete();
          }
        } else {
          this._triggerLevelComplete();
        }
      }
    }

    _triggerLevelComplete() {
      this.outcome = "won";
      this._emitMetrics();
      if (this.soundCue) {
        this.soundCue.playSelect();
      }
      if (this.onLevelComplete) {
        this.onLevelComplete({
          level: this.currentLevel,
          sectorName: this.sectorName,
          elapsed: this.levelElapsed,
        });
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

      if (this.levelConfig.hasPressureGauge) {
        this._drawPressureGauge(ctx, viewport);
      }

      if (engine.isPaused && this.outcome === null) {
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
      const accent = this.levelConfig.accent;

      ctx.save();
      ctx.translate(viewport.centerX, viewport.centerY);

      // Outer brass astrolabe ring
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

      // Inner orbital rings per level configuration
      const ringRadiiPool = [0.42, 0.56, 0.7, 0.82];
      for (let i = 0; i < this.levelConfig.ringCount; i += 1) {
        ctx.strokeStyle = "rgba(93, 226, 212, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseRadius * ringRadiiPool[i], 0, TWO_PI);
        ctx.stroke();
      }

      // Zenith calibration alignment beam
      const beamColor = this.inHazardAlert
        ? "rgba(255, 107, 107, 0.45)"
        : "rgba(93, 226, 212, 0.32)";
      ctx.strokeStyle = beamColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -baseRadius);
      ctx.lineTo(0, -baseRadius * 0.14);
      ctx.stroke();

      // Rotating dial contents
      ctx.save();
      ctx.rotate(this.bearing);

      // Depth gradient hazard wedges (Levels 2–5)
      for (const zone of this.depthZones) {
        const pulse = 0.18 + 0.1 * Math.sin(zone.pulsePhase);
        ctx.fillStyle = `rgba(235, 68, 90, ${pulse})`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, baseRadius * 0.88, zone.angle - zone.halfArc, zone.angle + zone.halfArc);
        ctx.closePath();
        ctx.fill();
      }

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

      // Interconnected constellation lines (Levels 3–5)
      if (this.levelConfig.interconnected && this.nodes.length > 1) {
        ctx.strokeStyle = "rgba(139, 123, 255, 0.36)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let i = 0; i < this.nodes.length; i += 1) {
          const n = this.nodes[i];
          const nx = Math.cos(n.angle) * baseRadius * n.ringFrac;
          const ny = Math.sin(n.angle) * baseRadius * n.ringFrac;
          if (i === 0) ctx.moveTo(nx, ny);
          else ctx.lineTo(nx, ny);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Draw constellation calibration nodes
      for (const node of this.nodes) {
        const r = baseRadius * node.ringFrac;
        const x = Math.cos(node.angle) * r;
        const y = Math.sin(node.angle) * r;
        const pulse = 0.5 + 0.5 * Math.sin(node.pulsePhase);

        if (this._bioluminescence) {
          ctx.fillStyle = node.calibrated
            ? "rgba(109, 245, 178, 0.28)"
            : this.levelConfig.accentSoft;
          ctx.beginPath();
          ctx.arc(x, y, node.calibrated ? 13 : 11 + pulse * 3, 0, TWO_PI);
          ctx.fill();
        }

        if (node.charge > 0 && !node.calibrated) {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(x, y, 10, -Math.PI * 0.5, -Math.PI * 0.5 + node.charge * TWO_PI);
          ctx.stroke();
        }

        ctx.fillStyle = node.calibrated ? "#6df5b2" : accent;
        ctx.beginPath();
        ctx.arc(x, y, node.calibrated ? 5.5 : 5, 0, TWO_PI);
        ctx.fill();
      }

      // Orbiting reference astrolabe node (preserved from Phase 01)
      const orbitAngle = elapsed * 0.5;
      const orbitR = baseRadius * 0.62;
      const nodeX = Math.cos(orbitAngle) * orbitR;
      const nodeY = Math.sin(orbitAngle) * orbitR;

      if (this._bioluminescence) {
        ctx.fillStyle = "rgba(93, 226, 212, 0.22)";
        ctx.beginPath();
        ctx.arc(nodeX, nodeY, 10, 0, TWO_PI);
        ctx.fill();
      }

      ctx.fillStyle = "#5de2d4";
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, 4, 0, TWO_PI);
      ctx.fill();

      ctx.restore();

      // Moving abyssal hazards (world space, Levels 3–5)
      for (const hazard of this.hazards) {
        const r = baseRadius * hazard.ringFrac;
        ctx.strokeStyle = "rgba(255, 102, 102, 0.85)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, r, hazard.worldAngle - hazard.halfArc, hazard.worldAngle + hazard.halfArc);
        ctx.stroke();
      }

      // Level 5 Final Sky Portal core
      if (this.levelConfig.hasPortalCore) {
        const allNodesDone = this.nodes.every((n) => n.calibrated);
        const portalR = baseRadius * 0.2;
        ctx.strokeStyle = allNodesDone ? "#f4c96b" : "rgba(244, 201, 107, 0.3)";
        ctx.lineWidth = allNodesDone ? 3 : 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, portalR, 0, TWO_PI);
        ctx.stroke();

        if (this.portalCharge > 0) {
          ctx.fillStyle = `rgba(93, 226, 212, ${0.2 + this.portalCharge * 0.45})`;
          ctx.beginPath();
          ctx.arc(0, 0, portalR * (0.4 + this.portalCharge * 0.6), 0, TWO_PI);
          ctx.fill();
        }
      }

      // Fixed zenith marker at top of bezel
      ctx.fillStyle = this.inHazardAlert ? "#ff6b6b" : "#d4af6a";
      ctx.beginPath();
      ctx.moveTo(0, -baseRadius - 12);
      ctx.lineTo(-6, -baseRadius - 2);
      ctx.lineTo(6, -baseRadius - 2);
      ctx.closePath();
      ctx.fill();

      // Center hub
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
     * Renders on-canvas hull pressure bar for Levels 2–5.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawPressureGauge(ctx, viewport) {
      const x = 24;
      const y = viewport.height - 84;
      const w = 180;
      const h = 10;
      const pct = Math.max(0, Math.min(1, this.pressure / 100));

      ctx.save();
      ctx.fillStyle = "rgba(5, 14, 27, 0.78)";
      ctx.strokeStyle = this.inHazardAlert
        ? "rgba(255, 107, 107, 0.75)"
        : "rgba(78, 242, 228, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - 10, y - 24, w + 20, 46, 8);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = this.inHazardAlert ? "#ff7b7b" : "#9ec4e6";
      ctx.fillText(
        this.inHazardAlert
          ? `HULL PRESSURE: ${Math.round(this.pressure)}% (HAZARD!)`
          : `HULL PRESSURE: ${Math.round(this.pressure)}%`,
        x,
        y - 8
      );

      ctx.fillStyle = "rgba(142, 169, 199, 0.2)";
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = pct > 0.75 ? "#ff5c6c" : pct > 0.45 ? "#ffb85c" : "#4ef2e4";
      ctx.fillRect(x, y, w * pct, h);
      ctx.restore();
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
      const calibratedCount = this.nodes.filter((n) => n.calibrated).length;
      this.onMetrics({
        bearingDeg,
        zoom: this.zoom,
        calibratedCount,
        totalNodes: this.nodes.length,
        pressure: this.pressure,
        hasPressureGauge: this.levelConfig.hasPressureGauge,
        portalCharge: this.portalCharge,
        hasPortalCore: this.levelConfig.hasPortalCore,
      });
    }
  }

  Nautilus.PlanisphereScene = PlanisphereScene;
})(globalThis);
