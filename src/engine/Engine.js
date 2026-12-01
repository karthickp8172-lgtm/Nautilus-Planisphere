import { GameLoop } from "./GameLoop.js";
import { InputManager } from "./InputManager.js";
import { Renderer } from "./Renderer.js";
import { SceneManager } from "./SceneManager.js";

/**
 * Core Nautilus Planisphere game engine orchestrating rendering, input, scenes, and loop.
 */
export class Engine {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {(telemetry: { fps: number, paused: boolean, scene: string | null }) => void} [options.onTelemetry]
   */
  constructor({ canvas, onTelemetry = null }) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Engine requires a valid HTMLCanvasElement.");
    }

    this.canvas = canvas;
    this.onTelemetry = onTelemetry;

    this.renderer = new Renderer(canvas);
    this.input = new InputManager(canvas);
    this.scenes = new SceneManager();

    this.isPaused = false;
    this.state = {
      elapsedTime: 0,
    };

    this.loop = new GameLoop({
      onFrame: (dt) => this._step(dt),
      onFpsUpdate: () => this._emitTelemetry(),
    });
  }

  /**
   * Shared context passed into scene hooks.
   */
  get context() {
    return {
      engine: this,
      renderer: this.renderer,
      viewport: this.renderer.viewport,
      input: this.input,
      scenes: this.scenes,
      state: this.state,
    };
  }

  /**
   * @param {string} name
   * @param {object} scene
   */
  registerScene(name, scene) {
    this.scenes.register(name, scene);
    return this;
  }

  /**
   * @param {string} initialScene
   * @param {unknown} [payload]
   */
  start(initialScene, payload = null) {
    this.isPaused = false;
    this.scenes.switchTo(initialScene, this.context, payload);
    this.loop.start();
    this._emitTelemetry();
  }

  pause() {
    if (this.isPaused) return;
    this.isPaused = true;
    this._emitTelemetry();
  }

  resume() {
    if (!this.isPaused) return;
    this.isPaused = false;
    this._emitTelemetry();
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    this._emitTelemetry();
    return this.isPaused;
  }

  destroy() {
    this.loop.stop();
    this.input.destroy();
    this.renderer.destroy();
  }

  /**
   * Executes one frame: global controls, scene update (if unpaused), input reset, and render.
   * @param {number} dt
   */
  _step(dt) {
    if (this.input.wasKeyPressed("Space")) {
      this.togglePause();
    }

    if (!this.isPaused) {
      this.state.elapsedTime += dt;
      this.scenes.update(dt, this.context);
    }

    this.input.endFrame();

    this.renderer.beginFrame("#050b14");
    this.scenes.render(this.renderer, this.context);
  }

  _emitTelemetry() {
    if (this.onTelemetry) {
      this.onTelemetry({
        fps: this.loop.fps,
        paused: this.isPaused,
        scene: this.scenes.activeName,
      });
    }
  }
}
