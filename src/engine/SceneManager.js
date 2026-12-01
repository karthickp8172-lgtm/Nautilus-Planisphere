(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * Manages named scenes and their lifecycle transitions.
   */
  class SceneManager {
    constructor() {
      this._scenes = new Map();
      this._activeScene = null;
      this._activeName = null;
    }

    get activeScene() {
      return this._activeScene;
    }

    get activeName() {
      return this._activeName;
    }

    /**
     * @param {string} name
     * @param {object} scene
     */
    register(name, scene) {
      this._scenes.set(name, scene);
    }

    /**
     * @param {string} name
     * @param {object} context
     * @param {unknown} [payload]
     */
    switchTo(name, context, payload = null) {
      const nextScene = this._scenes.get(name);
      if (!nextScene) {
        throw new Error(`Scene "${name}" is not registered.`);
      }

      if (this._activeScene && typeof this._activeScene.onExit === "function") {
        this._activeScene.onExit(context);
      }

      this._activeScene = nextScene;
      this._activeName = name;

      if (typeof this._activeScene.onEnter === "function") {
        this._activeScene.onEnter(context, payload);
      }
    }

    /**
     * @param {number} dt
     * @param {object} context
     */
    update(dt, context) {
      if (this._activeScene && typeof this._activeScene.update === "function") {
        this._activeScene.update(dt, context);
      }
    }

    /**
     * @param {object} renderer
     * @param {object} context
     */
    render(renderer, context) {
      if (this._activeScene && typeof this._activeScene.render === "function") {
        this._activeScene.render(renderer, context);
      }
    }
  }

  Nautilus.SceneManager = SceneManager;
})(globalThis);
