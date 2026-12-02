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
   * Manages constellation pattern loading, star-wheel mask alignment detection,
   * completion tracking, and transition between consecutive constellations.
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
      this.completedCount = 0;
      this.lockCharge = 0;
      this.inAlignmentZone = false;
      this.alignmentPct = 0;
      this.lastDeltaRad = 0;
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

    get currentPattern() {
      return this.patterns[this.activeIndex] || null;
    }

    /**
     * Bearing at which the active star-wheel mask perfectly aligns with the target diagram.
     */
    get targetBearing() {
      const pattern = this.currentPattern;
      return pattern ? -pattern.initialOffset : 0;
    }

    /**
     * Returns star positions on the rotating mask (local angle before wheel rotation).
     */
    getMaskStars() {
      const pattern = this.currentPattern;
      if (!pattern) return [];
      return pattern.stars.map((star, idx) => ({
        index: idx,
        glyph: star.glyph,
        wheelAngle: star.angle + pattern.initialOffset,
        targetAngle: star.angle,
        ringFrac: star.ringFrac,
      }));
    }

    /**
     * Updates constellation alignment recognition and celebration state.
     * @param {number} bearing Current wheel rotation in radians
     * @param {number} dt Frame delta seconds
     * @param {{ hazardActive?: boolean, quickPulse?: boolean }} [options]
     */
    update(bearing, dt, { hazardActive = false, quickPulse = false } = {}) {
      const pattern = this.currentPattern;
      if (!pattern || this.allCompleted) {
        return {
          deltaRad: 0,
          absDeltaRad: 0,
          alignmentPct: 100,
          inAlignmentZone: false,
          enteredZone: false,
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
            this.lockCharge = 0;
            this.inAlignmentZone = false;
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
          enteredZone: false,
          patternCompleted: false,
          completedPattern: null,
          allCompleted: this.allCompleted,
        };
      }

      const scale = typeof pattern.toleranceScale === "number" ? pattern.toleranceScale : 1;
      const effectiveToleranceRad = this.toleranceRad * scale;

      const deltaRad = normalizeAngle(-pattern.initialOffset - bearing);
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
      const enteredZone = this.inAlignmentZone && !wasInZone;

      let patternCompleted = false;
      let completedPattern = null;

      if (this.inAlignmentZone) {
        if (quickPulse) {
          this.lockCharge = Math.min(1, this.lockCharge + 0.55);
        }
        const rateFactor = hazardActive ? 0.48 : 1.0;
        this.lockCharge = Math.min(1, this.lockCharge + (dt / this.lockDuration) * rateFactor);

        if (this.lockCharge >= 1) {
          patternCompleted = true;
          completedPattern = pattern;
          this._matchedIds.add(pattern.id);
          this.completedCount = this._matchedIds.size;
          this.isCelebrating = true;
          this.celebrationProgress = 0;
        }
      } else {
        this.lockCharge = Math.max(0, this.lockCharge - dt * 0.75);
      }

      return {
        deltaRad,
        absDeltaRad,
        alignmentPct: this.alignmentPct,
        inAlignmentZone: this.inAlignmentZone,
        enteredZone,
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
