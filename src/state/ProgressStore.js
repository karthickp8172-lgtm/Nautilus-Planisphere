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
     * Marks a level completed and unlocks the subsequent level (up to Level 5).
     * @param {number} levelId
     * @returns {{ newlyUnlocked: number | null }}
     */
    completeLevel(levelId) {
      const id = Math.max(1, Math.min(MAX_LEVEL, Number(levelId) || 1));
      if (!this._state.completedLevels.includes(id)) {
        this._state.completedLevels.push(id);
        this._state.completedLevels.sort((a, b) => a - b);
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
          return { highestUnlocked: 1, completedLevels: [] };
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
        return {
          highestUnlocked: highest,
          completedLevels: Array.from(new Set(completed)).sort((a, b) => a - b),
        };
      } catch {
        return { highestUnlocked: 1, completedLevels: [] };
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
