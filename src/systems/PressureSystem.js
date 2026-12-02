(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * Dynamic hull pressure, surge warning/active/relief cycle, emergency vent recovery,
   * and critical breach grace-period state machine.
   */
  class PressureSystem {
    constructor() {
      this.enabled = false;
      this.levelId = 1;
      this.baseRate = 0;
      this.pressure = 0;
      this.state = "safe"; // "safe" | "warning" | "critical"

      this.surgePhase = "idle"; // "idle" | "warning" | "active" | "relief"
      this.surgeTimer = 0;
      this._nextSurgeTimer = 10;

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

      this.pressure = 0;
      this.state = "safe";
      this.surgePhase = "idle";
      this.surgeTimer = 0;
      this._nextSurgeTimer = this.levelId === 2 ? 8.5 : this.levelId === 3 ? 6.5 : 5.8;
      this.ventCooldown = 0;
      this.criticalBreachTimer = 0;
      this.breached = false;
      this.stabilizePulse = 0;
      this.surgeIntensity = 0;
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
        breached: false,
      };

      this.stabilizePulse = Math.max(0, this.stabilizePulse - dt * 1.4);

      if (!this.enabled || portalActive) {
        this.surgeIntensity = Math.max(0, this.surgeIntensity - dt * 2.0);
        return events;
      }

      this.ventCooldown = Math.max(0, this.ventCooldown - dt);

      // Surge cycle progression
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
          this.surgeTimer = this.levelId === 2 ? 4.2 : 4.8;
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
          this._nextSurgeTimer = this.levelId === 2 ? 11.5 : this.levelId === 3 ? 8.0 : 7.2;
        }
      }

      const targetIntensity =
        this.surgePhase === "active" ? 1 : this.surgePhase === "warning" ? 0.35 : 0;
      this.surgeIntensity += (targetIntensity - this.surgeIntensity) * Math.min(1, dt * 4);

      // Compute net pressure rate
      let rate = this.baseRate;

      if (this.surgePhase === "active") {
        rate += this.levelId === 2 ? 2.75 : this.levelId === 3 ? 3.4 : 4.2;
      } else if (this.surgePhase === "relief" && !hazardActive) {
        rate = -2.2;
      }

      if (hazardActive) {
        rate += this.levelId === 2 ? 1.8 : this.levelId === 3 ? 3.2 : 4.5;
      } else if (inAlignmentZone && this.surgePhase !== "active") {
        // Aligning a constellation stabilizes pressure slightly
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

    _recomputeState(prevState) {
      if (this.pressure >= 80) {
        this.state = "critical";
      } else if (this.pressure >= 55) {
        this.state = "warning";
      } else {
        this.state = "safe";
      }

      const recovered =
        this.state === "safe" && (prevState === "warning" || prevState === "critical");
      if (recovered) {
        this.stabilizePulse = 1;
      }
      return recovered;
    }
  }

  Nautilus.PressureSystem = PressureSystem;
})(globalThis);
