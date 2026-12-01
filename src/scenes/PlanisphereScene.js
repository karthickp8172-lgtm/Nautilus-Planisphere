(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;
  const ZENITH_ANGLE = -Math.PI * 0.5;
  const GLYPHS = ["α", "β", "γ", "δ", "ε", "ζ", "η", "θ", "ι"];

  function normalizeAngle(rad) {
    let x = (rad + Math.PI) % TWO_PI;
    if (x < 0) x += TWO_PI;
    return x - Math.PI;
  }

  /**
   * Playable celestial/nautilus planisphere scene with radial star-wheel rotation,
   * constellation matching, alignment feedback (visual + audio), pressure & hazards.
   */
  class PlanisphereScene {
    /**
     * @param {object} [options]
     * @param {(metrics: object) => void} [options.onMetrics]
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
      this.ripples = [];
      this.burstParticles = [];
      this.callouts = [];

      this.bearing = 0;
      this.targetBearing = 0;
      this.angularVelocity = 0;
      this.autoDriftSpeed = 0.06;

      this.zoom = 1;
      this.targetZoom = 1;

      this.parallaxX = 0;
      this.parallaxY = 0;
      this._metricsTimer = 0;

      this.pressure = 0;
      this.levelElapsed = 0;
      this.portalCharge = 0;
      this.alignmentPct = 0;
      this.inAlignmentZone = false;
      this.inHazardAlert = false;
      this.flashAlpha = 0;
      this._hazardBuzzCooldown = 0;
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
      this.angularVelocity = 0;
      this.zoom = 1;
      this.targetZoom = 1;
      this.parallaxX = 0;
      this.parallaxY = 0;
      this.pressure = 0;
      this.levelElapsed = 0;
      this.portalCharge = 0;
      this.alignmentPct = 0;
      this.inAlignmentZone = false;
      this.inHazardAlert = false;
      this.flashAlpha = 0;
      this._hazardBuzzCooldown = 0;
      this.ripples = [];
      this.burstParticles = [];
      this.callouts = [];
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
        // Target sockets form a clean celestial constellation on the fixed sky frame
        const targetAngle = ZENITH_ANGLE + (i / cfg.nodeCount) * TWO_PI + (cfg.id * 0.27);
        // Wheel star nodes start offset by a non-trivial angle so every match requires rotation
        const wheelOffset = 0.85 + ((i * 1.15) % (TWO_PI - 1.5));
        const angle = targetAngle + wheelOffset;

        this.nodes.push({
          id: i + 1,
          glyph: GLYPHS[i % GLYPHS.length],
          angle,
          targetAngle,
          ringFrac: activeRings[i % activeRings.length],
          charge: 0,
          calibrated: false,
          pulsePhase: i * 0.85,
        });
      }

      this.depthZones = [];
      for (let i = 0; i < cfg.depthGradients; i += 1) {
        const angle = ZENITH_ANGLE + 1.2 + (i * TWO_PI) / Math.max(1, cfg.depthGradients);
        this.depthZones.push({
          angle,
          halfArc: 0.24,
          pulsePhase: i * 1.4,
        });
      }

      this.hazards = [];
      for (let i = 0; i < cfg.movingHazards; i += 1) {
        this.hazards.push({
          worldAngle: (i * TWO_PI) / Math.max(1, cfg.movingHazards) + 0.45,
          speed: (i % 2 === 0 ? 1 : -1) * (0.45 + i * 0.14 + cfg.id * 0.05),
          halfArc: 0.19,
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

      this._updateEffects(dt);

      if (this.outcome !== null) {
        for (const star of this.stars) {
          star.phase += star.twinkleSpeed * dt;
        }
        return;
      }

      this.levelElapsed += dt;
      this._hazardBuzzCooldown = Math.max(0, this._hazardBuzzCooldown - dt);

      const isPrecision =
        input.isKeyDown("ShiftLeft") || input.isKeyDown("ShiftRight");
      const keyRotateSpeed = isPrecision ? 0.68 : 1.9;
      let keyRotating = false;

      if (input.isKeyDown("KeyA") || input.isKeyDown("ArrowLeft")) {
        this.targetBearing -= keyRotateSpeed * dt;
        this.angularVelocity = -keyRotateSpeed * 0.45;
        keyRotating = true;
      }
      if (input.isKeyDown("KeyD") || input.isKeyDown("ArrowRight")) {
        this.targetBearing += keyRotateSpeed * dt;
        this.angularVelocity = keyRotateSpeed * 0.45;
        keyRotating = true;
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

      // True radial angular drag around planisphere center
      let pointerDragging = false;
      if (input.pointer.isDown && (input.pointer.dx !== 0 || input.pointer.dy !== 0)) {
        pointerDragging = true;
        const currX = input.pointer.x - viewport.centerX;
        const currY = input.pointer.y - viewport.centerY;
        const prevX = currX - input.pointer.dx;
        const prevY = currY - input.pointer.dy;
        const distSq = currX * currX + currY * currY;

        let dAngle = 0;
        if (distSq >= 324) {
          dAngle = normalizeAngle(Math.atan2(currY, currX) - Math.atan2(prevY, prevX));
        } else {
          dAngle = input.pointer.dx * 0.006;
        }

        this.targetBearing += dAngle;
        const instantVel = dAngle / Math.max(dt, 0.008);
        this.angularVelocity = Math.max(-7.5, Math.min(7.5, instantVel));
      } else if (!keyRotating) {
        // Inertial spin decay + gentle celestial drift when settled outside alignment
        if (Math.abs(this.angularVelocity) > 0.01) {
          this.targetBearing += this.angularVelocity * dt;
          this.angularVelocity *= Math.exp(-4.2 * dt);
        } else {
          this.angularVelocity = 0;
          if (!this.inAlignmentZone) {
            this.targetBearing += this.autoDriftSpeed * dt;
          }
        }
      }

      if (input.pointer.hasMoved && viewport.width > 0 && viewport.height > 0) {
        const normX = (input.pointer.x - viewport.centerX) / viewport.centerX;
        const normY = (input.pointer.y - viewport.centerY) / viewport.centerY;
        const lerpFactor = Math.min(1, dt * 4);
        this.parallaxX += (normX * 24 - this.parallaxX) * lerpFactor;
        this.parallaxY += (normY * 24 - this.parallaxY) * lerpFactor;
      }

      this.targetZoom = Math.max(0.6, Math.min(2.2, this.targetZoom));

      this._updateConstellationMatching(dt, input, pointerDragging, keyRotating);

      const smooth = Math.min(1, dt * 13);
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

      this._metricsTimer += dt;
      if (this._metricsTimer >= 0.07) {
        this._metricsTimer = 0;
        this._emitMetrics();
      }
    }

    /**
     * Evaluates constellation star-to-socket alignment, magnetic assist, lock-in FX, and pressure.
     * @param {number} dt
     * @param {object} input
     * @param {boolean} pointerDragging
     * @param {boolean} keyRotating
     */
    _updateConstellationMatching(dt, input, pointerDragging, keyRotating) {
      const cfg = this.levelConfig;
      const toleranceRad = (cfg.alignmentToleranceDeg * Math.PI) / 180;

      for (const node of this.nodes) {
        node.pulsePhase += dt * 3.0;
      }

      const activeNode = this.nodes.find((n) => !n.calibrated) || null;
      const calibratedCount = this.nodes.filter((n) => n.calibrated).length;

      // Determine active target angle (active node socket, or Zenith for final portal)
      const activeSocketAngle = activeNode ? activeNode.targetAngle : ZENITH_ANGLE;

      // Check hazard overlap on the active target socket
      let hazardActive = false;
      for (const zone of this.depthZones) {
        const worldZoneAngle = zone.angle + this.bearing;
        if (Math.abs(normalizeAngle(worldZoneAngle - activeSocketAngle)) <= zone.halfArc) {
          hazardActive = true;
          break;
        }
      }
      for (const hazard of this.hazards) {
        if (Math.abs(normalizeAngle(hazard.worldAngle - activeSocketAngle)) <= hazard.halfArc) {
          hazardActive = true;
          break;
        }
      }
      this.inHazardAlert = hazardActive;
      if (hazardActive && this._hazardBuzzCooldown <= 0 && cfg.hasPressureGauge) {
        this._hazardBuzzCooldown = 1.25;
        if (this.soundCue) {
          this.soundCue.playHazardBuzz();
        }
      }

      // Evaluate constellation match for the active star node
      if (activeNode) {
        const worldStarAngle = activeNode.angle + this.bearing;
        const delta = normalizeAngle(activeNode.targetAngle - worldStarAngle);
        const absDelta = Math.abs(delta);

        this.alignmentPct = Math.round(
          Math.max(0, Math.min(100, (1 - Math.max(0, absDelta - toleranceRad * 0.5) / Math.PI) * 100))
        );

        const wasInZone = this.inAlignmentZone;
        this.inAlignmentZone = absDelta <= toleranceRad;

        if (this.inAlignmentZone) {
          if (!wasInZone && this.soundCue) {
            this.soundCue.playAlignEnter();
          }

          // Gentle magnetic centering assist when user is not fast-dragging
          if (!pointerDragging && !keyRotating && Math.abs(this.angularVelocity) < 0.6) {
            this.targetBearing += delta * Math.min(1, dt * 6);
          }

          // Optional quick-lock pulse via E or Enter
          if (input.wasKeyPressed("KeyE") || input.wasKeyPressed("Enter")) {
            activeNode.charge = Math.min(1, activeNode.charge + 0.55);
          }

          const speedFactor = hazardActive ? 0.45 : 1.0;
          activeNode.charge = Math.min(
            1,
            activeNode.charge + (dt / cfg.lockDuration) * speedFactor
          );

          if (activeNode.charge >= 1) {
            this._lockNode(activeNode, calibratedCount);
          }
        } else {
          activeNode.charge = Math.max(0, activeNode.charge - dt * 0.8);
        }
      } else {
        this.inAlignmentZone = false;
        this.alignmentPct = 100;
      }

      // Pressure accumulation on Levels 2–5
      if (cfg.hasPressureGauge) {
        let rate = cfg.pressureRate;
        if (hazardActive) {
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
              reason: "Abyssal hull pressure reached 100% before constellation calibration finished.",
            });
          }
          return;
        }
      }

      // Completion check (plus Final Sky Portal activation on Level 5)
      const allCalibrated = this.nodes.every((n) => n.calibrated);
      if (allCalibrated) {
        if (cfg.hasPortalCore) {
          const portalRate = hazardActive ? 0.35 : 0.78;
          this.portalCharge = Math.min(1, this.portalCharge + portalRate * dt);
          if (this.portalCharge >= 1) {
            this._triggerLevelComplete();
          }
        } else {
          this._triggerLevelComplete();
        }
      }
    }

    /**
     * Locks a matched star node into its target constellation socket with visual + audio feedback.
     * @param {object} node
     * @param {number} priorCount
     */
    _lockNode(node, priorCount) {
      node.calibrated = true;
      node.charge = 1;

      if (this.levelConfig.hasPressureGauge) {
        this.pressure = Math.max(0, this.pressure - 22);
      }

      this.flashAlpha = 0.24;
      this._spawnAlignmentEffects(node.targetAngle, node.ringFrac, `${node.glyph} MATCHED`);

      if (this.soundCue) {
        this.soundCue.playNodeLocked(priorCount);
      }
      this._emitMetrics();
    }

    _spawnAlignmentEffects(angle, ringFrac, label) {
      this.ripples.push({
        angle,
        ringFrac,
        progress: 0,
        duration: 0.75,
        color: this.levelConfig.accent,
      });

      for (let i = 0; i < 16; i += 1) {
        const burstAngle = (i / 16) * TWO_PI + Math.random() * 0.25;
        const speed = 35 + Math.random() * 75;
        this.burstParticles.push({
          angle,
          ringFrac,
          ox: 0,
          oy: 0,
          vx: Math.cos(burstAngle) * speed,
          vy: Math.sin(burstAngle) * speed,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          radius: 1.5 + Math.random() * 2.2,
          tint: i % 3 === 0 ? "#f4c96b" : this.levelConfig.accent,
        });
      }

      this.callouts.push({
        angle,
        ringFrac,
        text: label,
        life: 0,
        maxLife: 1.15,
      });
    }

    _updateEffects(dt) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 0.65);

      for (let i = this.ripples.length - 1; i >= 0; i -= 1) {
        const r = this.ripples[i];
        r.progress += dt / r.duration;
        if (r.progress >= 1) {
          this.ripples.splice(i, 1);
        }
      }

      for (let i = this.burstParticles.length - 1; i >= 0; i -= 1) {
        const p = this.burstParticles[i];
        p.life += dt;
        p.ox += p.vx * dt;
        p.oy += p.vy * dt;
        p.vx *= Math.exp(-3 * dt);
        p.vy *= Math.exp(-3 * dt);
        if (p.life >= p.maxLife) {
          this.burstParticles.splice(i, 1);
        }
      }

      for (let i = this.callouts.length - 1; i >= 0; i -= 1) {
        const c = this.callouts[i];
        c.life += dt;
        if (c.life >= c.maxLife) {
          this.callouts.splice(i, 1);
        }
      }
    }

    _triggerLevelComplete() {
      this.outcome = "won";
      this.flashAlpha = 0.35;
      this._spawnAlignmentEffects(ZENITH_ANGLE, 0, "CONSTELLATION ALIGNED");
      this._emitMetrics();
      if (this.soundCue) {
        this.soundCue.playLevelWon();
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

      if (this.flashAlpha > 0) {
        ctx.fillStyle = `rgba(93, 226, 212, ${this.flashAlpha * 0.35})`;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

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
      const activeNode = this.nodes.find((n) => !n.calibrated) || null;

      ctx.save();
      ctx.translate(viewport.centerX, viewport.centerY);

      // Outer brass astrolabe bezel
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

      // Concentric orbital rings per level configuration
      const ringRadiiPool = [0.42, 0.56, 0.7, 0.82];
      for (let i = 0; i < this.levelConfig.ringCount; i += 1) {
        ctx.strokeStyle = "rgba(93, 226, 212, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseRadius * ringRadiiPool[i], 0, TWO_PI);
        ctx.stroke();
      }

      // Fixed Celestial Target Constellation Blueprint & Sockets
      this._drawTargetConstellation(ctx, baseRadius, activeNode, accent);

      // Rotating Star-Wheel Layer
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

      // Wheel constellation star filaments
      if (this.levelConfig.interconnected && this.nodes.length > 1) {
        ctx.strokeStyle = "rgba(139, 123, 255, 0.25)";
        ctx.lineWidth = 1.1;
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

      // Draw rotating Star-Wheel Nodes (uncalibrated stars move with wheel)
      for (const node of this.nodes) {
        if (node.calibrated) continue;
        const isActive = activeNode && activeNode.id === node.id;
        const r = baseRadius * node.ringFrac;
        const x = Math.cos(node.angle) * r;
        const y = Math.sin(node.angle) * r;
        const pulse = 0.5 + 0.5 * Math.sin(node.pulsePhase);

        if (this._bioluminescence) {
          ctx.fillStyle = isActive ? this.levelConfig.accentSoft : "rgba(142, 169, 199, 0.14)";
          ctx.beginPath();
          ctx.arc(x, y, isActive ? 14 + pulse * 3 : 9, 0, TWO_PI);
          ctx.fill();
        }

        ctx.fillStyle = isActive ? accent : "rgba(210, 228, 248, 0.72)";
        ctx.beginPath();
        ctx.arc(x, y, isActive ? 5.8 : 4.2, 0, TWO_PI);
        ctx.fill();

        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#030913";
        ctx.fillText(node.glyph, x, y + 0.5);
      }

      // Orbiting reference astrolabe node (Phase 01 continuity)
      const orbitAngle = elapsed * 0.5;
      const orbitR = baseRadius * 0.62;
      const nodeX = Math.cos(orbitAngle) * orbitR;
      const nodeY = Math.sin(orbitAngle) * orbitR;

      if (this._bioluminescence) {
        ctx.fillStyle = "rgba(93, 226, 212, 0.18)";
        ctx.beginPath();
        ctx.arc(nodeX, nodeY, 9, 0, TWO_PI);
        ctx.fill();
      }

      ctx.fillStyle = "#5de2d4";
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, 3.6, 0, TWO_PI);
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
          ctx.fillStyle = `rgba(93, 226, 212, ${0.22 + this.portalCharge * 0.5})`;
          ctx.beginPath();
          ctx.arc(0, 0, portalR * (0.35 + this.portalCharge * 0.65), 0, TWO_PI);
          ctx.fill();
        }
      }

      // Alignment FX: Ripples, Starlight Bursts & Callouts
      this._drawAlignmentEffects(ctx, baseRadius);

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
     * Draws fixed celestial constellation sockets, progressive matching lines,
     * active target beacon, and alignment arc guide.
     */
    _drawTargetConstellation(ctx, baseRadius, activeNode, accent) {
      // Blueprint dashed constellation chord connecting target sockets
      if (this.nodes.length > 1) {
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = "rgba(142, 169, 199, 0.24)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < this.nodes.length; i += 1) {
          const n = this.nodes[i];
          const r = baseRadius * n.ringFrac;
          const x = Math.cos(n.targetAngle) * r;
          const y = Math.sin(n.targetAngle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (this.nodes.length > 2) ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Illuminated constellation lines between calibrated sockets
      const calibratedNodes = this.nodes.filter((n) => n.calibrated);
      if (calibratedNodes.length > 1) {
        ctx.save();
        ctx.strokeStyle = "rgba(109, 245, 178, 0.85)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < calibratedNodes.length; i += 1) {
          const n = calibratedNodes[i];
          const r = baseRadius * n.ringFrac;
          const x = Math.cos(n.targetAngle) * r;
          const y = Math.sin(n.targetAngle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (calibratedNodes.length === this.nodes.length && this.nodes.length > 2) {
          ctx.closePath();
        }
        ctx.stroke();
        ctx.restore();
      }

      // Angular alignment guide arc from active star node to its target socket
      if (activeNode) {
        const r = baseRadius * activeNode.ringFrac;
        const worldStarAngle = activeNode.angle + this.bearing;
        const delta = normalizeAngle(activeNode.targetAngle - worldStarAngle);

        ctx.save();
        ctx.strokeStyle = this.inAlignmentZone
          ? "rgba(109, 245, 178, 0.72)"
          : "rgba(244, 201, 107, 0.34)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, worldStarAngle, worldStarAngle + delta, delta < 0);
        ctx.stroke();

        // Sightline to active target socket
        ctx.strokeStyle = this.inHazardAlert
          ? "rgba(255, 107, 107, 0.45)"
          : "rgba(93, 226, 212, 0.26)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(activeNode.targetAngle) * baseRadius, Math.sin(activeNode.targetAngle) * baseRadius);
        ctx.stroke();
        ctx.restore();
      }

      // Draw each target constellation socket
      for (const node of this.nodes) {
        const r = baseRadius * node.ringFrac;
        const x = Math.cos(node.targetAngle) * r;
        const y = Math.sin(node.targetAngle) * r;
        const isActive = activeNode && activeNode.id === node.id;

        if (node.calibrated) {
          if (this._bioluminescence) {
            ctx.fillStyle = "rgba(109, 245, 178, 0.28)";
            ctx.beginPath();
            ctx.arc(x, y, 15, 0, TWO_PI);
            ctx.fill();
          }
          ctx.fillStyle = "#6df5b2";
          ctx.beginPath();
          ctx.arc(x, y, 6.5, 0, TWO_PI);
          ctx.fill();

          ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#030913";
          ctx.fillText(node.glyph, x, y + 0.5);
        } else {
          const pulse = 0.5 + 0.5 * Math.sin(node.pulsePhase);
          ctx.strokeStyle = isActive
            ? this.inHazardAlert
              ? "#ff6b6b"
              : this.inAlignmentZone
                ? "#6df5b2"
                : accent
            : "rgba(142, 169, 199, 0.32)";
          ctx.lineWidth = isActive ? 2.2 : 1.2;
          ctx.beginPath();
          ctx.arc(x, y, isActive ? 11 + pulse * 2.5 : 8, 0, TWO_PI);
          ctx.stroke();

          if (isActive && node.charge > 0) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.arc(x, y, 14, -Math.PI * 0.5, -Math.PI * 0.5 + node.charge * TWO_PI);
            ctx.stroke();
          }

          ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isActive ? "#eaf4ff" : "rgba(142, 169, 199, 0.55)";
          ctx.fillText(node.glyph, x, y + 0.5);
        }
      }
    }

    _drawAlignmentEffects(ctx, baseRadius) {
      for (const ripple of this.ripples) {
        const r = baseRadius * ripple.ringFrac;
        const x = Math.cos(ripple.angle) * r;
        const y = Math.sin(ripple.angle) * r;
        const radius = 10 + ripple.progress * 44;
        ctx.save();
        ctx.globalAlpha = 1 - ripple.progress;
        ctx.strokeStyle = ripple.color;
        ctx.lineWidth = 2.5 * (1 - ripple.progress * 0.6);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }

      for (const p of this.burstParticles) {
        const r = baseRadius * p.ringFrac;
        const x = Math.cos(p.angle) * r + p.ox;
        const y = Math.sin(p.angle) * r + p.oy;
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.tint;
        ctx.beginPath();
        ctx.arc(x, y, p.radius, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }

      for (const c of this.callouts) {
        const r = baseRadius * c.ringFrac;
        const x = Math.cos(c.angle) * r;
        const y = Math.sin(c.angle) * r - 20 - (c.life / c.maxLife) * 22;
        const alpha = 1 - Math.pow(c.life / c.maxLife, 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#6df5b2";
        ctx.fillText(c.text, x, y);
        ctx.restore();
      }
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
      if (ctx.roundRect) {
        ctx.roundRect(x - 10, y - 24, w + 20, 46, 8);
      } else {
        ctx.rect(x - 10, y - 24, w + 20, 46);
      }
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
      const activeNode = this.nodes.find((n) => !n.calibrated) || null;
      this.onMetrics({
        bearingDeg,
        zoom: this.zoom,
        calibratedCount,
        totalNodes: this.nodes.length,
        activeGlyph: activeNode ? activeNode.glyph : null,
        alignmentPct: this.alignmentPct,
        inAlignmentZone: this.inAlignmentZone,
        pressure: this.pressure,
        hasPressureGauge: this.levelConfig.hasPressureGauge,
        portalCharge: this.portalCharge,
        hasPortalCore: this.levelConfig.hasPortalCore,
      });
    }
  }

  Nautilus.PlanisphereScene = PlanisphereScene;
})(globalThis);
