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
    musicVolume: 55,
    sfxVolume: 85,
    muted: false,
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
          musicVolume:
            typeof parsed.musicVolume === "number"
              ? Math.max(0, Math.min(100, parsed.musicVolume))
              : DEFAULT_SETTINGS.musicVolume,
          sfxVolume:
            typeof parsed.sfxVolume === "number"
              ? Math.max(0, Math.min(100, parsed.sfxVolume))
              : DEFAULT_SETTINGS.sfxVolume,
          muted:
            typeof parsed.muted === "boolean"
              ? parsed.muted
              : DEFAULT_SETTINGS.muted,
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

  const MUSIC_MOODS = Object.freeze({
    menu: { notes: [130.81, 155.56, 196.0, 233.08, 293.66], droneHz: 65.41, tempoMs: 2600, wave: "sine" },
    level1: { notes: [130.81, 164.81, 196.0, 246.94, 293.66], droneHz: 65.41, tempoMs: 2300, wave: "sine" },
    level2: { notes: [146.83, 174.61, 220.0, 261.63, 329.63], droneHz: 73.42, tempoMs: 2000, wave: "triangle" },
    level3: { notes: [185.0, 196.0, 246.94, 293.66, 369.99], droneHz: 92.5, tempoMs: 1750, wave: "triangle" },
    level4: { notes: [164.81, 196.0, 233.08, 293.66, 392.0], droneHz: 82.41, tempoMs: 1450, wave: "triangle" },
    level5: { notes: [110.0, 130.81, 164.81, 196.0, 246.94], droneHz: 55.0, tempoMs: 1180, wave: "sawtooth" },
    portal: { notes: [293.66, 369.99, 440.0, 587.33, 739.99], droneHz: 146.83, tempoMs: 950, wave: "triangle" },
  });

  /**
   * Unified procedural Web Audio engine handling master/music/SFX routing buses,
   * browser autoplay unlocking, adaptive underwater music/ambience, and sci-fi SFX.
   */
  class SoundCue {
    /**
     * @param {SettingsStore} settingsStore
     */
    constructor(settingsStore) {
      this.settingsStore = settingsStore;
      this._ctx = null;
      this._masterGain = null;
      this._musicGain = null;
      this._sfxGain = null;

      this._musicMood = "menu";
      this._musicTimer = null;
      this._musicStep = 0;
      this._adaptiveCritical = false;
      this._adaptivePortal = false;
      this._droneOsc = null;
      this._droneLfo = null;
      this._droneGain = null;

      this._onUserUnlock = () => this.unlock();
      if (typeof root.addEventListener === "function") {
        root.addEventListener("pointerdown", this._onUserUnlock, { passive: true });
        root.addEventListener("keydown", this._onUserUnlock, { passive: true });
      }

      this._unsubscribe = this.settingsStore.subscribe(() => {
        this._syncGains();
      });
    }

    /**
     * Unlocks AudioContext cleanly on the first user gesture and resumes ambient music.
     */
    unlock() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === "suspended") {
        ctx.resume().then(() => {
          this._startOrUpdateMusicGraph();
        }).catch(() => {});
      } else {
        this._startOrUpdateMusicGraph();
      }
      if (ctx.state === "running" && typeof root.removeEventListener === "function") {
        root.removeEventListener("pointerdown", this._onUserUnlock);
        root.removeEventListener("keydown", this._onUserUnlock);
      }
    }

    /**
     * Smoothly switches single-track background music & ambience between Menu and Levels 1-5.
     * @param {string} moodKey
     */
    setMusicState(moodKey) {
      const resolved = MUSIC_MOODS[moodKey] ? moodKey : "menu";
      const changed = resolved !== this._musicMood;
      this._musicMood = resolved;
      this._adaptiveCritical = false;
      this._adaptivePortal = false;
      if (changed || !this._musicTimer) {
        this._musicStep = 0;
        this._startOrUpdateMusicGraph();
      }
    }

    /**
     * Dynamically adapts intensity/tempo for critical hull pressure or final portal moments.
     * @param {{ critical?: boolean, portalActive?: boolean }} context
     */
    setAdaptiveContext({ critical = false, portalActive = false } = {}) {
      const nextCrit = Boolean(critical);
      const nextPortal = Boolean(portalActive);
      if (nextCrit === this._adaptiveCritical && nextPortal === this._adaptivePortal) {
        return;
      }
      this._adaptiveCritical = nextCrit;
      this._adaptivePortal = nextPortal;
      this._startOrUpdateMusicGraph();
    }

    stopMusic() {
      if (this._musicTimer !== null) {
        clearInterval(this._musicTimer);
        this._musicTimer = null;
      }
      this._stopDrone();
    }

    playHover() {
      this._playTone(540, 680, 0.055, 0.08);
    }

    playSelect() {
      this._playTone(420, 840, 0.11, 0.14);
    }

    playLevelLaunch() {
      this._playTone(180, 95, 0.34, 0.14, "sine", 0);
      this._playTone(620, 930, 0.22, 0.1, "triangle", 0.06);
    }

    playBack() {
      this._playTone(520, 320, 0.09, 0.11);
    }

    playAlignEnter() {
      this._playTone(620, 740, 0.07, 0.07);
    }

    playSubmarineCreak() {
      this._playTone(92, 62, 0.48, 0.08, "triangle", 0);
      this._playTone(138, 108, 0.36, 0.05, "sine", 0.08);
    }

    playSurvivalFail() {
      this._playTone(165, 58, 0.55, 0.18, "sawtooth", 0);
      this._playTone(110, 44, 0.65, 0.16, "triangle", 0.1);
    }

    playAchievementUnlocked() {
      this._playTone(659.25, 987.77, 0.24, 0.12, "sine", 0);
      this._playTone(1318.51, 1567.98, 0.28, 0.09, "triangle", 0.08);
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

    _ensureContext() {
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this._ctx) {
        this._ctx = new AudioCtx();
        this._masterGain = this._ctx.createGain();
        this._musicGain = this._ctx.createGain();
        this._sfxGain = this._ctx.createGain();
        this._musicGain.connect(this._masterGain);
        this._sfxGain.connect(this._masterGain);
        this._masterGain.connect(this._ctx.destination);
        this._syncGains();
      }
      return this._ctx;
    }

    _syncGains() {
      if (!this._ctx || !this._masterGain || !this._musicGain || !this._sfxGain) return;
      const settings = this.settingsStore.get();
      const now = this._ctx.currentTime;
      const masterLevel = settings.muted ? 0 : Math.max(0, Math.min(1, settings.masterVolume / 100));
      const musicLevel = Math.max(0, Math.min(1, (settings.musicVolume ?? 55) / 100));
      const sfxLevel = settings.soundEffects
        ? Math.max(0, Math.min(1, (settings.sfxVolume ?? 85) / 100))
        : 0;
      this._masterGain.gain.setTargetAtTime(masterLevel, now, 0.04);
      this._musicGain.gain.setTargetAtTime(musicLevel * 0.24, now, 0.08);
      this._sfxGain.gain.setTargetAtTime(sfxLevel, now, 0.03);
    }

    _stopDrone() {
      if (this._droneOsc) {
        try {
          this._droneOsc.stop();
          this._droneOsc.disconnect();
        } catch {
          // Ignore already stopped oscillator.
        }
        this._droneOsc = null;
      }
      if (this._droneLfo) {
        try {
          this._droneLfo.stop();
          this._droneLfo.disconnect();
        } catch {
          // Ignore already stopped LFO.
        }
        this._droneLfo = null;
      }
      if (this._droneGain) {
        try {
          this._droneGain.disconnect();
        } catch {
          // Ignore already disconnected gain.
        }
        this._droneGain = null;
      }
    }

    _startOrUpdateMusicGraph() {
      const ctx = this._ctx;
      if (!ctx || ctx.state !== "running" || !this._musicGain) return;

      if (this._musicTimer !== null) {
        clearInterval(this._musicTimer);
        this._musicTimer = null;
      }

      const activeKey = this._adaptivePortal ? "portal" : this._musicMood;
      const cfg = MUSIC_MOODS[activeKey] || MUSIC_MOODS.menu;

      // Single sustained underwater ambience drone oscillator with gentle swell
      this._stopDrone();
      try {
        const now = ctx.currentTime;
        const droneOsc = ctx.createOscillator();
        const droneGain = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();

        droneOsc.type = "sine";
        droneOsc.frequency.setValueAtTime(cfg.droneHz, now);
        droneGain.gain.setValueAtTime(0.001, now);
        droneGain.gain.linearRampToValueAtTime(0.18, now + 0.8);

        lfo.type = "sine";
        lfo.frequency.setValueAtTime(this._adaptiveCritical ? 0.45 : 0.16, now);
        lfoGain.gain.setValueAtTime(0.07, now);

        lfo.connect(lfoGain);
        lfoGain.connect(droneGain.gain);
        droneOsc.connect(droneGain);
        droneGain.connect(this._musicGain);

        droneOsc.start(now);
        lfo.start(now);

        this._droneOsc = droneOsc;
        this._droneLfo = lfo;
        this._droneGain = droneGain;
      } catch {
        // Ignore if AudioContext is restricted.
      }

      const intervalMs = this._adaptiveCritical
        ? Math.max(520, Math.round(cfg.tempoMs * 0.58))
        : cfg.tempoMs;

      this._musicTimer = setInterval(() => {
        this._playMusicMotifNote(cfg);
      }, intervalMs);
    }

    _playMusicMotifNote(cfg) {
      if (!this._ctx || this._ctx.state !== "running" || !this._musicGain) return;
      const settings = this.settingsStore.get();
      if (settings.muted || settings.masterVolume <= 0 || settings.musicVolume <= 0) return;

      try {
        const now = this._ctx.currentTime;
        const notes = cfg.notes;
        const noteHz = notes[this._musicStep % notes.length];
        this._musicStep += 1;

        const osc = this._ctx.createOscillator();
        const gain = this._ctx.createGain();
        osc.type = cfg.wave;
        osc.frequency.setValueAtTime(noteHz, now);

        const peak = this._adaptivePortal ? 0.18 : this._adaptiveCritical ? 0.16 : 0.12;
        const dur = this._adaptiveCritical ? 0.65 : 1.5;

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(gain);
        gain.connect(this._musicGain);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
        };
        osc.start(now);
        osc.stop(now + dur + 0.03);

        // Occasional deep sonar ping on every 4th step during underwater gameplay
        if (this._musicStep % 4 === 0 && !this._adaptivePortal && this._sfxGain && settings.soundEffects) {
          this._playTone(this._adaptiveCritical ? 660 : 490, 480, 0.28, 0.04, "sine", 0.05);
        }
      } catch {
        // Ignore transient scheduling errors.
      }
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
      if (settings.muted || !settings.soundEffects || settings.masterVolume <= 0 || settings.sfxVolume <= 0) {
        return;
      }

      const ctx = this._ensureContext();
      if (!ctx) return;

      try {
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime + delaySec;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = waveType;
        osc.frequency.setValueAtTime(startHz, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), now + durationSec);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, baseGain), now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(gain);
        gain.connect(this._sfxGain || ctx.destination);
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
      this.stopMusic();
      if (this._unsubscribe) {
        this._unsubscribe();
        this._unsubscribe = null;
      }
      if (typeof root.removeEventListener === "function") {
        root.removeEventListener("pointerdown", this._onUserUnlock);
        root.removeEventListener("keydown", this._onUserUnlock);
      }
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
