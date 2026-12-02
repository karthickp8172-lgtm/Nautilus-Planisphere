(function (root) {
  "use strict";

  const Nautilus = (root.Nautilus = root.Nautilus || {});

  /**
   * Canonical configuration for all 5 Nautilus Planisphere levels.
   */
  const LEVELS = Object.freeze([
    {
      id: 1,
      code: "LEVEL 01",
      title: "Abyssal Initiation",
      sectorName: "Sector 01 — Abyssal Initiation",
      difficultyLabel: "Beginner",
      difficultyRank: 1,
      accent: "#4ef2e4",
      accentSoft: "rgba(78, 242, 228, 0.18)",
      description:
        "Two-node planisphere calibration with basic star-wheel rotation and zero crushing depth gradients.",
      features: ["2 Planisphere Nodes", "Basic Star-Wheel", "No Depth Gradients"],
      nodeCount: 2,
      ringCount: 1,
      interconnected: false,
      hasPressureGauge: false,
      pressureRate: 0,
      depthGradients: 0,
      movingHazards: 0,
      hasPortalCore: false,
      baseDepthMeters: 420,
      hasDepthAtmosphere: false,
      atmosphereTheme: "celestial",
      alignmentToleranceDeg: 14,
      lockDuration: 0.45,
      autoDriftSpeed: 0.06,
    },
    {
      id: 2,
      code: "LEVEL 02",
      title: "Crushing Depths",
      sectorName: "LEVEL 02 – CRUSHING DEPTHS",
      difficultyLabel: "Normal",
      difficultyRank: 2,
      accent: "#46b8ff",
      accentSoft: "rgba(70, 184, 255, 0.2)",
      description:
        "Five escalating three-node constellation puzzles inside deep ocean gradients with dynamic pressure surges.",
      features: ["5 Three-Node Puzzles", "Normal Difficulty", "Dynamic Pressure Surges"],
      nodeCount: 3,
      ringCount: 3,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 1.85,
      depthGradients: 1,
      movingHazards: 0,
      hasPortalCore: false,
      baseDepthMeters: 2400,
      hasDepthAtmosphere: true,
      atmosphereTheme: "abyss",
      alignmentToleranceDeg: 11.5,
      lockDuration: 0.52,
      autoDriftSpeed: 0.08,
    },
    {
      id: 3,
      code: "LEVEL 03",
      title: "Trench Labyrinth",
      sectorName: "LEVEL 03 – TRENCH LABYRINTH",
      difficultyLabel: "Medium",
      difficultyRank: 3,
      accent: "#8b7bff",
      accentSoft: "rgba(139, 123, 255, 0.22)",
      description:
        "Five interconnected four-node constellation puzzles inside dark violet trenches with dynamic pressure surges and currents.",
      features: ["5 Four-Node Puzzles", "Medium Difficulty", "Dynamic Surges & Currents"],
      nodeCount: 4,
      ringCount: 3,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 2.7,
      depthGradients: 2,
      movingHazards: 1,
      hasPortalCore: false,
      baseDepthMeters: 4800,
      hasDepthAtmosphere: true,
      atmosphereTheme: "trench",
      alignmentToleranceDeg: 10.5,
      lockDuration: 0.55,
      autoDriftSpeed: 0.1,
    },
    {
      id: 4,
      code: "LEVEL 04",
      title: "Celestial Collapse",
      sectorName: "Sector 04 — Celestial Collapse",
      difficultyLabel: "Hard",
      difficultyRank: 4,
      accent: "#ff8c5a",
      accentSoft: "rgba(255, 140, 90, 0.18)",
      description:
        "Complex constellation patterns amid multiple active depth gradients and accelerated orbital drift.",
      features: ["7 Constellation Nodes", "Multiple Depth Gradients", "High-Speed Drift"],
      nodeCount: 7,
      ringCount: 3,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 4.5,
      depthGradients: 3,
      movingHazards: 3,
      hasPortalCore: false,
      baseDepthMeters: 7200,
      hasDepthAtmosphere: true,
      atmosphereTheme: "trench",
      alignmentToleranceDeg: 10,
      lockDuration: 0.55,
      autoDriftSpeed: 0.14,
    },
    {
      id: 5,
      code: "LEVEL 05",
      title: "The Final Sky Portal",
      sectorName: "Sector 05 — The Final Sky Portal",
      difficultyLabel: "Maximum",
      difficultyRank: 5,
      accent: "#f4c96b",
      accentSoft: "rgba(244, 201, 107, 0.2)",
      description:
        "Largest planisphere configuration with complex constellations and final sky portal activation.",
      features: ["9 Constellation Nodes", "Maximum Pressure", "Final Sky Portal"],
      nodeCount: 9,
      ringCount: 4,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 5.5,
      depthGradients: 4,
      movingHazards: 4,
      hasPortalCore: true,
      baseDepthMeters: 10800,
      hasDepthAtmosphere: true,
      atmosphereTheme: "trench",
      alignmentToleranceDeg: 9.5,
      lockDuration: 0.55,
      autoDriftSpeed: 0.16,
    },
  ]);

  /**
   * @param {number} levelId
   */
  function getLevelConfig(levelId) {
    const found = LEVELS.find((lvl) => lvl.id === Number(levelId));
    return found || LEVELS[0];
  }

  Nautilus.LEVELS = LEVELS;
  Nautilus.getLevelConfig = getLevelConfig;
})(globalThis);
