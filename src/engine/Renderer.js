(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * HiDPI-aware HTML5 2D Canvas renderer and viewport manager.
   */
  class Renderer {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{ maxDpr?: number }} [options]
     */
    constructor(canvas, { maxDpr = 2 } = {}) {
      this.canvas = canvas;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        throw new Error("Unable to acquire 2D rendering context.");
      }
      this.ctx = ctx;
      this.maxDpr = maxDpr;

      this.viewport = {
        width: 0,
        height: 0,
        centerX: 0,
        centerY: 0,
        dpr: 1,
      };

      this._onResize = this.resize.bind(this);
      this._resizeObserver = null;

      if (typeof ResizeObserver !== "undefined") {
        this._resizeObserver = new ResizeObserver(this._onResize);
        this._resizeObserver.observe(this.canvas);
      } else {
        window.addEventListener("resize", this._onResize);
      }

      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);

      const pixelWidth = Math.floor(width * dpr);
      const pixelHeight = Math.floor(height * dpr);

      if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
      }

      this.viewport.width = width;
      this.viewport.height = height;
      this.viewport.centerX = width * 0.5;
      this.viewport.centerY = height * 0.5;
      this.viewport.dpr = dpr;
    }

    /**
     * Resets transform to CSS pixel coordinates scaled by DPR and clears the canvas.
     * @param {string} [clearColor="#050b14"]
     */
    beginFrame(clearColor = "#050b14") {
      const { ctx, viewport } = this;
      ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
      ctx.fillStyle = clearColor;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    destroy() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      } else {
        window.removeEventListener("resize", this._onResize);
      }
    }
  }

  Nautilus.Renderer = Renderer;
})(globalThis);
