(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const STORAGE_KEY = "nautilus_planisphere_settings_v1";

  const DEFAULT_SETTINGS = Object.freeze({
    particleDensity: "high", // "low" | "medium" | "high"
    bioluminescence: true,
    showFps: true,
    soundEffects: true,
    masterVolume: 70,
  });

  /**
   * Persistent settings store with change subscriptions.
   */
  class SettingsStore {
    constructor() {
      this._settings = this._load();
      this._listeners = new Set();
    }

    get() {
      return { ...this._settings };
    }

    /**
     * @param {Partial<typeof DEFAULT_SETTINGS>} patch
     */
    update(patch) {
      this._settings = {
        ...this._settings,
        ...patch,
      };
      this._save();
      this._notify();
    }

    reset() {
      this._settings = { ...DEFAULT_SETTINGS };
      this._save();
      this._notify();
    }

    /**
     * @param {(settings: typeof DEFAULT_SETTINGS) => void} listener
     * @returns {() => void} Unsubscribe callback
     */
    subscribe(listener) {
      this._listeners.add(listener);
      listener(this.get());
      return () => {
        this._listeners.delete(listener);
      };
    }

    _load() {
      try {
        const raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
        if (!raw) return { ...DEFAULT_SETTINGS };
        const parsed = JSON.parse(raw);
        return {
          particleDensity: ["low", "medium", "high"].includes(parsed.particleDensity)
            ? parsed.particleDensity
            : DEFAULT_SETTINGS.particleDensity,
          bioluminescence:
            typeof parsed.bioluminescence === "boolean"
              ? parsed.bioluminescence
              : DEFAULT_SETTINGS.bioluminescence,
          showFps:
            typeof parsed.showFps === "boolean" ? parsed.showFps : DEFAULT_SETTINGS.showFps,
          soundEffects:
            typeof parsed.soundEffects === "boolean"
              ? parsed.soundEffects
              : DEFAULT_SETTINGS.soundEffects,
          masterVolume:
            typeof parsed.masterVolume === "number"
              ? Math.max(0, Math.min(100, parsed.masterVolume))
              : DEFAULT_SETTINGS.masterVolume,
        };
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    }

    _save() {
      try {
        if (root.localStorage) {
          root.localStorage.setItem(STORAGE_KEY, JSON.stringify(this._settings));
        }
      } catch {
        // Ignore storage quota or sandbox restrictions.
      }
    }

    _notify() {
      const snapshot = this.get();
      for (const listener of this._listeners) {
        listener(snapshot);
      }
    }
  }

  /**
   * Minimal procedural Web Audio cue synthesizer for sci-fi UI feedback.
   */
  class SoundCue {
    /**
     * @param {SettingsStore} settingsStore
     */
    constructor(settingsStore) {
      this.settingsStore = settingsStore;
      this._ctx = null;
    }

    playHover() {
      this._playTone(540, 680, 0.055, 0.08);
    }

    playSelect() {
      this._playTone(420, 840, 0.11, 0.14);
    }

    playBack() {
      this._playTone(520, 320, 0.09, 0.11);
    }

    /**
     * @param {number} startHz
     * @param {number} endHz
     * @param {number} durationSec
     * @param {number} baseGain
     */
    _playTone(startHz, endHz, durationSec, baseGain) {
      const settings = this.settingsStore.get();
      if (!settings.soundEffects || settings.masterVolume <= 0) return;

      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        if (!this._ctx) {
          this._ctx = new AudioCtx();
        }
        if (this._ctx.state === "suspended") {
          this._ctx.resume().catch(() => {});
        }

        const now = this._ctx.currentTime;
        const osc = this._ctx.createOscillator();
        const gain = this._ctx.createGain();
        const level = baseGain * (settings.masterVolume / 100);

        osc.type = "sine";
        osc.frequency.setValueAtTime(startHz, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), now + durationSec);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(gain);
        gain.connect(this._ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      } catch {
        // Ignore audio errors if blocked before user gesture.
      }
    }
  }

  Nautilus.SettingsStore = SettingsStore;
  Nautilus.SoundCue = SoundCue;
  Nautilus.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
})(globalThis);
