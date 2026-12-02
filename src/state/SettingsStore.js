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

    playAlignEnter() {
      this._playTone(620, 740, 0.07, 0.07);
    }

    /**
     * Ascending pentatonic chime with subtle harmonic overtone on constellation match.
     * @param {number} [stepIndex=0]
     */
    playNodeLocked(stepIndex = 0) {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];
      const baseHz = pentatonic[Math.max(0, stepIndex) % pentatonic.length];
      this._playTone(baseHz, baseHz * 1.02, 0.22, 0.16, "triangle");
      this._playTone(baseHz * 1.5, baseHz * 1.5, 0.28, 0.08, "sine");
    }

    playLevelWon() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((hz, idx) => {
        this._playTone(hz, hz * 1.01, 0.28, 0.13, "triangle", idx * 0.08);
      });
    }

    playConstellationComplete() {
      const chord = [440, 554.37, 659.25, 880];
      chord.forEach((hz, idx) => {
        this._playTone(hz, hz * 1.015, 0.34, 0.12, "triangle", idx * 0.055);
      });
    }

    playPortalOpen() {
      this._playTone(220, 880, 0.55, 0.15, "sine", 0);
      this._playTone(330, 1320, 0.55, 0.09, "triangle", 0.06);
    }

    playHazardBuzz() {
      this._playTone(145, 110, 0.14, 0.09, "sawtooth");
    }

    playPressureWarning() {
      this._playTone(392, 330, 0.16, 0.11, "triangle", 0);
      this._playTone(392, 330, 0.16, 0.09, "triangle", 0.2);
    }

    playPressureElevated() {
      this._playTone(460, 410, 0.14, 0.08, "sine", 0);
    }

    playTrenchDisturbance() {
      this._playTone(115, 68, 0.42, 0.12, "triangle", 0);
      this._playTone(165, 110, 0.34, 0.07, "sine", 0.06);
    }

    playCelestialEclipse() {
      this._playTone(320, 190, 0.45, 0.11, "sine", 0);
      this._playTone(480, 285, 0.42, 0.07, "triangle", 0.05);
    }

    playStageLocked() {
      this._playTone(520, 660, 0.16, 0.11, "triangle", 0);
      this._playTone(780, 990, 0.22, 0.09, "sine", 0.08);
    }

    playMisaligned() {
      this._playTone(170, 115, 0.16, 0.11, "sawtooth", 0);
      this._playTone(130, 95, 0.14, 0.08, "triangle", 0.05);
    }

    playPressureSurge() {
      this._playTone(130, 72, 0.45, 0.14, "sine", 0);
      this._playTone(210, 140, 0.38, 0.08, "triangle", 0.05);
    }

    playPressureCritical() {
      this._playTone(580, 440, 0.14, 0.12, "square", 0);
      this._playTone(580, 440, 0.14, 0.1, "square", 0.18);
    }

    playPressureStabilized() {
      this._playTone(440, 660, 0.18, 0.11, "sine", 0);
      this._playTone(554.37, 880, 0.22, 0.09, "triangle", 0.08);
    }

    playFinalVictory() {
      const fanfare = [293.66, 369.99, 440, 587.33, 739.99, 880];
      fanfare.forEach((hz, idx) => {
        this._playTone(hz, hz * 1.02, 0.42, 0.12, idx % 2 === 0 ? "triangle" : "sine", idx * 0.075);
      });
    }

    /**
     * @param {number} startHz
     * @param {number} endHz
     * @param {number} durationSec
     * @param {number} baseGain
     * @param {OscillatorType} [waveType="sine"]
     * @param {number} [delaySec=0]
     */
    _playTone(startHz, endHz, durationSec, baseGain, waveType = "sine", delaySec = 0) {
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

        const now = this._ctx.currentTime + delaySec;
        const osc = this._ctx.createOscillator();
        const gain = this._ctx.createGain();
        const level = baseGain * (settings.masterVolume / 100);

        osc.type = waveType;
        osc.frequency.setValueAtTime(startHz, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), now + durationSec);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(gain);
        gain.connect(this._ctx.destination);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
        };
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      } catch {
        // Ignore audio errors if blocked before user gesture.
      }
    }

    destroy() {
      if (this._ctx && typeof this._ctx.close === "function") {
        this._ctx.close().catch(() => {});
        this._ctx = null;
      }
    }
  }

  Nautilus.SettingsStore = SettingsStore;
  Nautilus.SoundCue = SoundCue;
  Nautilus.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
})(globalThis);
