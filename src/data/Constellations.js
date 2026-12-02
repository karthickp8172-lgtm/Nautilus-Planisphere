(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});
  const DEG = Math.PI / 180;

  /**
   * Unique celestial constellation patterns organized by level (1–5).
   * Each star uses polar coordinates relative to the planisphere center:
   * - angle: target celestial angle in radians
   * - ringFrac: radial fraction of baseRadius (0.28..0.84)
   * - edges: pairs of star indices forming the constellation diagram
   */
  const LEVEL_CONSTELLATIONS = Object.freeze({
    1: [
      {
        id: "abyssal-dyad",
        name: "Abyssal Dyad",
        subtitle: "2-Star Alignment",
        initialOffset: 78 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.54 },
          { glyph: "β", angle: 90 * DEG, ringFrac: 0.54 },
        ],
        edges: [[0, 1]],
      },
      {
        id: "nautilus-triad",
        name: "Nautilus Triad",
        subtitle: "3-Star Triangle",
        initialOffset: -108 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.64 },
          { glyph: "β", angle: 30 * DEG, ringFrac: 0.52 },
          { glyph: "γ", angle: 150 * DEG, ringFrac: 0.52 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
    ],
    2: [
      {
        id: "abyssal-delta",
        name: "Abyssal Delta",
        subtitle: "3-Node Trench Chevron",
        initialOffset: 108 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.74 },
          { glyph: "β", angle: 28 * DEG, ringFrac: 0.54 },
          { glyph: "γ", angle: 152 * DEG, ringFrac: 0.54 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
      {
        id: "crushing-trench-arc",
        name: "Crushing Trench Arc",
        subtitle: "3-Node Deep Span",
        initialOffset: -124 * DEG,
        stars: [
          { glyph: "α", angle: -130 * DEG, ringFrac: 0.72 },
          { glyph: "β", angle: -40 * DEG, ringFrac: 0.44 },
          { glyph: "γ", angle: 65 * DEG, ringFrac: 0.72 },
        ],
        edges: [
          [0, 1],
          [1, 2],
        ],
      },
      {
        id: "bathyal-beacon",
        name: "Bathyal Beacon",
        subtitle: "3-Node Depth Triad",
        initialOffset: 148 * DEG,
        surgeOnEnter: true,
        stars: [
          { glyph: "α", angle: -65 * DEG, ringFrac: 0.44 },
          { glyph: "β", angle: 55 * DEG, ringFrac: 0.74 },
          { glyph: "γ", angle: 175 * DEG, ringFrac: 0.74 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
      {
        id: "pressure-prism",
        name: "Pressure Prism",
        subtitle: "3-Node Multi-Ring Span",
        initialOffset: -158 * DEG,
        stars: [
          { glyph: "α", angle: -155 * DEG, ringFrac: 0.8 },
          { glyph: "β", angle: -25 * DEG, ringFrac: 0.42 },
          { glyph: "γ", angle: 105 * DEG, ringFrac: 0.64 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
      {
        id: "crushing-apex",
        name: "Crushing Apex",
        subtitle: "3-Node Finale Triad",
        initialOffset: 170 * DEG,
        surgeOnEnter: true,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: 18 * DEG, ringFrac: 0.44 },
          { glyph: "γ", angle: 146 * DEG, ringFrac: 0.68 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 0],
        ],
      },
    ],
    3: [
      {
        id: "trench-diamond",
        name: "Trench Diamond",
        subtitle: "4-Node Labyrinth Prism",
        initialOffset: 112 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.78 },
          { glyph: "β", angle: 0 * DEG, ringFrac: 0.46 },
          { glyph: "γ", angle: 90 * DEG, ringFrac: 0.78 },
          { glyph: "δ", angle: 180 * DEG, ringFrac: 0.46 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [1, 3],
        ],
      },
      {
        id: "labyrinth-hourglass",
        name: "Labyrinth Hourglass",
        subtitle: "4-Node Crossed Frame",
        initialOffset: -138 * DEG,
        stars: [
          { glyph: "α", angle: -125 * DEG, ringFrac: 0.76 },
          { glyph: "β", angle: -55 * DEG, ringFrac: 0.76 },
          { glyph: "γ", angle: 55 * DEG, ringFrac: 0.56 },
          { glyph: "δ", angle: 125 * DEG, ringFrac: 0.56 },
        ],
        edges: [
          [0, 1],
          [1, 3],
          [3, 2],
          [2, 0],
          [0, 3],
        ],
      },
      {
        id: "abyssal-kite",
        name: "Abyssal Kite",
        subtitle: "4-Node Deep Web",
        initialOffset: 152 * DEG,
        surgeOnEnter: true,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -18 * DEG, ringFrac: 0.56 },
          { glyph: "γ", angle: 90 * DEG, ringFrac: 0.44 },
          { glyph: "δ", angle: -162 * DEG, ringFrac: 0.56 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [0, 2],
          [1, 3],
        ],
      },
      {
        id: "tidal-crossbow",
        name: "Tidal Crossbow",
        subtitle: "4-Node Asymmetric Bow",
        initialOffset: -104 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.8 },
          { glyph: "β", angle: 12 * DEG, ringFrac: 0.62 },
          { glyph: "γ", angle: 90 * DEG, ringFrac: 0.44 },
          { glyph: "δ", angle: 168 * DEG, ringFrac: 0.62 },
        ],
        edges: [
          [0, 1],
          [1, 3],
          [3, 0],
          [0, 2],
          [1, 2],
          [3, 2],
        ],
      },
      {
        id: "siren-tetrahedron",
        name: "Siren Tetrahedron",
        subtitle: "4-Node Spiral Sequence",
        initialOffset: -42 * DEG,
        disturbanceOnEnter: true,
        stars: [
          { glyph: "α", angle: -145 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -52 * DEG, ringFrac: 0.52 },
          { glyph: "γ", angle: 38 * DEG, ringFrac: 0.78 },
          { glyph: "δ", angle: 128 * DEG, ringFrac: 0.44 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [1, 3],
          [0, 2],
        ],
      },
      {
        id: "violet-nexus",
        name: "Violet Nexus",
        subtitle: "4-Node Trench Seal",
        initialOffset: 168 * DEG,
        surgeOnEnter: true,
        toleranceScale: 0.94,
        stars: [
          { glyph: "α", angle: -110 * DEG, ringFrac: 0.8 },
          { glyph: "β", angle: -15 * DEG, ringFrac: 0.62 },
          { glyph: "γ", angle: 75 * DEG, ringFrac: 0.8 },
          { glyph: "δ", angle: 170 * DEG, ringFrac: 0.44 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [0, 2],
          [1, 3],
        ],
      },
      {
        id: "abyssal-labyrinth-core",
        name: "Abyssal Labyrinth Core",
        subtitle: "4-Node Finale Constellation",
        initialOffset: -86 * DEG,
        surgeOnEnter: true,
        disturbanceOnEnter: true,
        toleranceScale: 0.88,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: 18 * DEG, ringFrac: 0.44 },
          { glyph: "γ", angle: 112 * DEG, ringFrac: 0.68 },
          { glyph: "δ", angle: -154 * DEG, ringFrac: 0.62 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
          [0, 2],
          [1, 3],
        ],
      },
    ],
    4: [
      {
        id: "rift-pentagram",
        name: "Rift Pentagram",
        subtitle: "5-Node Star Lattice",
        initialOffset: 102 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -18 * DEG, ringFrac: 0.62 },
          { glyph: "γ", angle: 54 * DEG, ringFrac: 0.82 },
          { glyph: "δ", angle: 126 * DEG, ringFrac: 0.62 },
          { glyph: "ε", angle: -162 * DEG, ringFrac: 0.82 },
        ],
        edges: [
          [0, 2],
          [2, 4],
          [4, 1],
          [1, 3],
          [3, 0],
          [0, 1],
          [3, 4],
        ],
      },
      {
        id: "abyssal-crown",
        name: "Abyssal Crown",
        subtitle: "5-Node Cosmic Crest",
        initialOffset: -132 * DEG,
        stars: [
          { glyph: "α", angle: -145 * DEG, ringFrac: 0.8 },
          { glyph: "β", angle: -108 * DEG, ringFrac: 0.44 },
          { glyph: "γ", angle: -72 * DEG, ringFrac: 0.64 },
          { glyph: "δ", angle: -32 * DEG, ringFrac: 0.44 },
          { glyph: "ε", angle: 12 * DEG, ringFrac: 0.8 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [1, 3],
          [0, 2],
          [2, 4],
        ],
      },
      {
        id: "nebula-anchor",
        name: "Nebula Anchor",
        subtitle: "5-Node Rift Seal",
        initialOffset: 146 * DEG,
        surgeOnEnter: true,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: 0 * DEG, ringFrac: 0.44 },
          { glyph: "γ", angle: 65 * DEG, ringFrac: 0.78 },
          { glyph: "δ", angle: 115 * DEG, ringFrac: 0.78 },
          { glyph: "ε", angle: 180 * DEG, ringFrac: 0.44 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [1, 4],
          [0, 2],
          [0, 3],
        ],
      },
      {
        id: "stellar-vortex",
        name: "Stellar Vortex",
        subtitle: "5-Node Spiral Rift",
        initialOffset: -78 * DEG,
        disturbanceOnEnter: true,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -10 * DEG, ringFrac: 0.64 },
          { glyph: "γ", angle: 72 * DEG, ringFrac: 0.44 },
          { glyph: "δ", angle: 155 * DEG, ringFrac: 0.78 },
          { glyph: "ε", angle: -145 * DEG, ringFrac: 0.56 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [1, 4],
          [2, 4],
        ],
      },
      {
        id: "celestial-collapse-web",
        name: "Celestial Collapse",
        subtitle: "5-Node Core Matrix",
        initialOffset: 164 * DEG,
        surgeOnEnter: true,
        toleranceScale: 0.92,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -20 * DEG, ringFrac: 0.62 },
          { glyph: "γ", angle: 48 * DEG, ringFrac: 0.82 },
          { glyph: "δ", angle: 132 * DEG, ringFrac: 0.44 },
          { glyph: "ε", angle: -158 * DEG, ringFrac: 0.62 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 0],
          [0, 2],
          [1, 3],
          [2, 4],
        ],
      },
    ],
    5: [
      {
        id: "hadal-keystone",
        name: "Hadal Keystone",
        subtitle: "6-Star Seal",
        initialOffset: -128 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.78 },
          { glyph: "β", angle: -25 * DEG, ringFrac: 0.66 },
          { glyph: "γ", angle: 35 * DEG, ringFrac: 0.46 },
          { glyph: "δ", angle: 145 * DEG, ringFrac: 0.46 },
          { glyph: "ε", angle: -155 * DEG, ringFrac: 0.66 },
          { glyph: "ζ", angle: 90 * DEG, ringFrac: 0.8 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 5],
          [5, 3],
          [3, 4],
          [4, 0],
          [2, 3],
        ],
      },
      {
        id: "abyssal-leviathan",
        name: "Abyssal Leviathan",
        subtitle: "7-Star Spine",
        initialOffset: 136 * DEG,
        stars: [
          { glyph: "α", angle: -140 * DEG, ringFrac: 0.78 },
          { glyph: "β", angle: -100 * DEG, ringFrac: 0.56 },
          { glyph: "γ", angle: -55 * DEG, ringFrac: 0.72 },
          { glyph: "δ", angle: 0 * DEG, ringFrac: 0.46 },
          { glyph: "ε", angle: 55 * DEG, ringFrac: 0.72 },
          { glyph: "ζ", angle: 110 * DEG, ringFrac: 0.56 },
          { glyph: "η", angle: 165 * DEG, ringFrac: 0.82 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [1, 5],
          [0, 6],
        ],
      },
      {
        id: "final-sky-nexus",
        name: "Final Sky Nexus",
        subtitle: "9-Star Master Pattern",
        initialOffset: -165 * DEG,
        stars: [
          { glyph: "α", angle: -90 * DEG, ringFrac: 0.82 },
          { glyph: "β", angle: -50 * DEG, ringFrac: 0.66 },
          { glyph: "γ", angle: -10 * DEG, ringFrac: 0.48 },
          { glyph: "δ", angle: 30 * DEG, ringFrac: 0.82 },
          { glyph: "ε", angle: 70 * DEG, ringFrac: 0.66 },
          { glyph: "ζ", angle: 110 * DEG, ringFrac: 0.48 },
          { glyph: "η", angle: 150 * DEG, ringFrac: 0.82 },
          { glyph: "θ", angle: -170 * DEG, ringFrac: 0.66 },
          { glyph: "ι", angle: -130 * DEG, ringFrac: 0.48 },
        ],
        edges: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
          [6, 7],
          [7, 8],
          [8, 0],
          [0, 3],
          [3, 6],
          [6, 0],
          [2, 5],
          [5, 8],
          [8, 2],
        ],
      },
    ],
  });

  /**
   * @param {number} levelId
   */
  function getConstellationsForLevel(levelId) {
    const id = Number(levelId);
    return LEVEL_CONSTELLATIONS[id] || LEVEL_CONSTELLATIONS[1];
  }

  Nautilus.LEVEL_CONSTELLATIONS = LEVEL_CONSTELLATIONS;
  Nautilus.getConstellationsForLevel = getConstellationsForLevel;
})(globalThis);
