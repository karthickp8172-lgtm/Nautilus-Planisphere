(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  const VIEW_IDS = {
    home: "view-home",
    levels: "view-levels",
    howto: "view-howto",
    settings: "view-settings",
    credits: "view-credits",
  };

  /**
   * Controls the sci-fi Main Menu overlay, 5-slot Level Selection, transitions,
   * settings bindings, and in-game completion/retry outcome modal.
   */
  class MenuController {
    /**
     * @param {object} options
     * @param {import("../engine/Engine.js").Engine} options.engine
     * @param {import("../state/SettingsStore.js").SettingsStore} options.settingsStore
     * @param {import("../state/ProgressStore.js").ProgressStore} options.progressStore
     * @param {import("../state/SettingsStore.js").SoundCue} [options.soundCue]
     * @param {(payload: { level: number, sectorName: string }) => void} [options.onLaunchLevel]
     * @param {() => void} [options.onReturnMenu]
     */
    constructor({
      engine,
      settingsStore,
      progressStore,
      soundCue = null,
      onLaunchLevel = null,
      onReturnMenu = null,
    }) {
      this.engine = engine;
      this.settingsStore = settingsStore;
      this.progressStore = progressStore;
      this.soundCue = soundCue;
      this.onLaunchLevel = onLaunchLevel;
      this.onReturnMenu = onReturnMenu;

      this.appShell = document.getElementById("app");
      this.overlay = document.getElementById("menu-overlay");
      this.returnBtn = document.getElementById("hud-menu-btn");
      this.hudMuteBtn = document.getElementById("hud-mute-btn");
      this.levelGrid = document.getElementById("level-grid");
      this.progressSummary = document.getElementById("levels-progress-summary");
      this.resetProgressBtn = document.getElementById("levels-reset-btn");

      this.outcomeOverlay = document.getElementById("game-outcome-overlay");
      this.outcomeCard = this.outcomeOverlay ? this.outcomeOverlay.querySelector(".outcome-card") : null;
      this.outcomeEyebrow = document.getElementById("outcome-eyebrow");
      this.outcomeTitle = document.getElementById("outcome-title");
      this.outcomeDesc = document.getElementById("outcome-desc");
      this.outcomeStats = document.getElementById("outcome-stats");
      this.outcomeAchievements = document.getElementById("outcome-achievements");
      this.outcomeNextBtn = document.getElementById("outcome-next-btn");
      this.outcomeCreditsBtn = document.getElementById("outcome-credits-btn");
      this.outcomeRetryBtn = document.getElementById("outcome-retry-btn");
      this.outcomeLevelsBtn = document.getElementById("outcome-levels-btn");
      this.outcomeMenuBtn = document.getElementById("outcome-menu-btn");

      this.currentView = "home";
      this.isOpen = true;
      this._activeLevel = 1;
      this._isTransitioning = false;
      this._transitionTimer = null;

      this._views = {};
      for (const [key, id] of Object.entries(VIEW_IDS)) {
        const el = document.getElementById(id);
        if (el) {
          this._views[key] = el;
        }
      }

      this._onOverlayClick = this._handleOverlayClick.bind(this);
      this._onOverlayPointerOver = this._handleOverlayPointerOver.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onReturnClick = () => this.openMenu("home");
      this._onMuteClick = () => {
        const cur = this.settingsStore.get();
        this.settingsStore.update({ muted: !cur.muted });
        if (this.soundCue && cur.muted) {
          this.soundCue.playSelect();
        }
      };

      this._bindEvents();
      this._bindSettingsControls();
      this._bindProgressControls();
      this._bindOutcomeControls();
      this._syncViewClasses("home");
    }

    /**
     * Opens the menu overlay and switches the engine back to the animated abyssal backdrop.
     * @param {string} [view="home"]
     */
    openMenu(view = "home") {
      if (this._transitionTimer) {
        clearTimeout(this._transitionTimer);
        this._transitionTimer = null;
      }

      this.hideOutcome();
      this.isOpen = true;
      this._isTransitioning = false;

      if (this.engine.scenes.activeName !== "menu") {
        this.engine.resume();
        this.engine.scenes.switchTo("menu", this.engine.context);
      }

      if (this.appShell) {
        this.appShell.classList.add("is-in-menu");
      }
      if (this.overlay) {
        this.overlay.classList.remove("is-hidden");
        this.overlay.setAttribute("aria-hidden", "false");
      }

      this._syncViewClasses(view);

      if (this.soundCue) {
        this.soundCue.playBack();
        this.soundCue.setMusicState("menu");
      }
      if (this.onReturnMenu) {
        this.onReturnMenu();
      }
    }

    /**
     * Smoothly switches between internal menu views ("home", "levels", "howto", "settings", "credits").
     * @param {string} nextView
     */
    showView(nextView) {
      if (!this._views[nextView] || nextView === this.currentView || this._isTransitioning) {
        return;
      }

      const prevEl = this._views[this.currentView];
      const nextEl = this._views[nextView];

      this._isTransitioning = true;
      if (prevEl) {
        prevEl.classList.remove("is-active");
        prevEl.classList.add("is-leaving");
      }

      this._transitionTimer = setTimeout(() => {
        if (prevEl) {
          prevEl.classList.remove("is-leaving");
          prevEl.setAttribute("aria-hidden", "true");
        }
        nextEl.classList.add("is-active");
        nextEl.setAttribute("aria-hidden", "false");
        this.currentView = nextView;
        this._isTransitioning = false;
        this._transitionTimer = null;

        const focusTarget = nextEl.querySelector("button:not(:disabled), select, input");
        if (focusTarget instanceof HTMLElement) {
          focusTarget.focus({ preventScroll: true });
        }
      }, 170);
    }

    /**
     * Smoothly closes the menu and launches an unlocked level.
     * @param {number} [level=1]
     * @param {string} [sectorName]
     */
    launchLevel(level = 1, sectorName = null) {
      const cfg = Nautilus.getLevelConfig(level);
      if (!this.progressStore.isUnlocked(cfg.id)) {
        return;
      }
      if (this._isTransitioning) return;

      this.hideOutcome();
      this._isTransitioning = true;
      this._activeLevel = cfg.id;

      if (this.soundCue) {
        this.soundCue.playLevelLaunch();
        this.soundCue.setMusicState(`level${cfg.id}`);
      }

      if (this.overlay) {
        this.overlay.classList.add("is-hidden");
        this.overlay.setAttribute("aria-hidden", "true");
      }

      const resolvedName = sectorName || cfg.sectorName;

      this._transitionTimer = setTimeout(() => {
        this.isOpen = false;
        this._isTransitioning = false;
        this._transitionTimer = null;

        if (this.appShell) {
          this.appShell.classList.remove("is-in-menu");
        }

        const payload = { level: cfg.id, sectorName: resolvedName };
        this.engine.resume();
        this.engine.scenes.switchTo("planisphere", this.engine.context, payload);

        if (this.onLaunchLevel) {
          this.onLaunchLevel(payload);
        }
      }, 240);
    }

    /**
     * Displays the level completion or pressure-breach modal over the active gameplay canvas.
     * @param {object} info
     * @param {"won" | "failed"} info.type
     * @param {number} info.level
     * @param {number | null} [info.newlyUnlocked]
     * @param {string} [info.reason]
     */
    showOutcome({ type, level, newlyUnlocked = null, reason = "", stats = null }) {
      if (!this.outcomeOverlay) return;
      const cfg = Nautilus.getLevelConfig(level);
      this._activeLevel = cfg.id;

      if (this.outcomeCard) {
        this.outcomeCard.classList.toggle("outcome-card--victory", type === "won" && cfg.id === 5);
      }

      if (type === "won") {
        if (this.outcomeEyebrow) {
          this.outcomeEyebrow.textContent =
            cfg.id === 5
              ? `${cfg.sectorName} // EXPEDITION COMPLETE`
              : cfg.id >= 2 && cfg.id <= 4
                ? `${cfg.sectorName} // FINALE COMPLETE`
                : `${cfg.code} // CALIBRATION COMPLETE`;
        }
        if (this.outcomeTitle) {
          this.outcomeTitle.textContent =
            cfg.id === 5
              ? "THE FINAL PORTAL ACTIVATED"
              : cfg.id === 4
                ? "LEVEL 04 COMPLETED"
                : cfg.id === 3
                  ? "LEVEL 03 COMPLETED"
                  : cfg.id === 2
                    ? "LEVEL 02 COMPLETED"
                    : `${cfg.title} Cleared`;
        }
        if (this.outcomeDesc) {
          if (newlyUnlocked) {
            const nextCfg = Nautilus.getLevelConfig(newlyUnlocked);
            if (cfg.id === 2) {
              this.outcomeDesc.textContent = `All five 3-node constellations aligned and the Crushing Depths portal is open. ${nextCfg.code} – ${nextCfg.title} is now unlocked!`;
            } else if (cfg.id === 3) {
              this.outcomeDesc.textContent = `All seven 4-node trench constellations aligned and the Trench Labyrinth portal is open. ${nextCfg.code} – ${nextCfg.title} is now unlocked!`;
            } else if (cfg.id === 4) {
              this.outcomeDesc.textContent = `All seven 5-node celestial collapse constellations aligned and the Final Portal gateway is open. ${nextCfg.code} – ${nextCfg.title} is now unlocked!`;
            } else {
              this.outcomeDesc.textContent = `${nextCfg.code}: ${nextCfg.title} is now unlocked in Level Selection.`;
            }
          } else if (cfg.id === 5) {
            this.outcomeDesc.textContent =
              "All seven six-node Final Portal challenges conquered! The Nautilus Planisphere expedition is complete and the abyssal sanctuary lies open.";
          } else if (cfg.id === 4) {
            this.outcomeDesc.textContent =
              "Celestial Collapse portal activated and Level 05 – The Final Portal remains unlocked.";
          } else if (cfg.id === 3) {
            this.outcomeDesc.textContent =
              "Trench Labyrinth portal activated and Level 04 – Celestial Collapse remains unlocked.";
          } else if (cfg.id === 2) {
            this.outcomeDesc.textContent =
              "Crushing Depths portal activated and Level 03 – Trench Labyrinth remains unlocked.";
          } else {
            this.outcomeDesc.textContent =
              "Sector calibration verified. Proceed to the next trench or replay for mastery.";
          }
        }
        this._renderOutcomeStats(cfg, stats, cfg.id === 5);
        this._renderOutcomeAchievements(cfg.id === 5);
        if (this.outcomeNextBtn) {
          const hasNext = cfg.id < Nautilus.LEVELS.length && this.progressStore.isUnlocked(cfg.id + 1);
          this.outcomeNextBtn.classList.toggle("is-hidden", !hasNext);
        }
        if (this.outcomeCreditsBtn) {
          this.outcomeCreditsBtn.classList.toggle("is-hidden", cfg.id !== 5);
        }
        if (this.outcomeRetryBtn) {
          const label = this.outcomeRetryBtn.querySelector(".sci-btn__label");
          if (label) {
            label.textContent = cfg.id === 5 ? "Restart Final Challenge" : "Replay Level";
          }
        }
      } else {
        if (this.outcomeEyebrow) {
          this.outcomeEyebrow.textContent = cfg.isSurvivalChallenge
            ? `${cfg.code} // EXTREME SURVIVAL FAILED`
            : `${cfg.code} // CRITICAL PRESSURE`;
        }
        if (this.outcomeTitle) {
          this.outcomeTitle.textContent = cfg.isSurvivalChallenge
            ? "Survival Protocol Failed"
            : "Hull Pressure Overload";
        }
        if (this.outcomeDesc) {
          this.outcomeDesc.textContent =
            reason || "Abyssal pressure exceeded hull limits before all nodes locked.";
        }
        if (cfg.isSurvivalChallenge && stats) {
          this._renderOutcomeStats(cfg, stats, false);
        } else if (this.outcomeStats) {
          this.outcomeStats.classList.add("is-hidden");
          this.outcomeStats.innerHTML = "";
        }
        if (this.outcomeAchievements) {
          this.outcomeAchievements.classList.add("is-hidden");
          this.outcomeAchievements.innerHTML = "";
        }
        if (this.outcomeNextBtn) {
          this.outcomeNextBtn.classList.add("is-hidden");
        }
        if (this.outcomeCreditsBtn) {
          this.outcomeCreditsBtn.classList.add("is-hidden");
        }
        if (this.outcomeRetryBtn) {
          const label = this.outcomeRetryBtn.querySelector(".sci-btn__label");
          if (label) label.textContent = cfg.isSurvivalChallenge ? "Restart Survival" : "Retry Level";
        }
      }

      this.outcomeOverlay.classList.remove("is-hidden");
      this.outcomeOverlay.setAttribute("aria-hidden", "false");
    }

    _renderOutcomeStats(cfg, stats, includeExpeditionTotals = false) {
      if (!this.outcomeStats) return;
      if (!stats) {
        this.outcomeStats.classList.add("is-hidden");
        this.outcomeStats.innerHTML = "";
        return;
      }

      const items = [];
      if (cfg.isSurvivalChallenge && typeof stats.survivalScore === "number") {
        items.push({
          label: includeExpeditionTotals ? "Final Score" : "Survival Score",
          value: Number(stats.survivalScore || 0).toLocaleString(),
        });
      }
      if (includeExpeditionTotals && this.progressStore) {
        const progState = this.progressStore.getState();
        items.push({
          label: "Completed Levels",
          value: `${progState.completedLevels.length} / ${Nautilus.LEVELS.length}`,
        });
        items.push({
          label: "Total Puzzles Cleared",
          value: String(this.progressStore.getTotalPuzzlesCompleted()),
        });
      }
      items.push({
        label: cfg.isSurvivalChallenge ? "Consecutive Clears" : "Puzzles Cleared",
        value: `${stats.constellationsCompleted || 0} / ${stats.totalConstellations || 0}`,
      });
      if (cfg.isSurvivalChallenge && typeof stats.stagesCompleted === "number") {
        items.push({
          label: "Completed Stages",
          value: `${stats.stagesCompleted} / ${stats.totalStages || stats.stagesCompleted}`,
        });
      }
      items.push(
        {
          label: cfg.isSurvivalChallenge ? "Survival Time" : "Clear Time",
          value: `${Number(stats.elapsed || 0).toFixed(1)}s`,
        },
        {
          label: "Max Depth",
          value: `${Math.round(Number(stats.maxDepthMeters || cfg.baseDepthMeters || 420)).toLocaleString()} m`,
        }
      );

      if (cfg.hasPressureGauge) {
        items.push({
          label: "Peak Pressure",
          value: `${Math.round(Number(stats.peakPressure || 0))}%`,
        });
        items.push({
          label: "Surges Survived",
          value: String(Number(stats.surgesSurvived || 0)),
        });
        items.push({
          label: "Vents Used",
          value: String(Number(stats.ventsUsed || 0)),
        });
      }

      this.outcomeStats.innerHTML = items
        .map(
          (item) => `
          <div class="outcome-stat">
            <span class="outcome-stat__label">${item.label}</span>
            <span class="outcome-stat__value">${item.value}</span>
          </div>`
        )
        .join("");
      this.outcomeStats.classList.remove("is-hidden");
    }

    _renderOutcomeAchievements(showAchievements) {
      if (!this.outcomeAchievements) return;
      if (!showAchievements || !this.progressStore) {
        this.outcomeAchievements.classList.add("is-hidden");
        this.outcomeAchievements.innerHTML = "";
        return;
      }

      const list = this.progressStore.getAchievements();
      this.outcomeAchievements.innerHTML = list
        .map(
          (ach) => `
          <span class="achievement-pill ${ach.unlocked ? "" : "is-locked"}">
            ${ach.unlocked ? "★" : "○"} ${ach.title}
          </span>`
        )
        .join("");
      this.outcomeAchievements.classList.remove("is-hidden");
    }

    hideOutcome() {
      if (!this.outcomeOverlay) return;
      this.outcomeOverlay.classList.add("is-hidden");
      this.outcomeOverlay.setAttribute("aria-hidden", "true");
    }

    destroy() {
      if (this._transitionTimer) {
        clearTimeout(this._transitionTimer);
      }
      if (this.overlay) {
        this.overlay.removeEventListener("click", this._onOverlayClick);
        this.overlay.removeEventListener("pointerover", this._onOverlayPointerOver);
      }
      if (this.returnBtn) {
        this.returnBtn.removeEventListener("click", this._onReturnClick);
      }
      if (this.hudMuteBtn) {
        this.hudMuteBtn.removeEventListener("click", this._onMuteClick);
      }
      window.removeEventListener("keydown", this._onKeyDown);
      if (this._unsubscribeSettings) {
        this._unsubscribeSettings();
      }
      if (this._unsubscribeProgress) {
        this._unsubscribeProgress();
      }
    }

    _bindEvents() {
      if (this.overlay) {
        this.overlay.addEventListener("click", this._onOverlayClick);
        this.overlay.addEventListener("pointerover", this._onOverlayPointerOver);
      }
      if (this.returnBtn) {
        this.returnBtn.addEventListener("click", this._onReturnClick);
      }
      if (this.hudMuteBtn) {
        this.hudMuteBtn.addEventListener("click", this._onMuteClick);
      }
      window.addEventListener("keydown", this._onKeyDown);
    }

    _bindProgressControls() {
      if (this.progressStore) {
        this._unsubscribeProgress = this.progressStore.subscribe((progress) => {
          this._renderLevelCards(progress);
        });
      }

      if (this.resetProgressBtn) {
        this.resetProgressBtn.addEventListener("click", () => {
          this.progressStore.reset();
          if (this.soundCue) {
            this.soundCue.playBack();
          }
        });
      }
    }

    _bindOutcomeControls() {
      if (this.outcomeNextBtn) {
        this.outcomeNextBtn.addEventListener("click", () => {
          this.launchLevel(this._activeLevel + 1);
        });
      }
      if (this.outcomeCreditsBtn) {
        this.outcomeCreditsBtn.addEventListener("click", () => {
          this.openMenu("credits");
        });
      }
      if (this.outcomeRetryBtn) {
        this.outcomeRetryBtn.addEventListener("click", () => {
          this.launchLevel(this._activeLevel);
        });
      }
      if (this.outcomeLevelsBtn) {
        this.outcomeLevelsBtn.addEventListener("click", () => {
          this.openMenu("levels");
        });
      }
      if (this.outcomeMenuBtn) {
        this.outcomeMenuBtn.addEventListener("click", () => {
          this.openMenu("home");
        });
      }
    }

    /**
     * Renders all 5 level cards with current locked/unlocked/completed states.
     * @param {{ highestUnlocked: number, completedLevels: number[] }} progress
     */
    _renderLevelCards(progress) {
      if (!this.levelGrid) return;

      if (this.progressSummary) {
        this.progressSummary.textContent = `${progress.highestUnlocked} / ${Nautilus.LEVELS.length} UNLOCKED`;
      }

      this.levelGrid.innerHTML = "";

      for (const lvl of Nautilus.LEVELS) {
        const unlocked = lvl.id <= progress.highestUnlocked;
        const completed = progress.completedLevels.includes(lvl.id);

        const card = document.createElement("button");
        card.type = "button";
        card.className = `level-card ${unlocked ? "is-unlocked" : "is-locked"}`;
        card.style.setProperty("--level-accent", lvl.accent);
        card.style.setProperty("--level-accent-soft", lvl.accentSoft);
        card.setAttribute("data-level", String(lvl.id));

        if (unlocked) {
          card.setAttribute("data-action", "launch-level");
          card.setAttribute("data-sector", lvl.sectorName);
        } else {
          card.disabled = true;
        }

        const badgeClass = completed
          ? "level-card__badge is-cleared"
          : unlocked
            ? "level-card__badge is-ready"
            : "level-card__badge";
        const badgeText = completed ? "CLEARED" : unlocked ? "UNLOCKED" : "LOCKED";

        const pipsHtml = Array.from({ length: 5 }, (_, idx) => {
          const filled = idx < lvl.difficultyRank ? "is-filled" : "";
          return `<span class="difficulty-pip ${filled}"></span>`;
        }).join("");

        const featuresHtml = lvl.features.map((f) => `<li>${f}</li>`).join("");

        const savedStat = progress.levelStats && progress.levelStats[String(lvl.id)];
        const ctaText = unlocked
          ? savedStat && typeof savedStat.bestTimeSec === "number"
            ? `Dive to ${lvl.code} (Best: ${savedStat.bestTimeSec.toFixed(1)}s) \u2192`
            : `Dive to ${lvl.code} \u2192`
          : `Complete Level 0${lvl.id - 1} to Unlock`;

        card.innerHTML = `
          <div class="level-card__top">
            <span class="level-card__code">${lvl.code}</span>
            <span class="${badgeClass}">${badgeText}</span>
          </div>
          <h3 class="level-card__name">${lvl.title}</h3>
          <div class="level-card__difficulty">
            <span>${lvl.difficultyLabel}</span>
            <span class="difficulty-pips" aria-hidden="true">${pipsHtml}</span>
          </div>
          <p class="level-card__desc">${lvl.description}</p>
          <ul class="level-card__features">${featuresHtml}</ul>
          <span class="level-card__cta">${ctaText}</span>
        `;

        this.levelGrid.appendChild(card);
      }
    }

    _bindSettingsControls() {
      const densitySelect = document.getElementById("setting-particles");
      const bioToggle = document.getElementById("setting-bioluminescence");
      const fpsToggle = document.getElementById("setting-fps");
      const muteToggle = document.getElementById("setting-mute");
      const sfxToggle = document.getElementById("setting-sfx");
      const volumeSlider = document.getElementById("setting-volume");
      const volumeLabel = document.getElementById("setting-volume-value");
      const musicSlider = document.getElementById("setting-music-volume");
      const musicLabel = document.getElementById("setting-music-value");
      const sfxSlider = document.getElementById("setting-sfx-volume");
      const sfxLabel = document.getElementById("setting-sfx-value");
      const resetBtn = document.getElementById("setting-reset-btn");

      this._unsubscribeSettings = this.settingsStore.subscribe((settings) => {
        if (densitySelect instanceof HTMLSelectElement) {
          densitySelect.value = settings.particleDensity;
        }
        if (bioToggle instanceof HTMLInputElement) {
          bioToggle.checked = settings.bioluminescence;
        }
        if (fpsToggle instanceof HTMLInputElement) {
          fpsToggle.checked = settings.showFps;
        }
        if (muteToggle instanceof HTMLInputElement) {
          muteToggle.checked = Boolean(settings.muted);
        }
        if (sfxToggle instanceof HTMLInputElement) {
          sfxToggle.checked = settings.soundEffects;
        }
        if (volumeSlider instanceof HTMLInputElement) {
          volumeSlider.value = String(settings.masterVolume);
        }
        if (volumeLabel) {
          volumeLabel.textContent = `${settings.masterVolume}%`;
        }
        if (musicSlider instanceof HTMLInputElement) {
          musicSlider.value = String(settings.musicVolume ?? 55);
        }
        if (musicLabel) {
          musicLabel.textContent = `${settings.musicVolume ?? 55}%`;
        }
        if (sfxSlider instanceof HTMLInputElement) {
          sfxSlider.value = String(settings.sfxVolume ?? 85);
        }
        if (sfxLabel) {
          sfxLabel.textContent = `${settings.sfxVolume ?? 85}%`;
        }
        if (this.hudMuteBtn) {
          const isMuted = Boolean(settings.muted);
          this.hudMuteBtn.textContent = isMuted ? "Audio: Muted" : "Audio: On";
          this.hudMuteBtn.setAttribute("aria-pressed", isMuted ? "true" : "false");
        }
        if (this.appShell) {
          this.appShell.classList.toggle("hide-fps", !settings.showFps);
          this.appShell.classList.toggle("no-bio", !settings.bioluminescence);
        }
      });

      if (densitySelect instanceof HTMLSelectElement) {
        densitySelect.addEventListener("change", () => {
          this.settingsStore.update({ particleDensity: densitySelect.value });
        });
      }
      if (bioToggle instanceof HTMLInputElement) {
        bioToggle.addEventListener("change", () => {
          this.settingsStore.update({ bioluminescence: bioToggle.checked });
        });
      }
      if (fpsToggle instanceof HTMLInputElement) {
        fpsToggle.addEventListener("change", () => {
          this.settingsStore.update({ showFps: fpsToggle.checked });
        });
      }
      if (muteToggle instanceof HTMLInputElement) {
        muteToggle.addEventListener("change", () => {
          this.settingsStore.update({ muted: muteToggle.checked });
        });
      }
      if (sfxToggle instanceof HTMLInputElement) {
        sfxToggle.addEventListener("change", () => {
          this.settingsStore.update({ soundEffects: sfxToggle.checked });
        });
      }
      if (volumeSlider instanceof HTMLInputElement) {
        volumeSlider.addEventListener("input", () => {
          this.settingsStore.update({ masterVolume: Number(volumeSlider.value) });
        });
      }
      if (musicSlider instanceof HTMLInputElement) {
        musicSlider.addEventListener("input", () => {
          this.settingsStore.update({ musicVolume: Number(musicSlider.value) });
        });
      }
      if (sfxSlider instanceof HTMLInputElement) {
        sfxSlider.addEventListener("input", () => {
          this.settingsStore.update({ sfxVolume: Number(sfxSlider.value) });
        });
      }
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          this.settingsStore.reset();
          if (this.soundCue) this.soundCue.playSelect();
        });
      }
    }

    /**
     * @param {MouseEvent} event
     */
    _handleOverlayClick(event) {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const actionEl = target.closest("[data-action]");
      if (!actionEl) return;

      const action = actionEl.getAttribute("data-action");
      switch (action) {
        case "play":
          this.launchLevel(1);
          break;
        case "levels":
          if (this.soundCue) this.soundCue.playSelect();
          this.showView("levels");
          break;
        case "howto":
          if (this.soundCue) this.soundCue.playSelect();
          this.showView("howto");
          break;
        case "settings":
          if (this.soundCue) this.soundCue.playSelect();
          this.showView("settings");
          break;
        case "credits":
          if (this.soundCue) this.soundCue.playSelect();
          this.showView("credits");
          break;
        case "back":
          if (this.soundCue) this.soundCue.playBack();
          this.showView("home");
          break;
        case "launch-level": {
          const levelNum = Number(actionEl.getAttribute("data-level") || "1");
          const sectorName = actionEl.getAttribute("data-sector") || null;
          if (!actionEl.hasAttribute("disabled") && this.progressStore.isUnlocked(levelNum)) {
            this.launchLevel(levelNum, sectorName);
          }
          break;
        }
        default:
          break;
      }
    }

    /**
     * @param {PointerEvent} event
     */
    _handleOverlayPointerOver(event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const btn = target.closest(".sci-btn:not(:disabled), .level-card.is-unlocked");
      if (
        btn &&
        this.soundCue &&
        (!event.relatedTarget ||
          (event.relatedTarget instanceof Node && !btn.contains(event.relatedTarget)))
      ) {
        this.soundCue.playHover();
      }
    }

    /**
     * @param {KeyboardEvent} event
     */
    _handleKeyDown(event) {
      if (event.code !== "Escape") return;

      if (this.isOpen && this.currentView !== "home") {
        event.preventDefault();
        if (this.soundCue) this.soundCue.playBack();
        this.showView("home");
      } else if (!this.isOpen) {
        event.preventDefault();
        this.openMenu("home");
      }
    }

    /**
     * @param {string} activeView
     */
    _syncViewClasses(activeView) {
      for (const [key, el] of Object.entries(this._views)) {
        const isActive = key === activeView;
        el.classList.remove("is-leaving");
        el.classList.toggle("is-active", isActive);
        el.setAttribute("aria-hidden", isActive ? "false" : "true");
      }
      this.currentView = activeView;
    }
  }

  Nautilus.MenuController = MenuController;
})(globalThis);
