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
        "Seven multi-pattern four-node constellation puzzles inside dark violet trenches with combined surges and currents.",
      features: ["7 Four-Node Puzzles", "Medium Difficulty", "Trench Finale & Surges"],
      nodeCount: 4,
      ringCount: 3,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 2.85,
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
      sectorName: "LEVEL 04 – CELESTIAL COLLAPSE",
      difficultyLabel: "Hard",
      difficultyRank: 4,
      accent: "#60b8ff",
      accentSoft: "rgba(96, 184, 255, 0.22)",
      description:
        "Seven five-node cosmic constellation puzzles with multi-stage locks, celestial eclipses, surges, tremors, and the Level 4 Finale Portal.",
      features: ["7 Five-Node Puzzles", "Hard Difficulty", "Celestial Collapse Finale"],
      nodeCount: 5,
      ringCount: 3,
      interconnected: true,
      hasPressureGauge: true,
      pressureRate: 3.7,
      depthGradients: 3,
      movingHazards: 2,
      hasPortalCore: true,
      baseDepthMeters: 7200,
      hasDepthAtmosphere: true,
      atmosphereTheme: "celestial_abyss",
      alignmentToleranceDeg: 9.8,
      lockDuration: 0.56,
      autoDriftSpeed: 0.12,
    },
    {
      id: 5,
      code: "LEVEL 05",
      title: "The Final Portal",
      sectorName: "LEVEL 05 – THE FINAL PORTAL",
      difficultyLabel: "Extreme",
      difficultyRank: 5,
      accent: "#c084fc",
      accentSoft: "rgba(192, 132, 252, 0.24)",
      description:
        "Conquer seven escalating six-node challenges inside the Final Portal rift, capped by the 4-stage Final Portal Sovereign encounter.",
      features: ["7 Final Portal Challenges", "4-Stage Final Encounter", "Game Finale & Victory"],
      nodeCount: 6,
      ringCount: 4,
      interconnected: true,
      hasPressureGauge: true,
      isSurvivalChallenge: true,
      initialPressure: 86,
      survivalTimeLimitSec: 175,
      pressureRate: 4.35,
      depthGradients: 3,
      movingHazards: 3,
      hasPortalCore: true,
      baseDepthMeters: 10800,
      hasDepthAtmosphere: true,
      atmosphereTheme: "final_portal",
      alignmentToleranceDeg: 9.2,
      lockDuration: 0.58,
      autoDriftSpeed: 0.14,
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
