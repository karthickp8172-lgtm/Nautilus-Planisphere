(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const TWO_PI = Math.PI * 2;

  function normalizeAngle(rad) {
    let x = (rad + Math.PI) % TWO_PI;
    if (x < 0) x += TWO_PI;
    return x - Math.PI;
  }

  /**
   * Manages single- and multi-stage constellation pattern loading, star-wheel mask
   * alignment detection, false-alignment rejection feedback, and progression.
   */
  class ConstellationRecognizer {
    /**
     * @param {object} options
     * @param {Array<object>} options.patterns
     * @param {number} [options.toleranceDeg=12]
     * @param {number} [options.lockDuration=0.55]
     */
    constructor({ patterns, toleranceDeg = 12, lockDuration = 0.55 }) {
      this.patterns = Array.isArray(patterns) && patterns.length > 0 ? patterns : [];
      this.toleranceRad = (toleranceDeg * Math.PI) / 180;
      this.lockDuration = lockDuration;

      this.activeIndex = 0;
      this.activeStageIndex = 0;
      this.completedCount = 0;
      this.totalStagesCompleted = 0;
      this.lockCharge = 0;
      this.inAlignmentZone = false;
      this.nearMissZone = false;
      this.alignmentPct = 0;
      this.lastDeltaRad = 0;
      this.falseConnectionFlash = 0;

      this.isCelebrating = false;
      this.celebrationProgress = 0;
      this.celebrationDuration = 0.95;
      this.transitionProgress = 1;
      this.transitionDuration = 0.42;
      this.allCompleted = false;

      this._matchedIds = new Set();
    }

    get totalCount() {
      return this.patterns.length;
    }

    get totalStageCount() {
      let sum = 0;
      for (const p of this.patterns) {
        sum += Array.isArray(p.stages) && p.stages.length > 0 ? p.stages.length : 1;
      }
      return sum;
    }

    get currentPattern() {
      return this.patterns[this.activeIndex] || null;
    }

    get stageCount() {
      const pattern = this.currentPattern;
      return pattern && Array.isArray(pattern.stages) && pattern.stages.length > 0
        ? pattern.stages.length
        : 1;
    }

    get currentStageConfig() {
      const pattern = this.currentPattern;
      if (!pattern) return null;
      if (Array.isArray(pattern.stages) && pattern.stages.length > 0) {
        return pattern.stages[this.activeStageIndex] || pattern.stages[0];
      }
      return pattern;
    }

    get currentOffset() {
      const stage = this.currentStageConfig;
      const pattern = this.currentPattern;
      if (stage && typeof stage.initialOffset === "number") {
        return stage.initialOffset;
      }
      return pattern ? pattern.initialOffset : 0;
    }

    get currentEdges() {
      const stage = this.currentStageConfig;
      const pattern = this.currentPattern;
      if (stage && Array.isArray(stage.edges)) {
        return stage.edges;
      }
      return pattern ? pattern.edges : [];
    }

    get completedStageEdges() {
      const pattern = this.currentPattern;
      if (!pattern || !Array.isArray(pattern.stages) || this.activeStageIndex <= 0) {
        return [];
      }
      const edges = [];
      for (let s = 0; s < this.activeStageIndex; s += 1) {
        if (Array.isArray(pattern.stages[s].edges)) {
          edges.push(...pattern.stages[s].edges);
        }
      }
      return edges;
    }

    /**
     * All edges across all stages of the current pattern (for diagram preview).
     */
    get allPatternEdges() {
      const pattern = this.currentPattern;
      if (!pattern) return [];
      if (!Array.isArray(pattern.stages) || pattern.stages.length === 0) {
        return pattern.edges || [];
      }
      const combined = [];
      for (const st of pattern.stages) {
        if (Array.isArray(st.edges)) {
          combined.push(...st.edges);
        }
      }
      return combined;
    }

    /**
     * Bearing at which the active star-wheel mask aligns with the active stage.
     */
    get targetBearing() {
      return -this.currentOffset;
    }

    /**
     * Returns star positions on the rotating mask (local angle before wheel rotation).
     */
    getMaskStars() {
      const pattern = this.currentPattern;
      if (!pattern) return [];
      const offset = this.currentOffset;
      return pattern.stars.map((star, idx) => ({
        index: idx,
        glyph: star.glyph,
        wheelAngle: star.angle + offset,
        targetAngle: star.angle,
        ringFrac: star.ringFrac,
      }));
    }

    /**
     * Updates constellation alignment recognition, multi-stage advancement, and mismatch detection.
     * @param {number} bearing Current wheel rotation in radians
     * @param {number} dt Frame delta seconds
     * @param {{ hazardActive?: boolean, quickPulse?: boolean }} [options]
     */
    update(bearing, dt, { hazardActive = false, quickPulse = false } = {}) {
      this.falseConnectionFlash = Math.max(0, this.falseConnectionFlash - dt * 2.2);

      const pattern = this.currentPattern;
      if (!pattern || this.allCompleted) {
        return {
          deltaRad: 0,
          absDeltaRad: 0,
          alignmentPct: 100,
          inAlignmentZone: false,
          nearMissZone: false,
          enteredZone: false,
          misalignedAttempt: false,
          stageCompleted: false,
          patternCompleted: false,
          completedPattern: null,
          allCompleted: this.allCompleted,
        };
      }

      if (this.transitionProgress < 1) {
        this.transitionProgress = Math.min(
          1,
          this.transitionProgress + dt / this.transitionDuration
        );
      }

      if (this.isCelebrating) {
        this.celebrationProgress = Math.min(
          1,
          this.celebrationProgress + dt / this.celebrationDuration
        );
        if (this.celebrationProgress >= 1) {
          this.isCelebrating = false;
          this.celebrationProgress = 0;
          if (this.activeIndex + 1 < this.patterns.length) {
            this.activeIndex += 1;
            this.activeStageIndex = 0;
            this.lockCharge = 0;
            this.inAlignmentZone = false;
            this.nearMissZone = false;
            this.transitionProgress = 0;
          } else {
            this.allCompleted = true;
          }
        }
        return {
          deltaRad: 0,
          absDeltaRad: 0,
          alignmentPct: 100,
          inAlignmentZone: true,
          nearMissZone: false,
          enteredZone: false,
          misalignedAttempt: false,
          stageCompleted: false,
          patternCompleted: false,
          completedPattern: null,
          allCompleted: this.allCompleted,
        };
      }

      const stageCfg = this.currentStageConfig || pattern;
      const scale =
        typeof stageCfg.toleranceScale === "number"
          ? stageCfg.toleranceScale
          : typeof pattern.toleranceScale === "number"
            ? pattern.toleranceScale
            : 1;
      const effectiveToleranceRad = this.toleranceRad * scale;

      const deltaRad = normalizeAngle(-this.currentOffset - bearing);
      const absDeltaRad = Math.abs(deltaRad);
      this.lastDeltaRad = deltaRad;

      this.alignmentPct = Math.round(
        Math.max(
          0,
          Math.min(100, (1 - Math.max(0, absDeltaRad - effectiveToleranceRad * 0.45) / Math.PI) * 100)
        )
      );

      const wasInZone = this.inAlignmentZone;
      this.inAlignmentZone = absDeltaRad <= effectiveToleranceRad;
      this.nearMissZone = !this.inAlignmentZone && absDeltaRad <= effectiveToleranceRad * 2.25;
      const enteredZone = this.inAlignmentZone && !wasInZone;

      let misalignedAttempt = false;
      let stageCompleted = false;
      let patternCompleted = false;
      let completedPattern = null;

      if (this.inAlignmentZone) {
        if (quickPulse) {
          this.lockCharge = Math.min(1, this.lockCharge + 0.55);
        }
        const rateFactor = hazardActive ? 0.48 : 1.0;
        this.lockCharge = Math.min(1, this.lockCharge + (dt / this.lockDuration) * rateFactor);

        if (this.lockCharge >= 1) {
          this.totalStagesCompleted += 1;
          if (this.activeStageIndex + 1 < this.stageCount) {
            // Advance to next stage within the same multi-stage constellation
            stageCompleted = true;
            this.activeStageIndex += 1;
            this.lockCharge = 0;
            this.inAlignmentZone = false;
            this.nearMissZone = false;
            this.transitionProgress = 0.25;
          } else {
            patternCompleted = true;
            completedPattern = pattern;
            this._matchedIds.add(pattern.id);
            this.completedCount = this._matchedIds.size;
            this.isCelebrating = true;
            this.celebrationProgress = 0;
          }
        }
      } else {
        this.lockCharge = Math.max(0, this.lockCharge - dt * 0.75);
        // Reject misaligned quick-lock attempt with explicit visual/audio feedback
        if (quickPulse) {
          misalignedAttempt = true;
          this.falseConnectionFlash = 1;
        }
      }

      return {
        deltaRad,
        absDeltaRad,
        alignmentPct: this.alignmentPct,
        inAlignmentZone: this.inAlignmentZone,
        nearMissZone: this.nearMissZone,
        enteredZone,
        misalignedAttempt,
        stageCompleted,
        patternCompleted,
        completedPattern,
        allCompleted: this.allCompleted,
      };
    }

    isPatternMatched(patternId) {
      return this._matchedIds.has(patternId);
    }
  }

  Nautilus.ConstellationRecognizer = ConstellationRecognizer;
  Nautilus.normalizeAngle = normalizeAngle;
})(globalThis);
