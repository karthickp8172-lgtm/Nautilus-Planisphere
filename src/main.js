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
    const surgeAlertEl = document.getElementById("hud-surge-alert");
    const ventBtnEl = document.getElementById("hud-vent-btn");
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
        pressureState,
        surgePhase,
        surgeTimer,
        canVent,
        ventCooldown,
        stabilizePulse,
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
            const stateLabel = (pressureState || "safe").toUpperCase();
            pressureEl.textContent = `Pressure: ${pct}% [${stateLabel}]`;
            pressureEl.classList.toggle("is-safe", pressureState === "safe");
            pressureEl.classList.toggle("is-warning", pressureState === "warning");
            pressureEl.classList.toggle("is-critical", pressureState === "critical");
            pressureEl.classList.toggle("is-stabilized", stabilizePulse > 0.15);
          }
        }
        if (surgeAlertEl) {
          const showSurge =
            hasPressureGauge &&
            (surgePhase === "warning" || surgePhase === "active" || surgePhase === "relief");
          surgeAlertEl.classList.toggle("is-hidden", !showSurge);
          surgeAlertEl.classList.toggle("is-active", surgePhase === "active");
          surgeAlertEl.classList.toggle("is-relief", surgePhase === "relief");
          if (surgePhase === "warning") {
            surgeAlertEl.textContent = `SURGE IN ${surgeTimer.toFixed(1)}s`;
          } else if (surgePhase === "active") {
            surgeAlertEl.textContent = "PRESSURE SURGE!";
          } else if (surgePhase === "relief") {
            surgeAlertEl.textContent = "STABILIZING";
          }
        }
        if (ventBtnEl instanceof HTMLButtonElement) {
          ventBtnEl.classList.toggle("is-hidden", !hasPressureGauge);
          if (hasPressureGauge) {
            ventBtnEl.disabled = !canVent;
            ventBtnEl.textContent =
              ventCooldown > 0.1 ? `Vent (${Math.ceil(ventCooldown)}s)` : "Vent [V]";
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

    if (ventBtnEl) {
      ventBtnEl.addEventListener("click", () => {
        planisphereScene.triggerEmergencyVent();
      });
    }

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
