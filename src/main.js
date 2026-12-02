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
    const puzzleEl = document.getElementById("hud-puzzle");
    const objectiveEl = document.getElementById("hud-objective");
    const alignEl = document.getElementById("hud-align");
    const depthEl = document.getElementById("hud-depth");
    const pressureEl = document.getElementById("hud-pressure");
    const coordsEl = document.getElementById("hud-coords");
    const zoomEl = document.getElementById("hud-zoom");

    const settingsStore = new Nautilus.SettingsStore();
    const progressStore = new Nautilus.ProgressStore();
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

    let menuController = null;

    const planisphereScene = new Nautilus.PlanisphereScene({
      settingsStore,
      soundCue,
      onMetrics: ({
        bearingDeg,
        zoom,
        puzzleNumber,
        constellationsCompleted,
        totalConstellations,
        constellationName,
        alignmentPct,
        inAlignmentZone,
        pressure,
        hasPressureGauge,
        depthMeters,
        portalActive,
        portalCharge,
      }) => {
        if (coordsEl) {
          coordsEl.textContent = `Bearing: ${bearingDeg.toFixed(1)}°`;
        }
        if (zoomEl) {
          zoomEl.textContent = `Zoom: ${zoom.toFixed(2)}×`;
        }
        if (puzzleEl) {
          puzzleEl.textContent = portalActive
            ? `Portal: ${Math.round(portalCharge * 100)}%`
            : `Puzzle: ${puzzleNumber}/${totalConstellations}`;
        }
        if (objectiveEl) {
          objectiveEl.textContent = `Cleared: ${constellationsCompleted}/${totalConstellations}`;
        }
        if (alignEl) {
          if (portalActive) {
            alignEl.textContent = "Portal Active";
          } else if (constellationName) {
            alignEl.textContent = `${constellationName}: ${alignmentPct}%`;
          } else {
            alignEl.textContent = `Match: ${alignmentPct}%`;
          }
          alignEl.classList.toggle("is-locked-zone", Boolean(inAlignmentZone || portalActive));
        }
        if (depthEl) {
          depthEl.textContent = `Depth: ${Math.round(depthMeters).toLocaleString()} m`;
        }
        if (pressureEl) {
          pressureEl.classList.toggle("is-hidden", !hasPressureGauge);
          if (hasPressureGauge) {
            const pct = Math.round(pressure);
            pressureEl.textContent = `Pressure: ${pct}%`;
            pressureEl.classList.toggle("is-warning", pct >= 50 && pct < 80);
            pressureEl.classList.toggle("is-critical", pct >= 80);
          }
        }
      },
      onLevelComplete: ({ level }) => {
        const { newlyUnlocked } = progressStore.completeLevel(level);
        if (menuController) {
          menuController.showOutcome({
            type: "won",
            level,
            newlyUnlocked,
          });
        }
      },
      onLevelFailed: ({ level, reason }) => {
        if (menuController) {
          menuController.showOutcome({
            type: "failed",
            level,
            reason,
          });
        }
      },
    });

    engine.registerScene("menu", menuBackdropScene);
    engine.registerScene("planisphere", planisphereScene);
    engine.start("menu");

    menuController = new Nautilus.MenuController({
      engine,
      settingsStore,
      progressStore,
      soundCue,
      onLaunchLevel: ({ sectorName }) => {
        if (levelEl) {
          levelEl.textContent = sectorName;
        }
      },
    });

    // Expose engine, stores, and menu controller for debugging and verification
    Nautilus.activeEngine = engine;
    Nautilus.settingsStore = settingsStore;
    Nautilus.progressStore = progressStore;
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
