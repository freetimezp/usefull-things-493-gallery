/* =========================================
   CHROMA / INK
   PART 03 — APPLICATION CORE
========================================= */

import { CONFIG } from "./config.js";

import { FluidEngine } from "./fluid.js";

/* =========================================
   01. DOM ELEMENTS
========================================= */

const DOM = {
    app: document.querySelector("#app"),
    canvas: document.querySelector("#fluid-canvas"),
    background: document.querySelector(".background__image"),
    cursor: document.querySelector("#cursor"),
    coordinates: document.querySelector("#coordinates"),
    settings: document.querySelector("#settings"),
    settingsOverlay: document.querySelector("#settings-overlay"),
    settingsButton: document.querySelector(".header__menu"),
    settingsClose: document.querySelector(".settings__close"),
};

/* =========================================
   02. APPLICATION STATE
========================================= */

const STATE = {
    pointer: {
        x: 0,
        y: 0,

        targetX: 0,
        targetY: 0,

        previousX: 0,
        previousY: 0,

        velocityX: 0,
        velocityY: 0,

        speed: 0,

        active: false,
        hasPosition: false,
    },

    color: {
        r: 217,
        g: 255,
        b: 112,

        targetR: 217,
        targetG: 255,
        targetB: 112,

        hex: "#d9ff70",
    },
};

/* =========================================
   03. COLOR UTILITIES
========================================= */

const ColorUtils = {
    rgbToHex(r, g, b) {
        const toHex = (value) =>
            Math.round(value).toString(16).padStart(2, "0");

        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    },

    rgbToHsl(r, g, b) {
        r /= 255;
        g /= 255;
        b /= 255;

        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);

        let h = 0;
        let s = 0;

        const l = (max + min) / 2;

        if (max !== min) {
            const d = max - min;

            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

            switch (max) {
                case r:
                    h = (g - b) / d + (g < b ? 6 : 0);
                    break;

                case g:
                    h = (b - r) / d + 2;
                    break;

                case b:
                    h = (r - g) / d + 4;
                    break;
            }

            h /= 6;
        }

        return {
            h: h * 360,
            s: s * 100,
            l: l * 100,
        };
    },

    lerp(start, end, amount) {
        return start + (end - start) * amount;
    },

    clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    },
};

/* =========================================
   04. BACKGROUND COLOR SAMPLER
========================================= */

class ColorSampler {
    constructor(image) {
        this.image = image;

        this.canvas = document.createElement("canvas");

        this.context = this.canvas.getContext("2d", {
            willReadFrequently: true,
        });

        this.ready = false;

        this.lastX = -1;
        this.lastY = -1;

        this.lastColor = null;

        this.initialize();
    }

    initialize() {
        const image = this.image;

        if (!image.complete || !image.naturalWidth) {
            image.addEventListener(
                "load",
                () => {
                    this.initialize();
                },
                { once: true },
            );

            return;
        }

        this.canvas.width = image.naturalWidth;
        this.canvas.height = image.naturalHeight;

        try {
            this.context.drawImage(
                image,
                0,
                0,
                this.canvas.width,
                this.canvas.height,
            );

            this.ready = true;

            console.log("[CHROMA] Color sampler initialized.");
        } catch (error) {
            console.error(
                "[CHROMA] Unable to initialize color sampler.",
                error,
            );
        }
    }

    getImageCoordinates(x, y) {
        const rect = this.image.getBoundingClientRect();

        const naturalWidth = this.image.naturalWidth;
        const naturalHeight = this.image.naturalHeight;

        if (!rect.width || !rect.height) return null;

        /*
         * Account for CSS object-fit: cover.
         */

        const scale = Math.max(
            rect.width / naturalWidth,
            rect.height / naturalHeight,
        );

        const renderedWidth = naturalWidth * scale;
        const renderedHeight = naturalHeight * scale;

        /*
         * Account for CSS object-position.
         */

        const objectPosition = getComputedStyle(
            this.image,
        ).objectPosition.split(/\s+/);

        const parsePosition = (value = "50%") => {
            if (value.endsWith("%")) {
                return parseFloat(value) / 100;
            }

            if (value === "left" || value === "top") return 0;
            if (value === "right" || value === "bottom") return 1;

            return 0.5;
        };

        const positionX = parsePosition(objectPosition[0]);
        const positionY = parsePosition(objectPosition[1]);

        const offsetX = (rect.width - renderedWidth) * positionX;
        const offsetY = (rect.height - renderedHeight) * positionY;

        const localX = x - rect.left;
        const localY = y - rect.top;

        const imageX = (localX - offsetX) / scale;
        const imageY = (localY - offsetY) / scale;

        if (
            imageX < 0 ||
            imageX >= naturalWidth ||
            imageY < 0 ||
            imageY >= naturalHeight
        ) {
            return null;
        }

        return {
            x: Math.floor(imageX),
            y: Math.floor(imageY),
        };
    }

    sample(x, y) {
        if (!this.ready) return null;

        const position = this.getImageCoordinates(x, y);

        if (!position) return null;

        /*
         * Avoid repeatedly reading the same pixel.
         */

        if (position.x === this.lastX && position.y === this.lastY) {
            return this.lastColor;
        }

        const radius = CONFIG.pointer.sampleRadius;

        const sampleX = ColorUtils.clamp(
            position.x - radius,
            0,
            this.canvas.width - 1,
        );

        const sampleY = ColorUtils.clamp(
            position.y - radius,
            0,
            this.canvas.height - 1,
        );

        const pixel = this.context.getImageData(sampleX, sampleY, 1, 1).data;

        this.lastX = position.x;
        this.lastY = position.y;

        this.lastColor = {
            r: pixel[0],
            g: pixel[1],
            b: pixel[2],
        };

        return this.lastColor;
    }
}

/* =========================================
   05. POINTER ENGINE
========================================= */

class PointerEngine {
    constructor(sampler) {
        this.sampler = sampler;
        this.pointer = STATE.pointer;

        this.bindEvents();
    }

    bindEvents() {
        window.addEventListener("pointermove", this.onMove.bind(this), {
            passive: true,
        });

        window.addEventListener("pointerdown", this.onDown.bind(this), {
            passive: true,
        });

        window.addEventListener("pointerup", this.onUp.bind(this), {
            passive: true,
        });

        window.addEventListener("pointerleave", this.onLeave.bind(this), {
            passive: true,
        });
    }

    onMove(event) {
        const pointer = this.pointer;

        if (!pointer.hasPosition) {
            pointer.x = event.clientX;
            pointer.y = event.clientY;

            pointer.targetX = event.clientX;
            pointer.targetY = event.clientY;

            pointer.previousX = event.clientX;
            pointer.previousY = event.clientY;

            pointer.hasPosition = true;
        }

        pointer.targetX = event.clientX;
        pointer.targetY = event.clientY;

        pointer.active = true;

        DOM.cursor.classList.add("is-visible");

        this.updateCoordinates();
    }

    onDown(event) {
        if (event.pointerType === "touch") {
            this.pointer.active = true;

            this.pointer.targetX = event.clientX;
            this.pointer.targetY = event.clientY;
        }
    }

    onUp(event) {
        if (event.pointerType === "touch") {
            this.pointer.active = false;
        }
    }

    onLeave(event) {
        if (event.pointerType === "mouse") {
            this.pointer.active = false;

            DOM.cursor.classList.remove("is-visible");
        }
    }

    updateCoordinates() {
        const x = Math.round(this.pointer.targetX);
        const y = Math.round(this.pointer.targetY);

        DOM.coordinates.textContent =
            `${String(x).padStart(4, "0")} : ` +
            `${String(y).padStart(4, "0")}`;
    }

    update() {
        const pointer = this.pointer;
        const smoothing = CONFIG.pointer.smoothing;

        // =========================================
        // 01. SMOOTH POINTER POSITION
        // =========================================

        pointer.x = ColorUtils.lerp(pointer.x, pointer.targetX, smoothing);

        pointer.y = ColorUtils.lerp(pointer.y, pointer.targetY, smoothing);

        // =========================================
        // 02. UPDATE CUSTOM CURSOR
        // =========================================

        DOM.cursor.style.left = `${pointer.x}px`;
        DOM.cursor.style.top = `${pointer.y}px`;

        // =========================================
        // 03. CALCULATE POINTER VELOCITY
        // =========================================

        const deltaX = pointer.x - pointer.previousX;
        const deltaY = pointer.y - pointer.previousY;

        pointer.velocityX = deltaX;
        pointer.velocityY = deltaY;

        pointer.speed = Math.hypot(deltaX, deltaY);

        // Limit maximum velocity.
        if (pointer.speed > CONFIG.pointer.velocityLimit) {
            const factor = CONFIG.pointer.velocityLimit / pointer.speed;

            pointer.velocityX *= factor;
            pointer.velocityY *= factor;

            pointer.speed = CONFIG.pointer.velocityLimit;
        }

        // =========================================
        // 04. SAMPLE BACKGROUND COLOR
        // =========================================

        if (pointer.active && this.sampler.ready) {
            const sampledColor = this.sampler.sample(pointer.x, pointer.y);

            if (sampledColor) {
                STATE.color.targetR = sampledColor.r;
                STATE.color.targetG = sampledColor.g;
                STATE.color.targetB = sampledColor.b;
            }
        }

        // IMPORTANT:
        // Do not update previousX / previousY here.
        // FluidEngine still needs the previous position.
    }

    commitFrame() {
        this.pointer.previousX = this.pointer.x;
        this.pointer.previousY = this.pointer.y;
    }
}

/* =========================================
   06. COLOR ENGINE
========================================= */

class ColorEngine {
    constructor() {
        this.color = STATE.color;
    }

    update() {
        const color = this.color;

        const speed = CONFIG.color.transitionSpeed;

        /*
         * Interpolate sampled RGB values.
         */

        color.r = ColorUtils.lerp(color.r, color.targetR, speed);

        color.g = ColorUtils.lerp(color.g, color.targetG, speed);

        color.b = ColorUtils.lerp(color.b, color.targetB, speed);

        /*
         * Convert RGB to HEX.
         */

        color.hex = ColorUtils.rgbToHex(color.r, color.g, color.b);

        /*
         * Update CSS color variables.
         */

        document.documentElement.style.setProperty(
            "--sampled-color",
            color.hex,
        );

        DOM.cursor.style.setProperty("--cursor-color", color.hex);
    }
}

/* =========================================
   07. SETTINGS CONTROLLER
========================================= */

class SettingsController {
    constructor() {
        this.isOpen = false;

        this.bindEvents();
    }

    bindEvents() {
        DOM.settingsButton.addEventListener("click", () => this.open());

        DOM.settingsClose.addEventListener("click", () => this.close());

        DOM.settingsOverlay.addEventListener("click", () => this.close());

        window.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                this.close();
            }
        });
    }

    open() {
        this.isOpen = true;

        DOM.settings.classList.add("is-open");

        DOM.settingsOverlay.classList.add("is-visible");
    }

    close() {
        this.isOpen = false;

        DOM.settings.classList.remove("is-open");

        DOM.settingsOverlay.classList.remove("is-visible");
    }
}

/* =========================================
   APPLICATION 
========================================= */

class ChromaInk {
    constructor() {
        console.log("[CHROMA] Initializing application...");

        /* Core systems */

        this.sampler = new ColorSampler(DOM.background);

        this.pointer = new PointerEngine(this.sampler);

        this.color = new ColorEngine();

        this.settings = new SettingsController();

        /* Fluid simulation */

        this.fluid = new FluidEngine(DOM.canvas);

        this.fluid.setInput(STATE.pointer, STATE.color);

        /* Events */

        this.onResize = this.onResize.bind(this);

        window.addEventListener("resize", this.onResize, { passive: true });

        /* Animation */

        this.running = true;

        this.animate = this.animate.bind(this);

        requestAnimationFrame(this.animate);

        console.log("[CHROMA] Application initialized.");
    }

    /* =====================================
       RESIZE
    ===================================== */

    onResize() {
        this.fluid.resize();
    }

    /* =====================================
       ANIMATION LOOP
    ===================================== */

    animate(time) {
        if (!this.running) return;

        // 01. Update pointer position and velocity.
        this.pointer.update();

        // 02. Interpolate sampled color.
        this.color.update();

        // 03. Simulate fluid using current and previous pointer positions.
        this.fluid.update(time);

        // 04. Save pointer position for the next frame.
        this.pointer.commitFrame();

        // 05. Continue animation.
        requestAnimationFrame(this.animate);
    }

    /* =====================================
       DESTROY
    ===================================== */

    destroy() {
        this.running = false;

        window.removeEventListener("resize", this.onResize);

        this.fluid.destroy();

        console.log("[CHROMA] Application destroyed.");
    }
}

/* =========================================
   09. INITIALIZATION
========================================= */

function init() {
    if (!DOM.app || !DOM.canvas || !DOM.background || !DOM.cursor) {
        console.error("[CHROMA] Required DOM elements not found.");

        return;
    }

    window.CHROMA = new ChromaInk();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
    init();
}
