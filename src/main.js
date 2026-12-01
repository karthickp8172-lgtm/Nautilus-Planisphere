import { Engine } from "./engine/Engine.js";
import { PlanisphereScene } from "./scenes/PlanisphereScene.js";

function bootstrap() {
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("Could not find #game-canvas element.");
  }

  const fpsEl = document.getElementById("hud-fps");
  const statusEl = document.getElementById("hud-status");
  const coordsEl = document.getElementById("hud-coords");
  const zoomEl = document.getElementById("hud-zoom");

  const engine = new Engine({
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

  const planisphereScene = new PlanisphereScene({
    onMetrics: ({ bearingDeg, zoom }) => {
      if (coordsEl) {
        coordsEl.textContent = `Bearing: ${bearingDeg.toFixed(1)}°`;
      }
      if (zoomEl) {
        zoomEl.textContent = `Zoom: ${zoom.toFixed(2)}×`;
      }
    },
  });

  engine.registerScene("planisphere", planisphereScene);
  engine.start("planisphere");

  window.addEventListener("beforeunload", () => {
    engine.destroy();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
