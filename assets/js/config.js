/* =========================================
   CHROMA / INK
   PART 03 — CONFIGURATION
========================================= */

export const CONFIG = {
    /* =====================================
       APPLICATION
    ===================================== */

    app: {
        name: "CHROMA / INK",
        version: "1.0.0",
        debug: true,
    },

    /* =====================================
       POINTER
    ===================================== */

    pointer: {
        smoothing: 0.14,
        velocityLimit: 100,
        sampleRadius: 1,
    },

    /* =====================================
       COLOR
    ===================================== */

    color: {
        default: {
            r: 217,
            g: 255,
            b: 112,
        },

        transitionSpeed: 0.12,
    },

    /* =====================================
       THREE.JS
    ===================================== */

    three: {
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        pixelRatioLimit: 2,
    },

    vortex: {
        strength: 0.8,
        radius: 0.12,

        memory: 0.94,
        response: 0.12,

        maxSources: 4,
        minMovement: 0.05,
        sourceThreshold: 0.001,
    },

    /* =====================================
        DYE / PIGMENT
    ===================================== */

    dye: {
        splatStrength: 0.9,
        splatRadius: 0.025,
    },

    interaction: {
        minSpeed: 0.05,
        maxSpeed: 18.0,

        idleThreshold: 0.08,
        activationSpeed: 0.12,

        slowInjection: 0.85,
        fastInjection: 1.8,

        slowRadius: 0.85,
        fastRadius: 1.45,

        smoothing: 0.12,
    },

    /* =====================================
        PERFORMANCE / QUALITY
    ===================================== */

    performance: {
        adaptiveQuality: true,

        profiles: {
            low: {
                resolution: 384,
                pressureIterations: 10,
            },

            medium: {
                resolution: 512,
                pressureIterations: 16,
            },

            high: {
                resolution: 640,
                pressureIterations: 20,
            },
        },
    },

    /* =====================================
       RESPONSIVE
    ===================================== */

    responsive: {
        touchEnabled: true,
    },
};
