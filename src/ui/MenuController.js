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
   * Controls the sci-fi Main Menu overlay, sub-screens, transitions,
   * settings bindings, and Level 1 launch flow.
   */
  class MenuController {
    /**
     * @param {object} options
     * @param {import("../engine/Engine.js").Engine} options.engine
     * @param {import("../state/SettingsStore.js").SettingsStore} options.settingsStore
     * @param {import("../state/SettingsStore.js").SoundCue} [options.soundCue]
     * @param {(payload: { level: number, sectorName: string }) => void} [options.onLaunchLevel]
     * @param {() => void} [options.onReturnMenu]
     */
    constructor({
      engine,
      settingsStore,
      soundCue = null,
      onLaunchLevel = null,
      onReturnMenu = null,
    }) {
      this.engine = engine;
      this.settingsStore = settingsStore;
      this.soundCue = soundCue;
      this.onLaunchLevel = onLaunchLevel;
      this.onReturnMenu = onReturnMenu;

      this.appShell = document.getElementById("app");
      this.overlay = document.getElementById("menu-overlay");
      this.returnBtn = document.getElementById("hud-menu-btn");

      this.currentView = "home";
      this.isOpen = true;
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

      this._bindEvents();
      this._bindSettingsControls();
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

        const focusTarget = nextEl.querySelector("button, select, input");
        if (focusTarget instanceof HTMLElement) {
          focusTarget.focus({ preventScroll: true });
        }
      }, 170);
    }

    /**
     * Smoothly closes the menu and launches Level 1 (or specified unlocked level).
     * @param {number} [level=1]
     * @param {string} [sectorName="Sector 01 — Abyssal Gate"]
     */
    launchLevel(level = 1, sectorName = "Sector 01 — Abyssal Gate") {
      if (this._isTransitioning) return;
      this._isTransitioning = true;

      if (this.soundCue) {
        this.soundCue.playSelect();
      }

      if (this.overlay) {
        this.overlay.classList.add("is-hidden");
        this.overlay.setAttribute("aria-hidden", "true");
      }

      this._transitionTimer = setTimeout(() => {
        this.isOpen = false;
        this._isTransitioning = false;
        this._transitionTimer = null;

        if (this.appShell) {
          this.appShell.classList.remove("is-in-menu");
        }

        const payload = { level, sectorName };
        this.engine.resume();
        this.engine.scenes.switchTo("planisphere", this.engine.context, payload);

        if (this.onLaunchLevel) {
          this.onLaunchLevel(payload);
        }
      }, 280);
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
      window.removeEventListener("keydown", this._onKeyDown);
      if (this._unsubscribeSettings) {
        this._unsubscribeSettings();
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
      window.addEventListener("keydown", this._onKeyDown);
    }

    _bindSettingsControls() {
      const densitySelect = document.getElementById("setting-particles");
      const bioToggle = document.getElementById("setting-bioluminescence");
      const fpsToggle = document.getElementById("setting-fps");
      const sfxToggle = document.getElementById("setting-sfx");
      const volumeSlider = document.getElementById("setting-volume");
      const volumeLabel = document.getElementById("setting-volume-value");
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
        if (sfxToggle instanceof HTMLInputElement) {
          sfxToggle.checked = settings.soundEffects;
        }
        if (volumeSlider instanceof HTMLInputElement) {
          volumeSlider.value = String(settings.masterVolume);
        }
        if (volumeLabel) {
          volumeLabel.textContent = `${settings.masterVolume}%`;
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
          this.launchLevel(1, "Sector 01 — Abyssal Gate");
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
          const sectorName =
            actionEl.getAttribute("data-sector") || `Sector 0${levelNum}`;
          if (!actionEl.hasAttribute("disabled")) {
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
