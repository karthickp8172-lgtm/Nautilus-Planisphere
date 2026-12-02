(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;
  const ZENITH_ANGLE = -Math.PI * 0.5;

  const normalizeAngle =
    Nautilus.normalizeAngle ||
    function (rad) {
      let x = (rad + Math.PI) % TWO_PI;
      if (x < 0) x += TWO_PI;
      return x - Math.PI;
    };

  /**
   * Playable celestial/nautilus planisphere scene integrating interactive radial star-wheel
   * rotation, constellation recognition & target diagrams, pressure/hazards, and portal activation.
   */
  class PlanisphereScene {
    /**
     * @param {object} [options]
     * @param {(metrics: object) => void} [options.onMetrics]
     * @param {import("../state/SettingsStore.js").SettingsStore} [options.settingsStore]
     * @param {import("../state/SettingsStore.js").SoundCue} [options.soundCue]
     * @param {(info: { level: number, sectorName: string, elapsed: number, constellationsCompleted: number }) => void} [options.onLevelComplete]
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
      this._unsubscribeSettings = null;
      this._spiralUnitData = this._buildSpiralUnitData();

      this.currentLevel = 1;
      this.levelConfig = Nautilus.getLevelConfig(1);
      this.sectorName = this.levelConfig.sectorName;

      this.recognizer = null;
      this.depthEnv = new Nautilus.DepthEnvironment();
      this.pressureSystem = new Nautilus.PressureSystem();

      this.stars = [];
      this.depthZones = [];
      this.hazards = [];
      this.ripples = [];
      this.burstParticles = [];
      this.callouts = [];
      this.successBanner = null;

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
      this.peakPressure = 0;
      this.currentDepthMeters = 420;
      this.maxDepthMeters = 420;
      this.surgesSurvived = 0;
      this.ventsUsed = 0;
      this._lastPatternId = null;
      this.levelElapsed = 0;
      this.portalActive = false;
      this.portalCharge = 0;
      this._completionTriggered = false;
      this.inHazardAlert = false;
      this.flashAlpha = 0;
      this._hazardBuzzCooldown = 0;
      this.outcome = null; // null | "won" | "failed"

      this._density = "high";
      this._bioluminescence = true;

      if (this.settingsStore) {
        this._unsubscribeSettings = this.settingsStore.subscribe((settings) => {
          const densityChanged = settings.particleDensity !== this._density;
          this._density = settings.particleDensity;
          this._bioluminescence = settings.bioluminescence;
          if (densityChanged && this.stars.length > 0) {
            this._generateStars(this._starCountForDensity());
          }
          if (this.depthEnv) {
            this.depthEnv.configure({
              enabled: Boolean(this.levelConfig && this.levelConfig.hasDepthAtmosphere),
              theme: (this.levelConfig && this.levelConfig.atmosphereTheme) || "abyss",
              density: this._density,
              bioluminescence: this._bioluminescence,
            });
          }
        });
      }
    }

    get allowPause() {
      return this.outcome === null;
    }

    destroy() {
      if (this._unsubscribeSettings) {
        this._unsubscribeSettings();
        this._unsubscribeSettings = null;
      }
    }

    _buildSpiralUnitData() {
      const turns = 3.25;
      const maxTheta = turns * TWO_PI;
      const growth = 0.175;
      const invMax = 1 / Math.exp(growth * maxTheta);
      const pts = [];
      for (let i = 0; i <= 200; i += 1) {
        const theta = (i / 200) * maxTheta;
        const rNorm = Math.exp(growth * theta) * invMax;
        pts.push({ ux: Math.cos(theta) * rNorm, uy: Math.sin(theta) * rNorm });
      }
      const spokes = [];
      for (let theta = Math.PI * 0.5; theta <= maxTheta; theta += Math.PI * 0.35) {
        const rOuter = Math.exp(growth * theta) * invMax;
        const rInner = theta > TWO_PI ? Math.exp(growth * (theta - TWO_PI)) * invMax : 0;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        spokes.push({ x1: cos * rInner, y1: sin * rInner, x2: cos * rOuter, y2: sin * rOuter });
      }
      return { pts, spokes };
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

      const patterns = Nautilus.getConstellationsForLevel(this.currentLevel);
      this.recognizer = new Nautilus.ConstellationRecognizer({
        patterns,
        toleranceDeg: this.levelConfig.alignmentToleranceDeg,
        lockDuration: this.levelConfig.lockDuration,
      });

      this._generateStars(this._starCountForDensity());
      this._buildLevelHazards();
      this.pressureSystem.configure(this.levelConfig);
      this.depthEnv.configure({
        enabled: Boolean(this.levelConfig.hasDepthAtmosphere),
        theme: this.levelConfig.atmosphereTheme || "abyss",
        density: this._density,
        bioluminescence: this._bioluminescence,
      });

      this.bearing = 0;
      this.targetBearing = 0;
      this.angularVelocity = 0;
      this.zoom = 1;
      this.targetZoom = 1;
      this.parallaxX = 0;
      this.parallaxY = 0;
      this.pressure = this.pressureSystem.pressure;
      this.peakPressure = this.pressure;
      this.currentDepthMeters = this.levelConfig.baseDepthMeters || 420;
      this.maxDepthMeters = this.currentDepthMeters;
      this.surgesSurvived = 0;
      this.ventsUsed = 0;
      this.survivalScore = 0;
      this.consecutivePuzzles = 0;
      this.survivalMultiplier = 1;
      this.challengeStatusText = this.levelConfig.isSurvivalChallenge ? "Aligning" : "Active";
      this.survivalTimeRemaining = this.levelConfig.isSurvivalChallenge
        ? Number(this.levelConfig.survivalTimeLimitSec || 135)
        : null;
      this._lastPatternId = patterns.length > 0 ? patterns[0].id : null;
      this._lastStageKey = patterns.length > 0 ? `${patterns[0].id}:0` : null;
      this.levelElapsed = 0;
      this.portalActive = false;
      this.portalCharge = 0;
      this._completionTriggered = false;
      this.inHazardAlert = false;
      this.flashAlpha = 0;
      this._hazardBuzzCooldown = 0;
      this.ripples = [];
      this.burstParticles = [];
      this.callouts = [];
      this.successBanner = null;
      if (this.levelConfig.isSurvivalChallenge) {
        this.callouts.push({
          angle: ZENITH_ANGLE,
          ringFrac: 0.48,
          text: "CRITICAL PRESSURE — VENT [V] OR ALIGN!",
          life: 0,
          maxLife: 2.0,
        });
      }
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

    _buildLevelHazards() {
      const cfg = this.levelConfig;
      const ringRadiiPool = [0.44, 0.58, 0.72, 0.82];
      const activeRings = ringRadiiPool.slice(0, cfg.ringCount);

      this.depthZones = [];
      for (let i = 0; i < cfg.depthGradients; i += 1) {
        const angle = ZENITH_ANGLE + 1.15 + (i * TWO_PI) / Math.max(1, cfg.depthGradients);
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
      this.depthEnv.update(
        dt,
        this.pressureSystem.surgeIntensity,
        this.pressureSystem.disturbanceIntensity,
        this.pressureSystem.eclipseIntensity
      );

      if (this.outcome !== null) {
        for (const star of this.stars) {
          star.phase += star.twinkleSpeed * dt;
        }
        return;
      }

      if (input.wasKeyPressed("KeyV")) {
        this.triggerEmergencyVent();
      }

      this.levelElapsed += dt;
      this._hazardBuzzCooldown = Math.max(0, this._hazardBuzzCooldown - dt);

      if (
        this.levelConfig.isSurvivalChallenge &&
        !this.portalActive &&
        this.survivalTimeRemaining !== null
      ) {
        this.survivalTimeRemaining = Math.max(0, this.survivalTimeRemaining - dt);
        if (this.survivalTimeRemaining <= 0) {
          this._triggerLevelFailed(
            "Survival countdown expired before all six-node constellations stabilized."
          );
          return;
        }
      }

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

      const inZone = this.recognizer ? this.recognizer.inAlignmentZone : false;
      const isCelebrating = this.recognizer ? this.recognizer.isCelebrating : false;

      // Radial pointer drag around planisphere center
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
      } else if (!keyRotating && !isCelebrating) {
        if (Math.abs(this.angularVelocity) > 0.01) {
          this.targetBearing += this.angularVelocity * dt;
          this.angularVelocity *= Math.exp(-4.2 * dt);
        } else {
          this.angularVelocity = 0;
          if (!inZone && !this.portalActive) {
            const currentPush =
              this.pressureSystem.disturbancePhase === "active"
                ? this.pressureSystem.disturbanceDir * 0.14
                : 0;
            this.targetBearing += (this.autoDriftSpeed + currentPush) * dt;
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

      this._updateRecognitionAndPortal(dt, input, pointerDragging, keyRotating);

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
     * Triggers emergency pressure vent purge (-20% pressure) when off cooldown.
     * @returns {boolean}
     */
    triggerEmergencyVent() {
      if (this.outcome !== null || this.portalActive) return false;
      const vented = this.pressureSystem.triggerManualVent();
      if (!vented) return false;

      this.pressure = this.pressureSystem.pressure;
      this.ventsUsed += 1;
      this.callouts.push({
        angle: ZENITH_ANGLE,
        ringFrac: 0.48,
        text: "PRESSURE VENTED (-20%)",
        life: 0,
        maxLife: 1.2,
      });
      if (this.soundCue) {
        this.soundCue.playPressureStabilized();
      }
      this._emitMetrics();
      return true;
    }

    /**
     * @param {number} dt
     * @param {object} input
     * @param {boolean} pointerDragging
     * @param {boolean} keyRotating
     */
    _updateRecognitionAndPortal(dt, input, pointerDragging, keyRotating) {
      const cfg = this.levelConfig;
      const pattern = this.recognizer ? this.recognizer.currentPattern : null;
      const anchorAngle =
        pattern && pattern.stars.length > 0 ? pattern.stars[0].angle : ZENITH_ANGLE;

      // Check hazard overlap at primary anchor star socket
      let hazardActive = false;
      for (const zone of this.depthZones) {
        const worldZoneAngle = zone.angle + this.bearing;
        if (Math.abs(normalizeAngle(worldZoneAngle - anchorAngle)) <= zone.halfArc) {
          hazardActive = true;
          break;
        }
      }
      if (!hazardActive) {
        for (const hazard of this.hazards) {
          if (Math.abs(normalizeAngle(hazard.worldAngle - anchorAngle)) <= hazard.halfArc) {
            hazardActive = true;
            break;
          }
        }
      }
      this.inHazardAlert = hazardActive;

      if (hazardActive && this._hazardBuzzCooldown <= 0 && cfg.hasPressureGauge && cfg.id >= 3 && !this.portalActive) {
        this._hazardBuzzCooldown = 1.25;
        if (this.soundCue) {
          this.soundCue.playHazardBuzz();
        }
      }

      if (this.recognizer && !this.recognizer.allCompleted) {
        const quickPulse = input.wasKeyPressed("KeyE") || input.wasKeyPressed("Enter");
        const result = this.recognizer.update(this.bearing, dt, {
          hazardActive,
          quickPulse,
        });

        if (result.enteredZone && this.soundCue) {
          this.soundCue.playAlignEnter();
        }

        if (result.misalignedAttempt) {
          this.flashAlpha = Math.max(this.flashAlpha, 0.12);
          this.challengeStatusText = "Misaligned";
          let calloutText = "MISALIGNED — ADJUST DIAL";
          if (this.levelConfig.isSurvivalChallenge) {
            this.survivalMultiplier = 1;
            this.pressureSystem.addPressure(3.5);
            this.pressure = this.pressureSystem.pressure;
            this.peakPressure = Math.max(this.peakPressure, this.pressure);
            calloutText = "MISALIGNED — +3.5% PRESSURE";
          }
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.42,
            text: calloutText,
            life: 0,
            maxLife: 1.05,
          });
          if (this.soundCue) {
            this.soundCue.playMisaligned();
          }
        } else if (!this.recognizer.isCelebrating) {
          if (result.inAlignmentZone) {
            this.challengeStatusText = "Locking";
          } else if (result.nearMissZone) {
            this.challengeStatusText = "Near Miss";
          } else {
            this.challengeStatusText = "Aligning";
          }
        }

        // Gentle magnetic snap-assist inside alignment zone
        if (
          result.inAlignmentZone &&
          !this.recognizer.isCelebrating &&
          !pointerDragging &&
          !keyRotating &&
          Math.abs(this.angularVelocity) < 0.7
        ) {
          this.targetBearing += result.deltaRad * Math.min(1, dt * 6.5);
        }

        if (result.stageCompleted && !result.patternCompleted) {
          const isSurv = Boolean(this.levelConfig.isSurvivalChallenge);
          const stageRelief = isSurv ? 12 : 10;
          if (this.levelConfig.hasPressureGauge) {
            this.pressureSystem.reducePressure(stageRelief);
            this.pressure = this.pressureSystem.pressure;
          }
          let stagePts = 0;
          if (isSurv) {
            stagePts = Math.round(125 * this.survivalMultiplier);
            this.survivalScore += stagePts;
            if (this.survivalTimeRemaining !== null) {
              this.survivalTimeRemaining = Math.min(180, this.survivalTimeRemaining + 4);
            }
          }
          this.challengeStatusText = "Stage Locked";
          const curPat = this.recognizer.currentPattern;
          if (curPat && curPat.stars.length > 0) {
            this._spawnStarBurst(
              curPat.stars[0].angle,
              curPat.stars[0].ringFrac,
              "#60b8ff",
              12
            );
            if (isSurv && curPat.stars.length > 1) {
              this._spawnStarBurst(
                curPat.stars[1].angle,
                curPat.stars[1].ringFrac,
                "#c084fc",
                10
              );
            }
          }
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.38,
            text: isSurv
              ? `STAGE ${this.recognizer.activeStageIndex}/${this.recognizer.stageCount} LOCKED (+${stagePts} PTS • -${stageRelief}% P)`
              : `STAGE ${this.recognizer.activeStageIndex}/${this.recognizer.stageCount} LOCKED — NEXT SEQUENCE`,
            life: 0,
            maxLife: 1.35,
          });
          if (this.soundCue) {
            this.soundCue.playStageLocked();
          }
        }

        if (result.patternCompleted && result.completedPattern) {
          this._onConstellationRecognized(result.completedPattern);
        }

        const curPattern = this.recognizer.currentPattern;
        const curStageKey = curPattern
          ? `${curPattern.id}:${this.recognizer.activeStageIndex}`
          : null;
        if (result.allCompleted && !this.portalActive) {
          this._activatePortal();
        } else if (curPattern && curStageKey !== this._lastStageKey) {
          this._lastPatternId = curPattern.id;
          this._lastStageKey = curStageKey;
          const stageCfg = this.recognizer.currentStageConfig || curPattern;
          const isFirstStage = this.recognizer.activeStageIndex === 0;
          if (stageCfg.surgeOnEnter || (isFirstStage && curPattern.surgeOnEnter)) {
            this.pressureSystem.scheduleSurgeWarning(1.6);
          }
          if (stageCfg.disturbanceOnEnter || (isFirstStage && curPattern.disturbanceOnEnter)) {
            this.pressureSystem.scheduleDisturbanceWarning(1.4);
          }
          if (stageCfg.eclipseOnEnter || (isFirstStage && curPattern.eclipseOnEnter)) {
            this.pressureSystem.scheduleEclipseWarning(1.5);
          }
        }
      }

      // Dynamic pressure system on Levels 2–5
      if (cfg.hasPressureGauge) {
        const pEvents = this.pressureSystem.update(dt, {
          hazardActive,
          inAlignmentZone: this.recognizer ? this.recognizer.inAlignmentZone : false,
          portalActive: this.portalActive,
        });
        this.pressure = this.pressureSystem.pressure;
        this.peakPressure = Math.max(this.peakPressure, this.pressure);
        this.currentDepthMeters = Math.round(
          (cfg.baseDepthMeters || 420) + this.pressure * 3.2 + Math.sin(this.levelElapsed * 0.6) * 6
        );
        this.maxDepthMeters = Math.max(this.maxDepthMeters, this.currentDepthMeters);

        if (pEvents.surgeEnded) {
          this.surgesSurvived += 1;
        }

        if (pEvents.surgeWarningStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.52,
            text: "PRESSURE SURGE INCOMING",
            life: 0,
            maxLife: 1.5,
          });
          if (this.soundCue) this.soundCue.playPressureWarning();
        }
        if (pEvents.surgeStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.44,
            text: "PRESSURE SURGE ACTIVE",
            life: 0,
            maxLife: 1.4,
          });
          if (this.soundCue) this.soundCue.playPressureSurge();
        }
        if (pEvents.disturbanceWarningStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.56,
            text: "TRENCH TREMOR INCOMING",
            life: 0,
            maxLife: 1.3,
          });
          if (this.soundCue) this.soundCue.playPressureElevated();
        }
        if (pEvents.disturbanceStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.48,
            text: "ABYSSAL CURRENT DISTURBANCE",
            life: 0,
            maxLife: 1.4,
          });
          if (this.soundCue) this.soundCue.playTrenchDisturbance();
        }
        if (pEvents.eclipseWarningStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.58,
            text: "STARLIGHT ECLIPSE INCOMING",
            life: 0,
            maxLife: 1.4,
          });
          if (this.soundCue) this.soundCue.playPressureElevated();
        }
        if (pEvents.eclipseStarted) {
          this.callouts.push({
            angle: ZENITH_ANGLE,
            ringFrac: 0.48,
            text: "CELESTIAL ECLIPSE ACTIVE",
            life: 0,
            maxLife: 1.5,
          });
          if (this.soundCue) this.soundCue.playCelestialEclipse();
        }
        if (pEvents.stateChanged) {
          if (pEvents.newState === "elevated" && this.soundCue) {
            this.soundCue.playPressureElevated();
          } else if (pEvents.newState === "warning" && this.soundCue) {
            this.soundCue.playPressureWarning();
            this.soundCue.playSubmarineCreak();
          } else if (pEvents.newState === "critical" && this.soundCue) {
            this.soundCue.playPressureCritical();
          } else if (pEvents.recoveredToSafe) {
            this.callouts.push({
              angle: ZENITH_ANGLE,
              ringFrac: 0.42,
              text: "PRESSURE STABILIZED",
              life: 0,
              maxLife: 1.3,
            });
            if (this.soundCue) this.soundCue.playPressureStabilized();
          }
        }

        if (pEvents.breached) {
          this._triggerLevelFailed(
            "Abyssal hull pressure remained at 100% critical overload too long."
          );
          return;
        }
      }

      // Portal activation surge leading to level completion
      if (this.portalActive) {
        const portalDuration =
          cfg.id === 5 ? 2.45 : cfg.id === 4 ? 1.95 : cfg.hasPortalCore || cfg.id >= 2 ? 1.65 : 0.9;
        this.portalCharge = Math.min(1, this.portalCharge + dt / portalDuration);
        if (Math.random() < dt * (cfg.id === 5 ? 30 : cfg.id >= 4 ? 24 : 18)) {
          const portalTint =
            cfg.id === 5
              ? Math.random() > 0.66
                ? "#f4c96b"
                : Math.random() > 0.45
                  ? "#c084fc"
                  : "#4ef2e4"
              : cfg.id === 4
                ? Math.random() > 0.5
                  ? "#a78bfa"
                  : "#4ef2e4"
                : cfg.id === 3 && Math.random() > 0.45
                  ? "#8b7bff"
                  : "#4ef2e4";
          this._spawnStarBurst(
            Math.random() * TWO_PI,
            cfg.id === 5 ? 0.14 + Math.random() * 0.48 : 0.14 + Math.random() * 0.18,
            portalTint,
            cfg.id === 5 ? 3 : 2
          );
        }
        if (this.portalCharge >= 1) {
          this._triggerLevelComplete();
        }
      }
    }

    /**
     * Triggers celebratory particles, ripples, audio, and success banner for a matched constellation.
     * @param {object} pattern
     */
    _onConstellationRecognized(pattern) {
      let stabilizedByMatch = false;
      const reliefAmount = this.levelConfig.isSurvivalChallenge ? 34 : 28;
      if (this.levelConfig.hasPressureGauge) {
        const { recoveredToSafe } = this.pressureSystem.reducePressure(reliefAmount);
        this.pressure = this.pressureSystem.pressure;
        stabilizedByMatch = recoveredToSafe;
      }

      let gainedScore = 0;
      let streakBonus = 0;
      if (this.levelConfig.isSurvivalChallenge) {
        this.consecutivePuzzles += 1;
        this.pressureSystem.setSurvivalTier(this.consecutivePuzzles);
        if (this.survivalTimeRemaining !== null) {
          this.survivalTimeRemaining = Math.min(180, this.survivalTimeRemaining + 8);
        }
        streakBonus = this.consecutivePuzzles * 100;
        gainedScore = Math.round(
          350 * this.survivalMultiplier + (100 - this.pressure) * 2 + streakBonus
        );
        this.survivalScore += gainedScore;
        this.survivalMultiplier = Math.min(4, this.survivalMultiplier + 0.5);
        this.challengeStatusText = "Challenge Cleared";
      }

      this.flashAlpha = 0.28;
      this.targetBearing = this.recognizer ? this.recognizer.targetBearing : -pattern.initialOffset;
      this.angularVelocity = 0;

      for (const star of pattern.stars) {
        this._spawnStarBurst(star.angle, star.ringFrac, this.levelConfig.accent || "#4ef2e4", 12);
      }
      if (pattern.stars.length >= 6) {
        this._spawnStarBurst(ZENITH_ANGLE, 0.24, "#4ef2e4", 18);
        this._spawnStarBurst(ZENITH_ANGLE + Math.PI, 0.24, "#c084fc", 16);
      }

      this.callouts.push({
        angle: ZENITH_ANGLE,
        ringFrac: 0.35,
        text: this.levelConfig.isSurvivalChallenge
          ? `${pattern.name.toUpperCase()} (+${gainedScore} PTS)`
          : `${pattern.name.toUpperCase()} MATCHED`,
        life: 0,
        maxLife: 1.35,
      });

      this.successBanner = {
        title: this.levelConfig.isSurvivalChallenge
          ? `CHALLENGE ${this.consecutivePuzzles}/${this.recognizer.totalCount} CLEARED`
          : `${pattern.name.toUpperCase()} RECOGNIZED`,
        subtitle: this.levelConfig.isSurvivalChallenge
          ? `+${gainedScore} PTS (+${streakBonus} Streak Bonus) • -${reliefAmount}% Pressure`
          : `Constellation ${this.recognizer.completedCount} of ${this.recognizer.totalCount} Complete`,
        life: 0,
        maxLife: 1.9,
      };

      if (this.soundCue) {
        this.soundCue.playConstellationComplete();
        if (stabilizedByMatch) {
          this.soundCue.playPressureStabilized();
        }
      }
      this._emitMetrics();
    }

    _activatePortal() {
      if (this.portalActive || this._completionTriggered) return;
      this.portalActive = true;
      this.portalCharge = 0;
      this.flashAlpha = 0.42;

      this._spawnStarBurst(ZENITH_ANGLE, 0, "#4ef2e4", 28);
      this._spawnStarBurst(
        ZENITH_ANGLE + Math.PI,
        0.22,
        this.currentLevel === 5 ? "#c084fc" : this.currentLevel === 4 ? "#a78bfa" : this.currentLevel === 3 ? "#8b7bff" : "#46b8ff",
        18
      );
      if (this.currentLevel >= 4) {
        this._spawnStarBurst(ZENITH_ANGLE + Math.PI * 0.5, 0.44, "#4ef2e4", 16);
        this._spawnStarBurst(ZENITH_ANGLE - Math.PI * 0.5, 0.62, "#c084fc", 16);
      }
      if (this.currentLevel === 5) {
        this._spawnStarBurst(0, 0.78, "#f4c96b", 18);
        this._spawnStarBurst(Math.PI, 0.78, "#38bdf8", 18);
      }
      this.successBanner = {
        title:
          this.currentLevel === 5
            ? "THE FINAL PORTAL AWAKENS"
            : this.currentLevel === 4
              ? "CELESTIAL COLLAPSE PORTAL OPEN"
              : this.levelConfig.hasPortalCore
                ? "FINAL SKY PORTAL OPENING"
                : this.currentLevel === 3
                  ? "TRENCH LABYRINTH PORTAL OPENING"
                  : this.currentLevel === 2
                    ? "CRUSHING DEPTHS PORTAL OPENING"
                    : "SECTOR PORTAL ACTIVATED",
        subtitle:
          this.currentLevel === 5
            ? `All ${this.recognizer ? this.recognizer.totalCount : ""} Final Portal Challenges Completed`
            : this.currentLevel === 4
              ? `All ${this.recognizer ? this.recognizer.totalCount : ""} Five-Node Constellations Aligned — Level 05 Unlocked`
              : `All ${this.recognizer ? this.recognizer.totalCount : ""} Constellations Recognized`,
        life: 0,
        maxLife: this.currentLevel === 5 ? 2.5 : 2.2,
      };

      if (this.soundCue) {
        this.soundCue.playPortalOpen();
        this.soundCue.setAdaptiveContext({
          critical: false,
          portalActive: this.currentLevel >= 4,
        });
      }
      this._emitMetrics();
    }

    _spawnStarBurst(angle, ringFrac, color, count = 14) {
      if (this.ripples.length < 24) {
        this.ripples.push({
          angle,
          ringFrac,
          progress: 0,
          duration: 0.85,
          color,
        });
      }

      const maxParticles = 180;
      const room = Math.max(0, maxParticles - this.burstParticles.length);
      const spawnCount = Math.min(count, room);
      for (let i = 0; i < spawnCount; i += 1) {
        const burstAngle = (i / Math.max(1, spawnCount)) * TWO_PI + Math.random() * 0.25;
        const speed = 35 + Math.random() * 85;
        this.burstParticles.push({
          angle,
          ringFrac,
          ox: 0,
          oy: 0,
          vx: Math.cos(burstAngle) * speed,
          vy: Math.sin(burstAngle) * speed,
          life: 0,
          maxLife: 0.5 + Math.random() * 0.4,
          radius: 1.5 + Math.random() * 2.4,
          tint: i % 3 === 0 ? this.levelConfig.accent || "#46b8ff" : "#4ef2e4",
        });
      }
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

      if (this.successBanner) {
        this.successBanner.life += dt;
        if (this.successBanner.life >= this.successBanner.maxLife) {
          this.successBanner = null;
        }
      }
    }

    _triggerLevelComplete() {
      // Ensure portal completion sequence triggers only once and only when all puzzles are solved
      if (
        this._completionTriggered ||
        this.outcome === "won" ||
        !this.recognizer ||
        !this.recognizer.allCompleted ||
        this.recognizer.completedCount < this.recognizer.totalCount
      ) {
        return;
      }

      this._completionTriggered = true;
      this.outcome = "won";
      this.challengeStatusText = "All Cleared";
      this._emitMetrics();
      if (this.soundCue) {
        if (this.currentLevel === 5) {
          this.soundCue.playFinalVictory();
          this.soundCue.playAchievementUnlocked();
        } else {
          this.soundCue.playLevelWon();
        }
      }
      if (this.onLevelComplete) {
        this.onLevelComplete({
          level: this.currentLevel,
          sectorName: this.sectorName,
          elapsed: this.levelElapsed,
          constellationsCompleted: this.recognizer.completedCount,
          totalConstellations: this.recognizer.totalCount,
          stagesCompleted: this.recognizer.totalStagesCompleted,
          totalStages: this.recognizer.totalStageCount,
          peakPressure: this.peakPressure,
          maxDepthMeters: this.maxDepthMeters,
          surgesSurvived: this.surgesSurvived,
          ventsUsed: this.ventsUsed,
          survivalScore: this.survivalScore,
          consecutivePuzzles: this.consecutivePuzzles,
        });
      }
    }

    _triggerLevelFailed(reason) {
      this.outcome = "failed";
      this.challengeStatusText = "Failed";
      this._emitMetrics();
      if (this.soundCue) {
        this.soundCue.playSurvivalFail();
        this.soundCue.setAdaptiveContext({ critical: false, portalActive: false });
      }
      if (this.onLevelFailed) {
        this.onLevelFailed({
          level: this.currentLevel,
          sectorName: this.sectorName,
          reason,
          stats: {
            elapsed: this.levelElapsed,
            constellationsCompleted: this.recognizer ? this.recognizer.completedCount : 0,
            totalConstellations: this.recognizer ? this.recognizer.totalCount : 0,
            stagesCompleted: this.recognizer ? this.recognizer.totalStagesCompleted : 0,
            totalStages: this.recognizer ? this.recognizer.totalStageCount : 0,
            peakPressure: this.peakPressure,
            maxDepthMeters: this.maxDepthMeters,
            surgesSurvived: this.surgesSurvived,
            ventsUsed: this.ventsUsed,
            survivalScore: this.survivalScore,
            consecutivePuzzles: this.consecutivePuzzles,
          },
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

      if (this.depthEnv.enabled) {
        this.depthEnv.renderBackdrop(ctx, viewport, this.parallaxX, this.parallaxY);
      } else {
        this._drawBackdropGlow(ctx, viewport);
      }
      this._drawStarfield(ctx, viewport);
      this._drawPlanisphere(ctx, viewport, state.elapsedTime);
      this.depthEnv.renderDepthFog(ctx, viewport);
      this.depthEnv.renderPressureEffects(ctx, viewport, {
        pressureState: this.pressureSystem.state,
        surgePhase: this.pressureSystem.surgePhase,
        surgeIntensity: this.pressureSystem.surgeIntensity,
        disturbancePhase: this.pressureSystem.disturbancePhase,
        disturbanceIntensity: this.pressureSystem.disturbanceIntensity,
        eclipsePhase: this.pressureSystem.eclipsePhase,
        eclipseIntensity: this.pressureSystem.eclipseIntensity,
        stabilizePulse: this.pressureSystem.stabilizePulse,
        finaleIntensity: this.portalActive ? this.portalCharge : 0,
      });
      this._drawTargetDiagramCard(ctx, viewport, state.elapsedTime);

      if (this.flashAlpha > 0) {
        ctx.fillStyle = `rgba(78, 242, 228, ${this.flashAlpha * 0.35})`;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }

      if (this.levelConfig.hasPressureGauge) {
        this._drawPressureGauge(ctx, viewport);
      }

      if (this.successBanner) {
        this._drawSuccessBanner(ctx, viewport);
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
          tint: Math.random() > 0.78 ? "#4ef2e4" : Math.random() > 0.55 ? "#46b8ff" : "#dce8f8",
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
      grad.addColorStop(0, "#0d2542");
      grad.addColorStop(0.55, "#071427");
      grad.addColorStop(1, "#040a13");

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawStarfield(ctx, viewport) {
      const eclipseDim = Math.max(0.28, 1 - this.pressureSystem.eclipseIntensity * 0.72);
      for (const star of this.stars) {
        const alpha = (0.35 + 0.55 * (0.5 + 0.5 * Math.sin(star.phase))) * eclipseDim;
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
      const pattern = this.recognizer ? this.recognizer.currentPattern : null;
      const maskStars = this.recognizer ? this.recognizer.getMaskStars() : [];

      ctx.save();
      ctx.translate(viewport.centerX, viewport.centerY);

      // Outer brass astrolabe bezel
      ctx.strokeStyle = "rgba(212, 175, 106, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius, 0, TWO_PI);
      ctx.stroke();

      ctx.strokeStyle = "rgba(70, 184, 255, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.88, 0, TWO_PI);
      ctx.stroke();

      // Concentric orbital rings per level configuration
      const ringRadiiPool = [0.44, 0.58, 0.72, 0.82];
      for (let i = 0; i < this.levelConfig.ringCount; i += 1) {
        ctx.strokeStyle = "rgba(78, 242, 228, 0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseRadius * ringRadiiPool[i], 0, TWO_PI);
        ctx.stroke();
      }

      // Fixed Celestial Target Constellation Sockets & Glowing Connection Lines
      if (pattern && !this.portalActive) {
        this._drawTargetConstellation(ctx, baseRadius, pattern, elapsed);
      }

      // Rotating Star-Wheel Mask Layer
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

      // Star-wheel mask translucent sector ring
      ctx.fillStyle = "rgba(10, 32, 58, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.86, 0, TWO_PI);
      ctx.fill();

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

      ctx.strokeStyle = "rgba(78, 242, 228, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-baseRadius * 0.86, 0);
      ctx.lineTo(baseRadius * 0.86, 0);
      ctx.moveTo(0, -baseRadius * 0.86);
      ctx.lineTo(0, baseRadius * 0.86);
      ctx.stroke();

      this._drawNautilusSpiral(ctx, baseRadius * 0.82);

      // Draw rotating Star-Wheel Mask stars & mask silhouette lines
      if (pattern && !this.portalActive && !this.recognizer.isCelebrating) {
        this._drawWheelMaskPattern(ctx, baseRadius, pattern, maskStars, elapsed);
      }

      // Orbiting reference astrolabe node (Phase 01 continuity)
      const orbitAngle = elapsed * 0.5;
      const orbitR = baseRadius * 0.62;
      const nodeX = Math.cos(orbitAngle) * orbitR;
      const nodeY = Math.sin(orbitAngle) * orbitR;

      if (this._bioluminescence) {
        ctx.fillStyle = "rgba(78, 242, 228, 0.16)";
        ctx.beginPath();
        ctx.arc(nodeX, nodeY, 9, 0, TWO_PI);
        ctx.fill();
      }

      ctx.fillStyle = "#4ef2e4";
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, 3.4, 0, TWO_PI);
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

      // Portal Core Vortex (ignites upon completing constellations)
      this._drawPortalVortex(ctx, baseRadius, elapsed);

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

      ctx.restore();
    }

    /**
     * Draws fixed target sockets, blueprint lines, and animated glowing connection lines
     * when the star-wheel mask aligns or celebrates completion.
     */
    _drawTargetConstellation(ctx, baseRadius, pattern, elapsed) {
      const rec = this.recognizer;
      const charge = rec.isCelebrating ? 1 : rec.lockCharge;
      const inZone = rec.inAlignmentZone || rec.isCelebrating;
      const nearMiss = rec.nearMissZone && !inZone;
      const falseFlash = rec.falseConnectionFlash || 0;
      const activeEdges = rec.currentEdges || pattern.edges;
      const completedEdges = rec.completedStageEdges || [];
      const trans = rec.transitionProgress < 1 ? rec.transitionProgress : 1;
      const easeTrans = 1 - Math.pow(1 - trans, 3);

      ctx.save();
      ctx.globalAlpha = easeTrans;
      if (easeTrans < 1) {
        const s = 0.94 + 0.06 * easeTrans;
        ctx.scale(s, s);
      }

      // Already locked edges from completed earlier stages in multi-stage puzzles
      if (completedEdges.length > 0) {
        ctx.save();
        if (this._bioluminescence) {
          ctx.shadowColor = "#60b8ff";
          ctx.shadowBlur = 10;
        }
        ctx.strokeStyle = "rgba(96, 184, 255, 0.78)";
        ctx.lineWidth = 2.4;
        for (let idx = 0; idx < completedEdges.length; idx += 1) {
          const [a, b] = completedEdges[idx];
          const sa = pattern.stars[a];
          const sb = pattern.stars[b];
          if (!sa || !sb) continue;
          const x1 = Math.cos(sa.angle) * baseRadius * sa.ringFrac;
          const y1 = Math.sin(sa.angle) * baseRadius * sa.ringFrac;
          const x2 = Math.cos(sb.angle) * baseRadius * sb.ringFrac;
          const y2 = Math.sin(sb.angle) * baseRadius * sb.ringFrac;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const pt = (elapsed * 0.9 + idx * 0.25) % 1;
          ctx.fillStyle = "#bce4ff";
          ctx.beginPath();
          ctx.arc(x1 + (x2 - x1) * pt, y1 + (y2 - y1) * pt, 1.9, 0, TWO_PI);
          ctx.fill();
        }
        ctx.restore();
      }

      // Dashed target blueprint edges for current sequence
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle =
        falseFlash > 0.05
          ? `rgba(255, 107, 107, ${0.45 + falseFlash * 0.45})`
          : inZone
            ? "rgba(78, 242, 228, 0.5)"
            : nearMiss
              ? "rgba(255, 201, 120, 0.52)"
              : "rgba(70, 184, 255, 0.34)";
      ctx.lineWidth = falseFlash > 0.05 ? 2.1 : 1.4;
      for (const [a, b] of activeEdges) {
        const sa = pattern.stars[a];
        const sb = pattern.stars[b];
        if (!sa || !sb) continue;
        ctx.beginPath();
        ctx.moveTo(Math.cos(sa.angle) * baseRadius * sa.ringFrac, Math.sin(sa.angle) * baseRadius * sa.ringFrac);
        ctx.lineTo(Math.cos(sb.angle) * baseRadius * sb.ringFrac, Math.sin(sb.angle) * baseRadius * sb.ringFrac);
        ctx.stroke();
      }
      ctx.restore();

      // Animated glowing sequential connection lines during recognition lock or completion animation
      if (charge > 0) {
        const pulse = 0.7 + 0.3 * Math.sin(elapsed * 8);
        const celebBoost = rec.isCelebrating ? 1 + Math.sin(rec.celebrationProgress * Math.PI) * 0.6 : 1;
        const edgesToGlow = rec.isCelebrating ? rec.allPatternEdges : activeEdges;
        const edgeCount = Math.max(1, edgesToGlow.length);

        ctx.save();
        if (this._bioluminescence) {
          ctx.shadowColor = this.levelConfig.accent || "#4ef2e4";
          ctx.shadowBlur = 14 * charge * celebBoost;
        }
        ctx.strokeStyle = `rgba(78, 242, 228, ${(0.35 + 0.65 * charge) * pulse})`;
        ctx.lineWidth = (2.2 + charge * 1.8) * celebBoost;

        for (let idx = 0; idx < edgesToGlow.length; idx += 1) {
          const [a, b] = edgesToGlow[idx];
          const sa = pattern.stars[a];
          const sb = pattern.stars[b];
          if (!sa || !sb) continue;

          // Progressive sequential draw across edges during lock-in
          const segStart = (idx / edgeCount) * 0.65;
          const segLen = 0.35;
          const segProgress = rec.isCelebrating
            ? 1
            : Math.max(0, Math.min(1, (charge - segStart) / segLen));
          if (segProgress <= 0) continue;

          const x1 = Math.cos(sa.angle) * baseRadius * sa.ringFrac;
          const y1 = Math.sin(sa.angle) * baseRadius * sa.ringFrac;
          const x2 = Math.cos(sb.angle) * baseRadius * sb.ringFrac;
          const y2 = Math.sin(sb.angle) * baseRadius * sb.ringFrac;
          const curX = x1 + (x2 - x1) * segProgress;
          const curY = y1 + (y2 - y1) * segProgress;

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          // Traveling bioluminescent pulse dot along each active edge
          if (segProgress >= 0.99) {
            const t = (elapsed * 1.4 + idx * 0.22) % 1;
            ctx.fillStyle = "#e6fbff";
            ctx.beginPath();
            ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 2.2, 0, TWO_PI);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Angular alignment guide arc for anchor star (index 0) using active stage offset
      if (!rec.isCelebrating && pattern.stars.length > 0) {
        const anchor = pattern.stars[0];
        const r = baseRadius * anchor.ringFrac;
        const currentAnchorAngle = anchor.angle + rec.currentOffset + this.bearing;
        const delta = normalizeAngle(anchor.angle - currentAnchorAngle);

        ctx.save();
        ctx.strokeStyle =
          falseFlash > 0.05
            ? `rgba(255, 107, 107, ${0.45 + falseFlash * 0.45})`
            : inZone
              ? "rgba(78, 242, 228, 0.72)"
              : nearMiss
                ? "rgba(255, 201, 120, 0.62)"
                : "rgba(70, 184, 255, 0.32)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, currentAnchorAngle, currentAnchorAngle + delta, delta < 0);
        ctx.stroke();
        ctx.restore();
      }

      // Target sockets with sequential & concentric star activation rings
      const starCount = Math.max(1, pattern.stars.length);
      for (let i = 0; i < pattern.stars.length; i += 1) {
        const star = pattern.stars[i];
        const r = baseRadius * star.ringFrac;
        const x = Math.cos(star.angle) * r;
        const y = Math.sin(star.angle) * r;
        const socketPulse = 0.5 + 0.5 * Math.sin(elapsed * 3.5 + i);
        const starThreshold = (i / starCount) * 0.6;
        const starActive = rec.isCelebrating || charge >= starThreshold + 0.15;

        if (this._bioluminescence) {
          ctx.fillStyle =
            falseFlash > 0.05
              ? `rgba(255, 107, 107, ${0.22 * falseFlash})`
              : rec.isCelebrating
                ? "rgba(78, 242, 228, 0.38)"
                : inZone && starActive
                  ? "rgba(78, 242, 228, 0.28)"
                  : "rgba(70, 184, 255, 0.14)";
          ctx.beginPath();
          ctx.arc(x, y, rec.isCelebrating ? 16 : 12 + socketPulse * 2, 0, TWO_PI);
          ctx.fill();
        }

        ctx.strokeStyle =
          falseFlash > 0.05
            ? "#ff7b89"
            : rec.isCelebrating
              ? "#4ef2e4"
              : this.inHazardAlert && i === 0
                ? "#ff6b6b"
                : inZone
                  ? "#4ef2e4"
                  : nearMiss
                    ? "#ffc978"
                    : this.levelConfig.accent || "#46b8ff";
        ctx.lineWidth = inZone || rec.isCelebrating ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.arc(x, y, rec.isCelebrating ? 8.5 : 10, 0, TWO_PI);
        ctx.stroke();

        // Dual concentric resonance ring when star activates
        if (rec.isCelebrating || (inZone && starActive)) {
          ctx.strokeStyle = "rgba(96, 184, 255, 0.52)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, 16 + socketPulse * 2.5, 0, TWO_PI);
          ctx.stroke();
        }

        if (charge > 0) {
          const localCharge = Math.max(0, Math.min(1, (charge - starThreshold) / (1 - starThreshold)));
          if (localCharge > 0) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(x, y, 14, -Math.PI * 0.5, -Math.PI * 0.5 + localCharge * TWO_PI);
            ctx.stroke();
          }
        }

        if (rec.isCelebrating || (inZone && starActive && charge > 0.35)) {
          ctx.fillStyle = "#4ef2e4";
          ctx.beginPath();
          ctx.arc(x, y, rec.isCelebrating ? 5.5 : 4.2, 0, TWO_PI);
          ctx.fill();
        }

        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = rec.isCelebrating ? "#030913" : "#d8f2ff";
        ctx.fillText(star.glyph, x, y + 0.5);
      }

      ctx.restore();
    }

    /**
     * Draws the rotating star-wheel mask's star apertures and mask filaments.
     */
    _drawWheelMaskPattern(ctx, baseRadius, pattern, maskStars, elapsed) {
      const rec = this.recognizer;
      const trans = rec ? rec.transitionProgress : 1;
      const easeTrans = 1 - Math.pow(1 - trans, 3);
      const maskEdges = rec ? rec.currentEdges : pattern.edges;
      const falseFlash = rec ? rec.falseConnectionFlash : 0;
      const nearMiss = rec ? rec.nearMissZone && !rec.inAlignmentZone : false;

      ctx.save();
      ctx.globalAlpha = easeTrans;

      // Mask chord lines connecting wheel stars for the active sequence
      ctx.strokeStyle =
        falseFlash > 0.05
          ? `rgba(255, 107, 107, ${0.35 + falseFlash * 0.45})`
          : nearMiss
            ? "rgba(255, 201, 120, 0.4)"
            : "rgba(78, 242, 228, 0.26)";
      ctx.lineWidth = falseFlash > 0.05 ? 1.8 : 1.2;
      for (const [a, b] of maskEdges) {
        const sa = maskStars[a];
        const sb = maskStars[b];
        if (!sa || !sb) continue;
        ctx.beginPath();
        ctx.moveTo(
          Math.cos(sa.wheelAngle) * baseRadius * sa.ringFrac,
          Math.sin(sa.wheelAngle) * baseRadius * sa.ringFrac
        );
        ctx.lineTo(
          Math.cos(sb.wheelAngle) * baseRadius * sb.ringFrac,
          Math.sin(sb.wheelAngle) * baseRadius * sb.ringFrac
        );
        ctx.stroke();
      }

      for (const star of maskStars) {
        const r = baseRadius * star.ringFrac;
        const x = Math.cos(star.wheelAngle) * r;
        const y = Math.sin(star.wheelAngle) * r;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4 + star.index);

        if (this._bioluminescence) {
          ctx.fillStyle = "rgba(78, 242, 228, 0.28)";
          ctx.beginPath();
          ctx.arc(x, y, 11 + pulse * 3, 0, TWO_PI);
          ctx.fill();
        }

        ctx.fillStyle = star.index === 0 ? "#f4c96b" : "#4ef2e4";
        ctx.beginPath();
        ctx.arc(x, y, star.index === 0 ? 6 : 5, 0, TWO_PI);
        ctx.fill();

        ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#030913";
        ctx.fillText(star.glyph, x, y + 0.5);
      }
      ctx.restore();
    }

    _drawPortalVortex(ctx, baseRadius, elapsed) {
      const portalR = baseRadius * 0.2;
      if (!this.portalActive && !this.levelConfig.hasPortalCore) {
        ctx.fillStyle = "#d4af6a";
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, TWO_PI);
        ctx.fill();
        return;
      }

      const charge = this.portalActive ? this.portalCharge : 0;
      const activeScale = this.portalActive ? 1 + charge * 0.45 : 1;

      ctx.save();
      ctx.strokeStyle = this.portalActive
        ? "#4ef2e4"
        : "rgba(244, 201, 107, 0.34)";
      ctx.lineWidth = this.portalActive ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, portalR * activeScale, 0, TWO_PI);
      ctx.stroke();

      if (this.portalActive) {
        if (this._bioluminescence) {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, portalR * 1.9);
          glow.addColorStop(0, `rgba(230, 252, 255, ${0.4 + charge * 0.5})`);
          glow.addColorStop(0.5, `rgba(78, 242, 228, ${0.25 + charge * 0.4})`);
          glow.addColorStop(1, "rgba(70, 184, 255, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, portalR * 1.9, 0, TWO_PI);
          ctx.fill();
        }

        // Outer counter-rotating finale portal ring
        ctx.save();
        ctx.rotate(-elapsed * 1.9);
        ctx.strokeStyle =
          this.currentLevel === 5
            ? `rgba(192, 132, 252, ${0.52 + charge * 0.46})`
            : this.currentLevel === 4
              ? `rgba(167, 139, 250, ${0.5 + charge * 0.48})`
              : this.currentLevel === 3
                ? `rgba(139, 123, 255, ${0.45 + charge * 0.5})`
                : `rgba(244, 201, 107, ${0.35 + charge * 0.55})`;
        ctx.lineWidth = this.currentLevel === 4 ? 2.6 : 2.2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, portalR * (activeScale + 0.35), 0, TWO_PI);
        ctx.stroke();
        if (this.currentLevel === 4) {
          ctx.rotate(elapsed * 3.1);
          ctx.strokeStyle = `rgba(78, 242, 228, ${0.42 + charge * 0.5})`;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, portalR * (activeScale + 0.62), 0, TWO_PI);
          ctx.stroke();
        }
        ctx.restore();

        // Rotating inner portal spokes
        ctx.rotate(elapsed * 2.8);
        ctx.strokeStyle = "rgba(70, 184, 255, 0.8)";
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * TWO_PI;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * portalR * activeScale, Math.sin(a) * portalR * activeScale);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = "#d4af6a";
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    /**
     * Draws the Target Constellation Diagram blueprint panel in the top-left corner.
     */
    _drawTargetDiagramCard(ctx, viewport, elapsed) {
      if (!this.recognizer || !this.recognizer.currentPattern || viewport.width < 460) {
        return;
      }

      const pattern = this.recognizer.currentPattern;
      const cardX = 20;
      const cardY = viewport.width < 680 ? 126 : viewport.width < 1120 ? 104 : 78;
      const cardW = 196;
      const cardH = 198;

      ctx.save();
      ctx.fillStyle = "rgba(5, 15, 29, 0.82)";
      ctx.strokeStyle = this.recognizer.inAlignmentZone || this.recognizer.isCelebrating
        ? "rgba(78, 242, 228, 0.72)"
        : "rgba(70, 184, 255, 0.38)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(cardX, cardY, cardW, cardH, 10);
      } else {
        ctx.rect(cardX, cardY, cardW, cardH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = this.levelConfig.accent || "#46b8ff";
      ctx.fillText(
        `TARGET DIAGRAM (${this.recognizer.completedCount}/${this.recognizer.totalCount})`,
        cardX + 12,
        cardY + 18,
        cardW - 24
      );

      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = "#eaf4ff";
      ctx.fillText(pattern.name.toUpperCase(), cardX + 12, cardY + 36, cardW - 24);

      ctx.font = '500 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = "#8ea9c7";
      const subText =
        this.recognizer.stageCount > 1
          ? `Stage ${this.recognizer.activeStageIndex + 1}/${this.recognizer.stageCount}: ${(this.recognizer.currentStageConfig && this.recognizer.currentStageConfig.label) || pattern.subtitle}`
          : pattern.subtitle;
      ctx.fillText(subText, cardX + 12, cardY + 51, cardW - 24);

      // Multi-pattern progression pips
      const totalP = this.recognizer.totalCount;
      const pipSpacing = Math.min(16, (cardW - 24) / Math.max(1, totalP));
      for (let i = 0; i < totalP; i += 1) {
        const px = cardX + 16 + i * pipSpacing;
        const py = cardY + 63;
        const isDone = i < this.recognizer.completedCount;
        const isCurr = i === this.recognizer.activeIndex;
        ctx.fillStyle = isDone
          ? "#6df5b2"
          : isCurr
            ? this.levelConfig.accent || "#4ef2e4"
            : "rgba(142, 169, 199, 0.28)";
        ctx.beginPath();
        ctx.arc(px, py, isCurr ? 3.5 : 2.6, 0, TWO_PI);
        ctx.fill();
      }

      // Mini constellation schematic
      const cx = cardX + cardW * 0.5;
      const cy = cardY + 120;
      const miniR = 45;

      ctx.strokeStyle = "rgba(70, 184, 255, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, miniR, 0, TWO_PI);
      ctx.stroke();

      // Completed prior stage edges (if multi-stage)
      const cardCompletedEdges = this.recognizer.completedStageEdges || [];
      if (cardCompletedEdges.length > 0) {
        ctx.strokeStyle = "rgba(96, 184, 255, 0.82)";
        ctx.lineWidth = 1.8;
        for (const [a, b] of cardCompletedEdges) {
          const sa = pattern.stars[a];
          const sb = pattern.stars[b];
          if (!sa || !sb) continue;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(sa.angle) * miniR * sa.ringFrac, cy + Math.sin(sa.angle) * miniR * sa.ringFrac);
          ctx.lineTo(cx + Math.cos(sb.angle) * miniR * sb.ringFrac, cy + Math.sin(sb.angle) * miniR * sb.ringFrac);
          ctx.stroke();
        }
      }

      const cardActiveEdges = this.recognizer.currentEdges || pattern.edges;
      ctx.strokeStyle =
        this.recognizer.falseConnectionFlash > 0.05
          ? "#ff7b89"
          : this.recognizer.isCelebrating
            ? "#4ef2e4"
            : "rgba(78, 242, 228, 0.62)";
      ctx.lineWidth = 1.6;
      for (const [a, b] of cardActiveEdges) {
        const sa = pattern.stars[a];
        const sb = pattern.stars[b];
        if (!sa || !sb) continue;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(sa.angle) * miniR * sa.ringFrac, cy + Math.sin(sa.angle) * miniR * sa.ringFrac);
        ctx.lineTo(cx + Math.cos(sb.angle) * miniR * sb.ringFrac, cy + Math.sin(sb.angle) * miniR * sb.ringFrac);
        ctx.stroke();
      }

      for (let i = 0; i < pattern.stars.length; i += 1) {
        const s = pattern.stars[i];
        const sx = cx + Math.cos(s.angle) * miniR * s.ringFrac;
        const sy = cy + Math.sin(s.angle) * miniR * s.ringFrac;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4 + i);
        ctx.fillStyle = i === 0 ? "#f4c96b" : "#4ef2e4";
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5 + pulse * 0.8, 0, TWO_PI);
        ctx.fill();
      }

      // Alignment meter bar inside diagram card
      const barX = cardX + 12;
      const barY = cardY + cardH - 18;
      const barW = cardW - 24;
      ctx.fillStyle = "rgba(142, 169, 199, 0.2)";
      ctx.fillRect(barX, barY, barW, 5);
      ctx.fillStyle =
        this.recognizer.falseConnectionFlash > 0.05
          ? "#ff7b89"
          : this.recognizer.inAlignmentZone
            ? "#4ef2e4"
            : this.recognizer.nearMissZone
              ? "#ffc978"
              : "#46b8ff";
      ctx.fillRect(barX, barY, barW * (this.recognizer.alignmentPct / 100), 5);

      ctx.restore();
    }

    _drawSuccessBanner(ctx, viewport) {
      const b = this.successBanner;
      const t = b.life / b.maxLife;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const boxW = Math.min(440, viewport.width - 40);
      const boxH = 58;
      const bx = viewport.centerX - boxW * 0.5;
      const by = viewport.width < 680 ? 128 : viewport.width < 1120 ? 104 : 82;

      ctx.fillStyle = "rgba(5, 22, 40, 0.88)";
      ctx.strokeStyle = "#4ef2e4";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(bx, by, boxW, boxH, 10);
      } else {
        ctx.rect(bx, by, boxW, boxH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = "#4ef2e4";
      ctx.fillText(b.title, viewport.centerX, by + 22);

      ctx.font = '500 11.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = "#cfe6ff";
      ctx.fillText(b.subtitle, viewport.centerX, by + 42);
      ctx.restore();
    }

    _drawAlignmentEffects(ctx, baseRadius) {
      for (const ripple of this.ripples) {
        const r = baseRadius * ripple.ringFrac;
        const x = Math.cos(ripple.angle) * r;
        const y = Math.sin(ripple.angle) * r;
        const radius = 10 + ripple.progress * 48;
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

      const recentCallouts = this.callouts.slice(-4);
      for (let i = 0; i < recentCallouts.length; i += 1) {
        const c = recentCallouts[i];
        const r = baseRadius * c.ringFrac;
        const x = Math.cos(c.angle) * r;
        const y = Math.sin(c.angle) * r - 20 - i * 18 - (c.life / c.maxLife) * 24;
        const alpha = 1 - Math.pow(c.life / c.maxLife, 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#4ef2e4";
        ctx.fillText(c.text, x, y);
        ctx.restore();
      }
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} maxRadius
     */
    _drawNautilusSpiral(ctx, maxRadius) {
      const { pts, spokes } = this._spiralUnitData;

      ctx.strokeStyle = "rgba(78, 242, 228, 0.65)";
      ctx.lineWidth = 1.65;
      ctx.beginPath();

      for (let i = 0; i < pts.length; i += 1) {
        const x = pts[i].ux * maxRadius;
        const y = pts[i].uy * maxRadius;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = "rgba(212, 175, 106, 0.24)";
      ctx.lineWidth = 1;
      for (const s of spokes) {
        ctx.beginPath();
        ctx.moveTo(s.x1 * maxRadius, s.y1 * maxRadius);
        ctx.lineTo(s.x2 * maxRadius, s.y2 * maxRadius);
        ctx.stroke();
      }
    }

    /**
     * Renders on-canvas hull pressure bar for Levels 2–5.
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} viewport
     */
    _drawPressureGauge(ctx, viewport) {
      const ps = this.pressureSystem;
      const x = 24;
      const y = viewport.height - 96;
      const w = 224;
      const h = 10;
      const pct = Math.max(0, Math.min(1, ps.pressure / 100));
      const isCrit = ps.state === "critical" || ps.surgePhase === "active";
      const isWarn = ps.state === "warning" || ps.surgePhase === "warning";
      const isElev = ps.state === "elevated" || ps.disturbancePhase === "active";

      ctx.save();
      ctx.fillStyle = "rgba(5, 14, 27, 0.84)";
      ctx.strokeStyle = isCrit
        ? "rgba(255, 92, 108, 0.85)"
        : isWarn
          ? "rgba(255, 184, 92, 0.72)"
          : isElev
            ? "rgba(255, 224, 120, 0.58)"
            : "rgba(78, 242, 228, 0.4)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x - 10, y - 26, w + 20, 64, 8);
      } else {
        ctx.rect(x - 10, y - 26, w + 20, 64);
      }
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isCrit ? "#ff7b89" : isWarn ? "#ffc978" : isElev ? "#ffe078" : "#7eeae0";
      ctx.fillText(
        `HULL PRESSURE: ${Math.round(ps.pressure)}% [${ps.state.toUpperCase()}]`,
        x,
        y - 10
      );

      ctx.fillStyle = "rgba(142, 169, 199, 0.2)";
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = isCrit ? "#ff5c6c" : isWarn ? "#ffb85c" : isElev ? "#ffe078" : "#4ef2e4";
      ctx.fillRect(x, y, w * pct, h);

      ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
      let subline = ps.canVent
        ? "Emergency Vent Ready [Press V]"
        : `Vent Cooldown: ${Math.ceil(ps.ventCooldown)}s`;
      if (ps.criticalBreachTimer > 0) {
        const rem = Math.max(0, ps.criticalBreachGrace - ps.criticalBreachTimer);
        subline = `CRITICAL! BREACH IN ${rem.toFixed(1)}s — VENT [V]`;
        ctx.fillStyle = "#ff7b89";
      } else if (ps.surgePhase === "warning") {
        subline = `SURGE INCOMING (${ps.surgeTimer.toFixed(1)}s) — STAY STEADY`;
        ctx.fillStyle = "#ffc978";
      } else if (ps.surgePhase === "active") {
        subline = `SURGE ACTIVE (${ps.surgeTimer.toFixed(1)}s) — ${ps.canVent ? "PRESS V TO VENT" : "HOLD FAST"}`;
        ctx.fillStyle = "#ff7b89";
      } else if (ps.surgePhase === "relief") {
        subline = "POST-SURGE STABILIZATION (-2.2%/s)";
        ctx.fillStyle = "#4ef2e4";
      } else if (ps.disturbancePhase === "warning") {
        subline = `TREMOR INCOMING (${ps.disturbanceTimer.toFixed(1)}s)`;
        ctx.fillStyle = "#c4b5fd";
      } else if (ps.disturbancePhase === "active") {
        subline = `ABYSSAL CURRENT ACTIVE (${ps.disturbanceTimer.toFixed(1)}s)`;
        ctx.fillStyle = "#b7acff";
      } else if (ps.eclipsePhase === "warning") {
        subline = `ECLIPSE INCOMING (${ps.eclipseTimer.toFixed(1)}s)`;
        ctx.fillStyle = "#7ac9ff";
      } else if (ps.eclipsePhase === "active") {
        subline = `STARLIGHT ECLIPSE (${ps.eclipseTimer.toFixed(1)}s)`;
        ctx.fillStyle = "#60b8ff";
      } else {
        ctx.fillStyle = ps.canVent ? "#7eeae0" : "#8ea9c7";
      }
      ctx.fillText(subline, x, y + 25);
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
      const rec = this.recognizer;
      const pattern = rec ? rec.currentPattern : null;
      if (this.soundCue && this.outcome === null) {
        const crit =
          this.pressureSystem.state === "critical" ||
          this.pressureSystem.surgePhase === "active";
        this.soundCue.setAdaptiveContext({
          critical: crit,
          portalActive: this.portalActive && this.currentLevel >= 4,
        });
      }
      const tierNumerals = ["I", "II", "III", "IV", "V", "MAX"];
      const survivalDiff = this.levelConfig.isSurvivalChallenge
        ? `${this.levelConfig.difficultyLabel} ${tierNumerals[Math.min(5, this.consecutivePuzzles)]}`
        : this.levelConfig.difficultyLabel;

      this.onMetrics({
        bearingDeg,
        zoom: this.zoom,
        difficultyLabel: this.levelConfig.difficultyLabel,
        survivalDifficultyLabel: survivalDiff,
        isSurvivalChallenge: Boolean(this.levelConfig.isSurvivalChallenge),
        survivalScore: this.survivalScore,
        consecutivePuzzles: this.consecutivePuzzles,
        survivalTimeRemaining: this.survivalTimeRemaining,
        puzzleNumber: rec ? Math.min(rec.totalCount, rec.activeIndex + 1) : 1,
        stageIndex: rec ? rec.activeStageIndex + 1 : 1,
        stageCount: rec ? rec.stageCount : 1,
        totalStagesCompleted: rec ? rec.totalStagesCompleted : 0,
        totalStageCount: rec ? rec.totalStageCount : 0,
        challengeStatus: this.portalActive ? "Portal Active" : this.challengeStatusText,
        constellationsCompleted: rec ? rec.completedCount : 0,
        totalConstellations: rec ? rec.totalCount : 0,
        constellationName: pattern ? pattern.name : "",
        alignmentPct: rec ? rec.alignmentPct : 100,
        inAlignmentZone: rec ? rec.inAlignmentZone : false,
        pressure: this.pressureSystem.pressure,
        pressureState: this.pressureSystem.state,
        surgePhase: this.pressureSystem.surgePhase,
        surgeTimer: this.pressureSystem.surgeTimer,
        disturbancePhase: this.pressureSystem.disturbancePhase,
        disturbanceTimer: this.pressureSystem.disturbanceTimer,
        eclipsePhase: this.pressureSystem.eclipsePhase,
        eclipseTimer: this.pressureSystem.eclipseTimer,
        canVent: this.pressureSystem.canVent,
        ventCooldown: this.pressureSystem.ventCooldown,
        stabilizePulse: this.pressureSystem.stabilizePulse,
        hasPressureGauge: this.levelConfig.hasPressureGauge,
        depthMeters: this.currentDepthMeters,
        portalActive: this.portalActive,
        portalCharge: this.portalCharge,
        hasPortalCore: this.levelConfig.hasPortalCore,
        levelCompleted: this.outcome === "won",
        levelFailed: this.outcome === "failed",
      });
    }
  }

  Nautilus.PlanisphereScene = PlanisphereScene;
})(globalThis);
