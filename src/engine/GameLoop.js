(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * requestAnimationFrame loop with delta clamping and FPS tracking.
   */
  class GameLoop {
    /**
     * @param {object} options
     * @param {(dt: number) => void} options.onFrame
     * @param {(fps: number) => void} [options.onFpsUpdate]
     * @param {number} [options.maxDelta=0.05] Maximum delta time in seconds per frame.
     */
    constructor({ onFrame, onFpsUpdate = null, maxDelta = 0.05 }) {
      this.onFrame = onFrame;
      this.onFpsUpdate = onFpsUpdate;
      this.maxDelta = maxDelta;

      this._rafId = null;
      this._running = false;
      this._lastTimestamp = 0;

      this._fpsAccumulator = 0;
      this._fpsFrames = 0;
      this.fps = 0;

      this._tick = this._tick.bind(this);
    }

    get isRunning() {
      return this._running;
    }

    start() {
      if (this._running) return;
      this._running = true;
      this._lastTimestamp = performance.now();
      this._fpsAccumulator = 0;
      this._fpsFrames = 0;
      this._rafId = requestAnimationFrame(this._tick);
    }

    stop() {
      if (!this._running) return;
      this._running = false;
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    /**
     * @param {number} timestamp
     */
    _tick(timestamp) {
      if (!this._running) return;

      const rawDt = Math.max(0, (timestamp - this._lastTimestamp) / 1000);
      this._lastTimestamp = timestamp;
      const dt = Math.min(rawDt, this.maxDelta);

      this._fpsAccumulator += rawDt;
      this._fpsFrames += 1;
      if (this._fpsAccumulator >= 0.5) {
        this.fps = Math.round(this._fpsFrames / this._fpsAccumulator);
        this._fpsAccumulator = 0;
        this._fpsFrames = 0;
        if (this.onFpsUpdate) {
          this.onFpsUpdate(this.fps);
        }
      }

      this.onFrame(dt);

      if (this._running) {
        this._rafId = requestAnimationFrame(this._tick);
      }
    }
  }

  Nautilus.GameLoop = GameLoop;
})(globalThis);
