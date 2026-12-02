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
    const difficultyEl = document.getElementById("hud-difficulty");
    const puzzleEl = document.getElementById("hud-puzzle");
    const objectiveEl = document.getElementById("hud-objective");
    const stagesEl = document.getElementById("hud-stages");
    const survivalScoreEl = document.getElementById("hud-survival-score");
    const timerEl = document.getElementById("hud-timer");
    const challengeStatusEl = document.getElementById("hud-challenge-status");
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

    let menuController = null;
    let planisphereScene = null;

    const engine = new Nautilus.Engine({
      canvas,
      onTelemetry: ({ fps, paused, scene }) => {
        if (fpsEl) {
          fpsEl.textContent = `FPS: ${fps}`;
        }
        if (statusEl) {
          if (scene === "planisphere" && planisphereScene && planisphereScene.outcome === "won") {
            statusEl.textContent = "Level Completed";
          } else if (
            scene === "planisphere" &&
            planisphereScene &&
            planisphereScene.outcome === "failed"
          ) {
            statusEl.textContent = "Hull Breach";
          } else {
            statusEl.textContent = paused ? "Paused" : "Engine Active";
          }
        }
      },
    });

    const menuBackdropScene = new Nautilus.MenuBackdropScene({
      settingsStore,
    });

    planisphereScene = new Nautilus.PlanisphereScene({
      settingsStore,
      soundCue,
      onMetrics: ({
        bearingDeg,
        zoom,
        difficultyLabel,
        survivalDifficultyLabel,
        isSurvivalChallenge,
        survivalScore,
        consecutivePuzzles,
        survivalTimeRemaining,
        puzzleNumber,
        stageIndex,
        stageCount,
        totalStagesCompleted,
        totalStageCount,
        challengeStatus,
        constellationsCompleted,
        totalConstellations,
        constellationName,
        alignmentPct,
        inAlignmentZone,
        pressure,
        pressureState,
        surgePhase,
        surgeTimer,
        disturbancePhase,
        disturbanceTimer,
        eclipsePhase,
        eclipseTimer,
        canVent,
        ventCooldown,
        stabilizePulse,
        hasPressureGauge,
        depthMeters,
        portalActive,
        portalCharge,
        levelCompleted,
        levelFailed,
      }) => {
        if (coordsEl) {
          coordsEl.textContent = `Bearing: ${bearingDeg.toFixed(1)}°`;
        }
        if (zoomEl) {
          zoomEl.textContent = `Zoom: ${zoom.toFixed(2)}×`;
        }
        if (difficultyEl && difficultyLabel) {
          const upper = (isSurvivalChallenge && survivalDifficultyLabel
            ? survivalDifficultyLabel
            : difficultyLabel
          ).toUpperCase();
          difficultyEl.textContent = upper;
          difficultyEl.className = `hud-difficulty is-${difficultyLabel.toLowerCase()}`;
        }
        if (puzzleEl) {
          const stageSuffix = stageCount > 1 ? ` (S${stageIndex}/${stageCount})` : "";
          const labelPrefix = isSurvivalChallenge ? "Challenge" : "Puzzle";
          puzzleEl.textContent = levelCompleted
            ? "Portal: 100%"
            : portalActive
              ? `Portal: ${Math.round(portalCharge * 100)}%`
              : `${labelPrefix}: ${puzzleNumber}/${totalConstellations}${stageSuffix}`;
        }
        if (objectiveEl) {
          objectiveEl.textContent = isSurvivalChallenge
            ? `Streak: ${consecutivePuzzles || 0}/${totalConstellations}`
            : `Cleared: ${constellationsCompleted}/${totalConstellations}`;
        }
        if (stagesEl) {
          stagesEl.classList.toggle("is-hidden", !isSurvivalChallenge);
          if (isSurvivalChallenge) {
            stagesEl.textContent = `Stages: ${totalStagesCompleted || 0}/${totalStageCount || 0}`;
          }
        }
        if (survivalScoreEl) {
          survivalScoreEl.classList.toggle("is-hidden", !isSurvivalChallenge);
          if (isSurvivalChallenge) {
            survivalScoreEl.textContent = `Score: ${Math.round(survivalScore || 0).toLocaleString()}`;
          }
        }
        if (timerEl) {
          const showTimer = Boolean(isSurvivalChallenge && typeof survivalTimeRemaining === "number");
          timerEl.classList.toggle("is-hidden", !showTimer);
          if (showTimer) {
            const secs = Math.max(0, Math.ceil(survivalTimeRemaining));
            timerEl.textContent = `Time: ${secs}s`;
            timerEl.classList.toggle("is-low-time", secs <= 25 && !portalActive && !levelCompleted);
          }
        }
        if (challengeStatusEl) {
          challengeStatusEl.classList.toggle("is-hidden", !isSurvivalChallenge);
          if (isSurvivalChallenge) {
            challengeStatusEl.textContent = `Status: ${challengeStatus || "Aligning"}`;
          }
        }
        if (alignEl) {
          if (levelCompleted) {
            alignEl.textContent = "Level Cleared!";
          } else if (portalActive) {
            alignEl.textContent = "Portal Active";
          } else if (constellationName) {
            alignEl.textContent = `${constellationName}: ${alignmentPct}%`;
          } else {
            alignEl.textContent = `Match: ${alignmentPct}%`;
          }
          alignEl.classList.toggle("is-locked-zone", Boolean(inAlignmentZone || portalActive || levelCompleted));
        }
        if (statusEl && (levelCompleted || levelFailed)) {
          statusEl.textContent = levelCompleted ? "Level Completed" : "Hull Breach";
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
            pressureEl.classList.toggle("is-elevated", pressureState === "elevated");
            pressureEl.classList.toggle("is-warning", pressureState === "warning");
            pressureEl.classList.toggle("is-critical", pressureState === "critical");
            pressureEl.classList.toggle("is-stabilized", stabilizePulse > 0.15);
          }
        }
        if (surgeAlertEl) {
          const inSurgeState =
            surgePhase === "warning" || surgePhase === "active" || surgePhase === "relief";
          const inDisturbState =
            !inSurgeState && (disturbancePhase === "warning" || disturbancePhase === "active");
          const inEclipseState =
            !inSurgeState &&
            !inDisturbState &&
            (eclipsePhase === "warning" || eclipsePhase === "active");
          const showAlert = hasPressureGauge && (inSurgeState || inDisturbState || inEclipseState);

          surgeAlertEl.classList.toggle("is-hidden", !showAlert);
          surgeAlertEl.classList.toggle("is-active", surgePhase === "active");
          surgeAlertEl.classList.toggle("is-relief", surgePhase === "relief");
          surgeAlertEl.classList.toggle("is-disturbance", inDisturbState);
          surgeAlertEl.classList.toggle("is-eclipse", inEclipseState);

          if (surgePhase === "warning") {
            surgeAlertEl.textContent = `SURGE IN ${surgeTimer.toFixed(1)}s`;
          } else if (surgePhase === "active") {
            surgeAlertEl.textContent = "PRESSURE SURGE!";
          } else if (surgePhase === "relief") {
            surgeAlertEl.textContent = "STABILIZING";
          } else if (disturbancePhase === "warning") {
            surgeAlertEl.textContent = `TREMOR IN ${disturbanceTimer.toFixed(1)}s`;
          } else if (disturbancePhase === "active") {
            surgeAlertEl.textContent = "ABYSSAL CURRENT";
          } else if (eclipsePhase === "warning") {
            surgeAlertEl.textContent = `ECLIPSE IN ${eclipseTimer.toFixed(1)}s`;
          } else if (eclipsePhase === "active") {
            surgeAlertEl.textContent = "STARLIGHT ECLIPSE";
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
      onLevelComplete: (stats) => {
        const { newlyUnlocked } = progressStore.completeLevel(stats.level, stats);
        if (menuController) {
          menuController.showOutcome({
            type: "won",
            level: stats.level,
            newlyUnlocked,
            stats,
          });
        }
      },
      onLevelFailed: ({ level, reason, stats }) => {
        if (menuController) {
          menuController.showOutcome({
            type: "failed",
            level,
            reason,
            stats,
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
    soundCue.setMusicState("menu");

    const loadingScreen = document.getElementById("loading-screen");
    if (loadingScreen) {
      requestAnimationFrame(() => {
        loadingScreen.classList.add("is-done");
      });
    }

    menuController = new Nautilus.MenuController({
      engine,
      settingsStore,
      progressStore,
      soundCue,
      onLaunchLevel: ({ sectorName }) => {
        if (levelEl) {
          levelEl.textContent = sectorName;
        }
        if (statusEl) {
          statusEl.textContent = "Engine Active";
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
      planisphereScene.destroy();
      menuBackdropScene.destroy();
      soundCue.destroy();
      engine.destroy();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(globalThis);
