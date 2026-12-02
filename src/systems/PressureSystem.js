(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * Dynamic hull pressure, multi-stage warning thresholds (safe/elevated/warning/critical),
   * bounded randomized surge intervals, environmental disturbances, and emergency vent recovery.
   */
  class PressureSystem {
    constructor() {
      this.enabled = false;
      this.levelId = 1;
      this.baseRate = 0;
      this.pressure = 0;
      this.state = "safe"; // "safe" | "elevated" | "warning" | "critical"

      this.surgePhase = "idle"; // "idle" | "warning" | "active" | "relief"
      this.surgeTimer = 0;
      this._nextSurgeTimer = 10;

      // Environmental trench disturbance cycle (Level 3+)
      this.disturbancePhase = "idle"; // "idle" | "warning" | "active"
      this.disturbanceTimer = 0;
      this._nextDisturbanceTimer = 14;
      this.disturbanceDir = 1;
      this.disturbanceIntensity = 0;

      // Celestial eclipse / starlight disruption cycle (Level 4+)
      this.eclipsePhase = "idle"; // "idle" | "warning" | "active"
      this.eclipseTimer = 0;
      this._nextEclipseTimer = 16;
      this.eclipseIntensity = 0;

      this.ventCooldown = 0;
      this.ventDuration = 9.0;

      this.criticalBreachTimer = 0;
      this.criticalBreachGrace = 2.5;
      this.breached = false;

      this.stabilizePulse = 0;
      this.surgeIntensity = 0;
    }

    /**
     * @param {object} levelConfig
     */
    configure(levelConfig) {
      this.enabled = Boolean(levelConfig && levelConfig.hasPressureGauge);
      this.levelId = levelConfig ? levelConfig.id : 1;
      this.baseRate = levelConfig ? levelConfig.pressureRate : 0;
      this.isSurvivalChallenge = Boolean(levelConfig && levelConfig.isSurvivalChallenge);
      this.survivalTier = 0;

      const startPressure =
        levelConfig && typeof levelConfig.initialPressure === "number"
          ? Math.max(0, Math.min(96, levelConfig.initialPressure))
          : 0;
      this.pressure = startPressure;
      this.state = "safe";
      this.surgePhase = "idle";
      this.surgeTimer = 0;
      this._nextSurgeTimer = this._pickInitialSurgeDelay();

      this.disturbancePhase = "idle";
      this.disturbanceTimer = 0;
      this._nextDisturbanceTimer =
        this.levelId >= 5
          ? this._randomRange(6.8, 9.6)
          : this.levelId === 4
            ? this._randomRange(9.0, 12.5)
            : this.levelId === 3
              ? this._randomRange(10.5, 14.5)
              : 999;
      this.disturbanceDir = 1;
      this.disturbanceIntensity = 0;

      this.eclipsePhase = "idle";
      this.eclipseTimer = 0;
      this._nextEclipseTimer =
        this.levelId >= 5
          ? this._randomRange(7.5, 10.5)
          : this.levelId >= 4
            ? this._randomRange(10.5, 14.5)
            : 999;
      this.eclipseIntensity = 0;

      this.ventCooldown = 0;
      this.criticalBreachTimer = 0;
      this.criticalBreachGrace = this.isSurvivalChallenge ? 3.2 : 2.5;
      this.breached = false;
      this.stabilizePulse = 0;
      this.surgeIntensity = 0;

      if (this.enabled && this.pressure > 0) {
        this._recomputeState("safe");
      }
    }

    /**
     * Updates current survival difficulty escalation tier (0..5) to accelerate pressure and hazards.
     * @param {number} tier
     */
    setSurvivalTier(tier) {
      this.survivalTier = Math.max(0, Math.min(5, Number(tier) || 0));
    }

    /**
     * Applies a minor pressure penalty spike (capped cleanly below instant fatal breach).
     * @param {number} amount
     */
    addPressure(amount) {
      if (!this.enabled) return;
      const prevState = this.state;
      this.pressure = Math.min(98, Math.max(0, this.pressure + Number(amount || 0)));
      this._recomputeState(prevState);
    }

    get canVent() {
      return this.enabled && this.ventCooldown <= 0 && this.pressure > 2;
    }

    /**
     * Schedules an upcoming pre-surge warning if the surge cycle is currently idle.
     * @param {number} [delaySec=1.6]
     */
    scheduleSurgeWarning(delaySec = 1.6) {
      if (!this.enabled || this.surgePhase !== "idle") return;
      this._nextSurgeTimer = Math.min(this._nextSurgeTimer, Math.max(0.2, delaySec));
    }

    /**
     * Schedules an upcoming trench disturbance warning if idle (Level 3+).
     * @param {number} [delaySec=1.4]
     */
    scheduleDisturbanceWarning(delaySec = 1.4) {
      if (!this.enabled || this.levelId < 3 || this.disturbancePhase !== "idle") return;
      this._nextDisturbanceTimer = Math.min(
        this._nextDisturbanceTimer,
        Math.max(0.2, delaySec)
      );
    }

    /**
     * Schedules an upcoming celestial starlight eclipse warning if idle (Level 4+).
     * @param {number} [delaySec=1.5]
     */
    scheduleEclipseWarning(delaySec = 1.5) {
      if (!this.enabled || this.levelId < 4 || this.eclipsePhase !== "idle") return;
      this._nextEclipseTimer = Math.min(this._nextEclipseTimer, Math.max(0.2, delaySec));
    }

    /**
     * Triggers player manual emergency vent purge (-20% pressure, 9s cooldown).
     * @returns {boolean}
     */
    triggerManualVent() {
      if (!this.canVent) return false;
      const prevState = this.state;
      this.pressure = Math.max(0, this.pressure - 20);
      this.ventCooldown = this.ventDuration;
      this.criticalBreachTimer = 0;
      this._recomputeState(prevState);
      return true;
    }

    /**
     * Applies an immediate pressure reduction (e.g., on constellation match).
     * @param {number} amount
     * @returns {{ recoveredToSafe: boolean }}
     */
    reducePressure(amount) {
      if (!this.enabled) return { recoveredToSafe: false };
      const prevState = this.state;
      this.pressure = Math.max(0, this.pressure - amount);
      this.criticalBreachTimer = 0;
      const recoveredToSafe = this._recomputeState(prevState);
      return { recoveredToSafe };
    }

    /**
     * @param {number} dt
     * @param {{ hazardActive?: boolean, inAlignmentZone?: boolean, portalActive?: boolean }} [options]
     */
    update(dt, { hazardActive = false, inAlignmentZone = false, portalActive = false } = {}) {
      const events = {
        stateChanged: false,
        previousState: this.state,
        newState: this.state,
        recoveredToSafe: false,
        surgeWarningStarted: false,
        surgeStarted: false,
        surgeEnded: false,
        disturbanceWarningStarted: false,
        disturbanceStarted: false,
        eclipseWarningStarted: false,
        eclipseStarted: false,
        breached: false,
      };

      this.stabilizePulse = Math.max(0, this.stabilizePulse - dt * 1.4);

      if (!this.enabled || portalActive) {
        this.surgeIntensity = Math.max(0, this.surgeIntensity - dt * 2.0);
        this.disturbanceIntensity = Math.max(0, this.disturbanceIntensity - dt * 2.0);
        this.eclipseIntensity = Math.max(0, this.eclipseIntensity - dt * 2.0);
        return events;
      }

      this.ventCooldown = Math.max(0, this.ventCooldown - dt);

      // Surge cycle progression with unpredictable-yet-fair intervals
      if (this.surgePhase === "idle") {
        this._nextSurgeTimer -= dt;
        if (this._nextSurgeTimer <= 0) {
          this.surgePhase = "warning";
          this.surgeTimer = 3.0;
          events.surgeWarningStarted = true;
        }
      } else if (this.surgePhase === "warning") {
        this.surgeTimer -= dt;
        if (this.surgeTimer <= 0) {
          this.surgePhase = "active";
          this.surgeTimer = this.levelId === 2 ? 4.2 : this.levelId === 3 ? 4.6 : this.levelId === 4 ? 4.8 : 5.0;
          events.surgeStarted = true;
        }
      } else if (this.surgePhase === "active") {
        this.surgeTimer -= dt;
        if (this.surgeTimer <= 0) {
          this.surgePhase = "relief";
          this.surgeTimer = 2.6;
          events.surgeEnded = true;
        }
      } else if (this.surgePhase === "relief") {
        this.surgeTimer -= dt;
        if (this.surgeTimer <= 0) {
          this.surgePhase = "idle";
          this._nextSurgeTimer = this._pickNextSurgeDelay();
        }
      }

      // Environmental disturbance cycle (Level 3+, avoids overlapping active surge start)
      if (this.levelId >= 3) {
        if (this.disturbancePhase === "idle") {
          if (this.surgePhase !== "active" || this.isSurvivalChallenge) {
            this._nextDisturbanceTimer -= dt;
          }
          if (this._nextDisturbanceTimer <= 0) {
            this.disturbancePhase = "warning";
            this.disturbanceTimer = 2.0;
            this.disturbanceDir = Math.random() > 0.5 ? 1 : -1;
            events.disturbanceWarningStarted = true;
          }
        } else if (this.disturbancePhase === "warning") {
          this.disturbanceTimer -= dt;
          if (this.disturbanceTimer <= 0) {
            this.disturbancePhase = "active";
            this.disturbanceTimer = 3.2;
            events.disturbanceStarted = true;
          }
        } else if (this.disturbancePhase === "active") {
          this.disturbanceTimer -= dt;
          if (this.disturbanceTimer <= 0) {
            this.disturbancePhase = "idle";
            this._nextDisturbanceTimer =
              this.levelId >= 5
                ? Math.max(4.5, this._randomRange(6.8, 9.8) - this.survivalTier * 0.55)
                : this.levelId >= 4
                  ? this._randomRange(9.5, 13.0)
                  : this._randomRange(11.5, 16.0);
          }
        }
      }

      // Celestial eclipse / starlight disruption cycle (Level 4+)
      if (this.levelId >= 4) {
        if (this.eclipsePhase === "idle") {
          if (this.surgePhase !== "active" || this.isSurvivalChallenge) {
            this._nextEclipseTimer -= dt;
          }
          if (this._nextEclipseTimer <= 0) {
            this.eclipsePhase = "warning";
            this.eclipseTimer = 1.8;
            events.eclipseWarningStarted = true;
          }
        } else if (this.eclipsePhase === "warning") {
          this.eclipseTimer -= dt;
          if (this.eclipseTimer <= 0) {
            this.eclipsePhase = "active";
            this.eclipseTimer = 3.4;
            events.eclipseStarted = true;
          }
        } else if (this.eclipsePhase === "active") {
          this.eclipseTimer -= dt;
          if (this.eclipseTimer <= 0) {
            this.eclipsePhase = "idle";
            this._nextEclipseTimer =
              this.levelId >= 5
                ? Math.max(5.0, this._randomRange(7.4, 10.6) - this.survivalTier * 0.55)
                : this._randomRange(11.0, 15.5);
          }
        }
      }

      const targetSurge =
        this.surgePhase === "active" ? 1 : this.surgePhase === "warning" ? 0.35 : 0;
      this.surgeIntensity += (targetSurge - this.surgeIntensity) * Math.min(1, dt * 4);

      const targetDisturb =
        this.disturbancePhase === "active" ? 1 : this.disturbancePhase === "warning" ? 0.3 : 0;
      this.disturbanceIntensity +=
        (targetDisturb - this.disturbanceIntensity) * Math.min(1, dt * 4.5);

      const targetEclipse =
        this.eclipsePhase === "active" ? 1 : this.eclipsePhase === "warning" ? 0.3 : 0;
      this.eclipseIntensity += (targetEclipse - this.eclipseIntensity) * Math.min(1, dt * 4);

      // Compute net pressure rate (scales moderately across Extreme Survival waves)
      let rate = this.baseRate * (1 + this.survivalTier * 0.08);

      if (this.surgePhase === "active") {
        rate += this.levelId === 2 ? 2.75 : this.levelId === 3 ? 3.5 : this.levelId === 4 ? 4.2 : 4.5 + this.survivalTier * 0.25;
      } else if (this.surgePhase === "relief" && !hazardActive) {
        rate = -2.2;
      }

      if (this.disturbancePhase === "active") {
        rate += this.levelId >= 4 ? 1.05 : 0.9;
      }

      if (hazardActive) {
        rate += this.levelId === 2 ? 1.8 : this.levelId === 3 ? 3.2 : this.levelId === 4 ? 4.0 : 4.5;
      } else if (inAlignmentZone && this.surgePhase !== "active") {
        rate = Math.min(rate * 0.35, -0.6);
      }

      this.pressure = Math.max(0, Math.min(100, this.pressure + rate * dt));

      const prevState = this.state;
      const recoveredToSafe = this._recomputeState(prevState);
      if (this.state !== prevState) {
        events.stateChanged = true;
        events.previousState = prevState;
        events.newState = this.state;
        events.recoveredToSafe = recoveredToSafe;
      }

      // Critical hull breach grace period (avoids sudden unfair game-over)
      if (this.pressure >= 100) {
        this.criticalBreachTimer += dt;
        if (this.criticalBreachTimer >= this.criticalBreachGrace) {
          this.breached = true;
          events.breached = true;
        }
      } else {
        this.criticalBreachTimer = Math.max(0, this.criticalBreachTimer - dt * 1.5);
      }

      return events;
    }

    _pickInitialSurgeDelay() {
      if (this.levelId === 2) return 8.5;
      if (this.levelId === 3) return this._randomRange(5.5, 7.5);
      if (this.levelId === 4) return this._randomRange(4.4, 5.8);
      return this._randomRange(3.6, 4.9);
    }

    _pickNextSurgeDelay() {
      if (this.levelId === 2) return this._randomRange(9.5, 12.5);
      if (this.levelId === 3) return this._randomRange(5.8, 9.2);
      if (this.levelId === 4) return this._randomRange(4.8, 7.6);
      return Math.max(2.6, this._randomRange(4.0, 6.4) - this.survivalTier * 0.35);
    }

    _randomRange(min, max) {
      return min + Math.random() * (max - min);
    }

    _recomputeState(prevState) {
      if (this.pressure >= 85) {
        this.state = "critical";
      } else if (this.pressure >= 65) {
        this.state = "warning";
      } else if (this.pressure >= 45) {
        this.state = "elevated";
      } else {
        this.state = "safe";
      }

      const recovered = this.state === "safe" && prevState !== "safe";
      if (recovered) {
        this.stabilizePulse = 1;
      }
      return recovered;
    }
  }

  Nautilus.PressureSystem = PressureSystem;
})(globalThis);
