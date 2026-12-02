(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const STORAGE_KEY = "nautilus_planisphere_progress_v1";
  const MAX_LEVEL = 5;

  /**
   * Persistent progression store tracking unlocked and completed levels in localStorage.
   */
  class ProgressStore {
    constructor() {
      this._state = this._load();
      this._listeners = new Set();
    }

    getState() {
      return {
        highestUnlocked: this._state.highestUnlocked,
        completedLevels: [...this._state.completedLevels],
        levelStats: { ...this._state.levelStats },
      };
    }

    /**
     * @param {number} levelId
     */
    isUnlocked(levelId) {
      return Number(levelId) <= this._state.highestUnlocked;
    }

    /**
     * @param {number} levelId
     */
    isCompleted(levelId) {
      return this._state.completedLevels.includes(Number(levelId));
    }

    /**
     * @param {number} levelId
     */
    getLevelStats(levelId) {
      return this._state.levelStats[String(levelId)] || null;
    }

    /**
     * Returns cumulative puzzles cleared across all recorded levels plus derived expedition achievements.
     */
    getTotalPuzzlesCompleted() {
      let total = 0;
      for (const key of Object.keys(this._state.levelStats)) {
        const entry = this._state.levelStats[key];
        if (entry && typeof entry.constellationsCompleted === "number") {
          total += entry.constellationsCompleted;
        }
      }
      return total;
    }

    getAchievements() {
      const done = new Set(this._state.completedLevels);
      const list = [
        { id: "lvl-1", title: "Abyssal Navigator", unlocked: done.has(1) },
        { id: "lvl-2", title: "Pressure Veteran", unlocked: done.has(2) },
        { id: "lvl-3", title: "Trench Pathfinder", unlocked: done.has(3) },
        { id: "lvl-4", title: "Celestial Conqueror", unlocked: done.has(4) },
        { id: "lvl-5", title: "Portal Sovereign", unlocked: done.has(5) },
      ];
      return list;
    }

    /**
     * Marks a level completed, records completion stats, and unlocks the next level (up to Level 5).
     * @param {number} levelId
     * @param {object} [stats]
     * @returns {{ newlyUnlocked: number | null }}
     */
    completeLevel(levelId, stats = null) {
      const id = Math.max(1, Math.min(MAX_LEVEL, Number(levelId) || 1));
      if (!this._state.completedLevels.includes(id)) {
        this._state.completedLevels.push(id);
        this._state.completedLevels.sort((a, b) => a - b);
      }

      if (stats && typeof stats === "object") {
        const key = String(id);
        const prev = this._state.levelStats[key];
        const elapsed = typeof stats.elapsed === "number" ? stats.elapsed : null;
        const score = typeof stats.survivalScore === "number" ? Math.round(stats.survivalScore) : null;
        this._state.levelStats[key] = {
          constellationsCompleted: Math.max(
            prev ? Number(prev.constellationsCompleted || 0) : 0,
            Number(stats.constellationsCompleted || 0)
          ),
          totalConstellations: Number(stats.totalConstellations || 0),
          peakPressure: Math.round(Number(stats.peakPressure || 0)),
          maxDepthMeters: Math.max(
            prev ? Number(prev.maxDepthMeters || 0) : 0,
            Math.round(Number(stats.maxDepthMeters || 0))
          ),
          surgesSurvived: Number(stats.surgesSurvived || 0),
          bestTimeSec:
            prev && typeof prev.bestTimeSec === "number" && elapsed !== null
              ? Math.min(prev.bestTimeSec, elapsed)
              : elapsed,
          bestScore:
            score !== null
              ? prev && typeof prev.bestScore === "number"
                ? Math.max(prev.bestScore, score)
                : score
              : prev && typeof prev.bestScore === "number"
                ? prev.bestScore
                : null,
        };
      }

      let newlyUnlocked = null;
      const nextId = Math.min(MAX_LEVEL, id + 1);
      if (nextId > this._state.highestUnlocked) {
        this._state.highestUnlocked = nextId;
        newlyUnlocked = nextId;
      }

      this._save();
      this._notify();
      return { newlyUnlocked };
    }

    reset() {
      this._state = {
        highestUnlocked: 1,
        completedLevels: [],
        levelStats: {},
      };
      this._save();
      this._notify();
    }

    /**
     * @param {(state: { highestUnlocked: number, completedLevels: number[] }) => void} listener
     * @returns {() => void}
     */
    subscribe(listener) {
      this._listeners.add(listener);
      listener(this.getState());
      return () => {
        this._listeners.delete(listener);
      };
    }

    _load() {
      try {
        const raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
        if (!raw) {
          return { highestUnlocked: 1, completedLevels: [], levelStats: {} };
        }
        const parsed = JSON.parse(raw);
        const highest =
          typeof parsed.highestUnlocked === "number"
            ? Math.max(1, Math.min(MAX_LEVEL, Math.floor(parsed.highestUnlocked)))
            : 1;
        const completed = Array.isArray(parsed.completedLevels)
          ? parsed.completedLevels
              .map(Number)
              .filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_LEVEL)
          : [];
        const levelStats =
          parsed.levelStats && typeof parsed.levelStats === "object" ? parsed.levelStats : {};
        return {
          highestUnlocked: highest,
          completedLevels: Array.from(new Set(completed)).sort((a, b) => a - b),
          levelStats,
        };
      } catch {
        return { highestUnlocked: 1, completedLevels: [], levelStats: {} };
      }
    }

    _save() {
      try {
        if (root.localStorage) {
          root.localStorage.setItem(STORAGE_KEY, JSON.stringify(this._state));
        }
      } catch {
        // Ignore storage restrictions.
      }
    }

    _notify() {
      const snapshot = this.getState();
      for (const listener of this._listeners) {
        listener(snapshot);
      }
    }
  }

  Nautilus.ProgressStore = ProgressStore;
})(globalThis);
