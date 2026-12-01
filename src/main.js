(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Could not find #game-canvas element.");
    }

    const fpsEl = document.getElementById("hud-fps");
    const statusEl = document.getElementById("hud-status");
    const levelEl = document.getElementById("hud-level");
    const coordsEl = document.getElementById("hud-coords");
    const zoomEl = document.getElementById("hud-zoom");

    const settingsStore = new Nautilus.SettingsStore();
    const soundCue = new Nautilus.SoundCue(settingsStore);

    const engine = new Nautilus.Engine({
      canvas,
      onTelemetry: ({ fps, paused }) => {
        if (fpsEl) {
          fpsEl.textContent = `FPS: ${fps}`;
        }
        if (statusEl) {
          statusEl.textContent = paused ? "Paused" : "Engine Active";
        }
      },
    });

    const menuBackdropScene = new Nautilus.MenuBackdropScene({
      settingsStore,
    });

    const planisphereScene = new Nautilus.PlanisphereScene({
      settingsStore,
      onMetrics: ({ bearingDeg, zoom }) => {
        if (coordsEl) {
          coordsEl.textContent = `Bearing: ${bearingDeg.toFixed(1)}°`;
        }
        if (zoomEl) {
          zoomEl.textContent = `Zoom: ${zoom.toFixed(2)}×`;
        }
      },
    });

    engine.registerScene("menu", menuBackdropScene);
    engine.registerScene("planisphere", planisphereScene);
    engine.start("menu");

    const menuController = new Nautilus.MenuController({
      engine,
      settingsStore,
      soundCue,
      onLaunchLevel: ({ sectorName }) => {
        if (levelEl) {
          levelEl.textContent = sectorName;
        }
      },
    });

    // Expose engine & menu controller for debugging and verification
    Nautilus.activeEngine = engine;
    Nautilus.settingsStore = settingsStore;
    Nautilus.menuController = menuController;

    window.addEventListener("beforeunload", () => {
      menuController.destroy();
      engine.destroy();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(globalThis);
