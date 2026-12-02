(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * Unified keyboard, pointer, and wheel input manager scoped to a canvas element.
   */
  class InputManager {
    /**
     * @param {HTMLCanvasElement} canvas
     */
    constructor(canvas) {
      this.canvas = canvas;

      this._keysDown = new Set();
      this._keysJustPressed = new Set();
      this._keysJustReleased = new Set();

      this.pointer = {
        x: 0,
        y: 0,
        dx: 0,
        dy: 0,
        isDown: false,
        justPressed: false,
        justReleased: false,
        hasMoved: false,
        wheelDelta: 0,
      };

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onWheel = this._handleWheel.bind(this);
      this._onBlur = this._handleBlur.bind(this);

      this._attach();
    }

    _attach() {
      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onBlur);

      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      window.addEventListener("pointermove", this._onPointerMove);
      window.addEventListener("pointerup", this._onPointerUp);
      window.addEventListener("pointercancel", this._onPointerUp);
      this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    }

    destroy() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);

      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      window.removeEventListener("pointermove", this._onPointerMove);
      window.removeEventListener("pointerup", this._onPointerUp);
      window.removeEventListener("pointercancel", this._onPointerUp);
      this.canvas.removeEventListener("wheel", this._onWheel);
    }

    /**
     * @param {string} code
     */
    isKeyDown(code) {
      return this._keysDown.has(code);
    }

    /**
     * @param {string} code
     */
    wasKeyPressed(code) {
      return this._keysJustPressed.has(code);
    }

    /**
     * @param {string} code
     */
    wasKeyReleased(code) {
      return this._keysJustReleased.has(code);
    }

    /**
     * Clears per-frame transient input state. Call at the end of each frame.
     */
    endFrame() {
      this._keysJustPressed.clear();
      this._keysJustReleased.clear();
      this.pointer.dx = 0;
      this.pointer.dy = 0;
      this.pointer.justPressed = false;
      this.pointer.justReleased = false;
      this.pointer.wheelDelta = 0;
    }

    /**
     * @param {KeyboardEvent} event
     */
    _handleKeyDown(event) {
      const target = event.target;
      const inFormControl =
        target instanceof Element &&
        /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(target.tagName);
      const inMenuUi =
        target instanceof Element &&
        Boolean(target.closest("#menu-overlay:not(.is-hidden), #game-outcome-overlay:not(.is-hidden)"));

      if (
        !inFormControl &&
        !inMenuUi &&
        ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)
      ) {
        event.preventDefault();
      }
      if (!this._keysDown.has(event.code)) {
        this._keysJustPressed.add(event.code);
      }
      this._keysDown.add(event.code);
    }

    /**
     * @param {KeyboardEvent} event
     */
    _handleKeyUp(event) {
      this._keysDown.delete(event.code);
      this._keysJustReleased.add(event.code);
    }

    /**
     * @param {PointerEvent} event
     */
    _updatePointerCoords(event) {
      const rect = this.canvas.getBoundingClientRect();
      const nextX = event.clientX - rect.left;
      const nextY = event.clientY - rect.top;

      if (this.pointer.hasMoved) {
        this.pointer.dx += nextX - this.pointer.x;
        this.pointer.dy += nextY - this.pointer.y;
      }

      this.pointer.x = nextX;
      this.pointer.y = nextY;
      this.pointer.hasMoved = true;
    }

    /**
     * @param {PointerEvent} event
     */
    _handlePointerDown(event) {
      this._updatePointerCoords(event);
      if (!this.pointer.isDown) {
        this.pointer.justPressed = true;
      }
      this.pointer.isDown = true;
    }

    /**
     * @param {PointerEvent} event
     */
    _handlePointerMove(event) {
      this._updatePointerCoords(event);
    }

    /**
     * @param {PointerEvent} event
     */
    _handlePointerUp(event) {
      this._updatePointerCoords(event);
      if (this.pointer.isDown) {
        this.pointer.justReleased = true;
      }
      this.pointer.isDown = false;
    }

    /**
     * @param {WheelEvent} event
     */
    _handleWheel(event) {
      event.preventDefault();
      this.pointer.wheelDelta += event.deltaY;
    }

    _handleBlur() {
      this._keysDown.clear();
      this._keysJustPressed.clear();
      this._keysJustReleased.clear();
      this.pointer.isDown = false;
    }
  }

  Nautilus.InputManager = InputManager;
})(globalThis);
