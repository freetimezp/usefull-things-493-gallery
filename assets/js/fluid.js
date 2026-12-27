/* =========================================
   CHROMA / INK
   PART 05 — ADVANCED FLUID PHYSICS
========================================= */

import { CONFIG } from "./config.js";

/* =========================================
   01. SHARED VERTEX SHADER
========================================= */

const VERTEX_SHADER = `

    varying vec2 vUv;

    void main() {

        vUv = uv;

        gl_Position = projectionMatrix *
                      modelViewMatrix *
                      vec4(position, 1.0);

    }

`;

/* =========================================
   02. VELOCITY ADVECTION
========================================= */

const VELOCITY_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uVelocity;

    uniform vec2 uPointer;
    uniform vec2 uPointerVelocity;
    uniform vec2 uTexelSize;

    uniform float uDeltaTime;
    uniform float uTime;
    uniform float uAspect;

    uniform float uDissipation;
    uniform float uSplatRadius;

    uniform float uVortexStrength;
    uniform float uVortexRadius;

    #define MAX_VORTEX_SOURCES 4

    uniform vec2 uVortexPositions[MAX_VORTEX_SOURCES];
    uniform vec2 uVortexVelocities[MAX_VORTEX_SOURCES];
    uniform float uVortexStrengths[MAX_VORTEX_SOURCES];

    uniform vec2 uPreviousPointer;

    float getStrokeDistance(vec2 point) {

        vec2 p = point;
        vec2 start = uPreviousPointer;
        vec2 end = uPointer;

        // Correct the horizontal aspect ratio.
        p.x *= uAspect;
        start.x *= uAspect;
        end.x *= uAspect;

        // Direction of the pointer movement.
        vec2 segment = end - start;

        // Find the closest point on the segment.
        float segmentLength = max(
            dot(segment, segment),
            0.000001
        );

        float t = clamp(
            dot(p - start, segment) / segmentLength,
            0.0,
            1.0
        );

        vec2 closestPoint = start + segment * t;

        return length(p - closestPoint);
    }


    /*
    * =========================================
    * MULTIPLE PERSISTENT VORTEX SOURCES
    * =========================================
    */

   vec2 getVortexForce(vec2 uv) {

        vec2 totalForce = vec2(0.0);

        for (int i = 0; i < MAX_VORTEX_SOURCES; i++) {

            float sourceStrength = uVortexStrengths[i];

            if (sourceStrength < 0.001) {
                continue;
            }

            // Position relative to the vortex source.
            vec2 radial = uv - uVortexPositions[i];

            // Correct horizontal distance for screen aspect ratio.
            radial.x *= uAspect;

            float distanceToVortex = length(radial);

            float normalizedDistance =
                distanceToVortex / max(uVortexRadius, 0.0001);

            // Smooth influence with a soft outer boundary.
            float influence = exp(
                -normalizedDistance * normalizedDistance * 1.6
            );

            influence *= 1.0 - smoothstep(
                1.25,
                1.65,
                normalizedDistance
            );

            // Convert remembered movement into an aspect-corrected direction.
            vec2 direction = uVortexVelocities[i];
            direction.x *= uAspect;

            float directionLength = length(direction);

            if (directionLength < 0.00001) {
                continue;
            }

            direction /= directionLength;

            // Tangential direction around the source.
            vec2 tangent = vec2(
                -radial.y,
                radial.x
            );

            float tangentLength = length(tangent);

            if (tangentLength < 0.00001) {
                continue;
            }

            tangent /= tangentLength;

            // Return tangent to normalized screen coordinates.
            tangent.x /= uAspect;
            tangent = normalize(tangent);

            // Smoothly determine the vortex rotation direction.
            float crossValue =
                direction.x * radial.y -
                direction.y * radial.x;

            float rotation = crossValue / sqrt(
                crossValue * crossValue + 0.0025
            );

            // Accumulate this source's contribution.
            totalForce +=
                tangent *
                rotation *
                influence *
                sourceStrength;
        }

        return totalForce * uVortexStrength;
    }

    vec2 flowField(vec2 uv, float time) {
        // =========================================
        // 01. LARGE-SCALE FLOW
        // =========================================

        float x1 = uv.x * 6.0;
        float y1 = uv.y * 6.0;

        float phase1 = y1 + time * 0.22;
        float phase2 = x1 - time * 0.18;

        // Derivatives of the stream function.
        float flow1X = 6.0 * cos(phase1) * cos(phase2);
        float flow1Y = 6.0 * sin(phase1) * sin(phase2);


        // =========================================
        // 02. SMALL-SCALE FLOW
        // =========================================

        float x2 = uv.x * 13.0;
        float y2 = uv.y * 11.0;

        float phase3 = y2 - time * 0.31;
        float phase4 = x2 + time * 0.27;

        float flow2X = 11.0 * cos(phase3) * cos(phase4);
        float flow2Y = 11.0 * sin(phase3) * sin(phase4);


        // =========================================
        // 03. COMBINE FLOW SCALES
        // =========================================

        vec2 largeFlow = vec2(flow1X, flow1Y);
        vec2 smallFlow = vec2(flow2X, flow2Y);

        return (
            largeFlow * 0.012 +
            smallFlow * 0.003
        );

    }


    void main() {

        vec2 uv = vUv;

        vec2 velocity = texture2D(
            uVelocity,
            uv
        ).xy;


        /*
         * Semi-Lagrangian advection.
         */

        vec2 previousUV = uv - velocity * uDeltaTime;

        previousUV = clamp(
            previousUV,
            uTexelSize * 0.5,
            1.0 - uTexelSize * 0.5
        );

        vec2 advectedVelocity = texture2D(
            uVelocity,
            previousUV
        ).xy;


        /*
         * Frame-rate independent dissipation.
         */

        advectedVelocity *= pow(
            uDissipation,
            uDeltaTime * 60.0
        );


        /*
         * Procedural background flow.
         */

        advectedVelocity += flowField(
            uv,
            uTime
        ) * uDeltaTime;   

        float distanceToPointer = getStrokeDistance(uv);

        float radius = uSplatRadius * 1.8;

        float splat = exp(
            -distanceToPointer * distanceToPointer /
            max(radius * radius, 0.000001)
        );


        /*
         * Inject pointer momentum.
         */

        advectedVelocity +=
            uPointerVelocity * splat * 0.25;

        /*
        * =========================================
        * LOCALIZED VORTEX IMPULSE
        * =========================================
        */

        vec2 vortexForce = getVortexForce(uv);

        velocity += vortexForce * uDeltaTime;

        advectedVelocity +=
            vortexForce * uDeltaTime;


        gl_FragColor = vec4(
            advectedVelocity,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   03. CURL / VORTICITY CALCULATION
========================================= */

const CURL_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uVelocity;
    uniform vec2 uTexelSize;


    void main() {

        vec2 uv = vUv;

        vec2 left = texture2D(
            uVelocity,
            uv - vec2(uTexelSize.x, 0.0)
        ).xy;

        vec2 right = texture2D(
            uVelocity,
            uv + vec2(uTexelSize.x, 0.0)
        ).xy;

        vec2 bottom = texture2D(
            uVelocity,
            uv - vec2(0.0, uTexelSize.y)
        ).xy;

        vec2 top = texture2D(
            uVelocity,
            uv + vec2(0.0, uTexelSize.y)
        ).xy;


        /*
         * Two-dimensional curl:
         *
         * curl = dv/dx - du/dy
         */

        float curl = 0.5 * (
            (right.y - left.y) / uTexelSize.x -
            (top.x - bottom.x) / uTexelSize.y
        );

        gl_FragColor = vec4(
            curl,
            0.0,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   04. VORTICITY CONFINEMENT
========================================= */

const VORTICITY_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uVelocity;
    uniform sampler2D uCurl;

    uniform vec2 uTexelSize;

    uniform float uDeltaTime;
    uniform float uStrength;


    void main() {

        vec2 uv = vUv;

        float left = abs(texture2D(
            uCurl,
            uv - vec2(uTexelSize.x, 0.0)
        ).x);

        float right = abs(texture2D(
            uCurl,
            uv + vec2(uTexelSize.x, 0.0)
        ).x);

        float bottom = abs(texture2D(
            uCurl,
            uv - vec2(0.0, uTexelSize.y)
        ).x);

        float top = abs(texture2D(
            uCurl,
            uv + vec2(0.0, uTexelSize.y)
        ).x);


        /*
         * Gradient of absolute curl.
         */

        vec2 gradient = vec2(
            right - left,
            top - bottom
        );


        /*
         * Normalize the gradient.
         */

        float gradientLength = length(gradient);

        gradient /= max(
            gradientLength,
            0.00001
        );


        /*
         * Read local curl.
         */

        float curl = texture2D(
            uCurl,
            uv
        ).x;


        /*
         * Confinement force.
         */

        vec2 force = vec2(
            gradient.y,
            -gradient.x
        ) * curl;


        /*
         * Update velocity.
         */

        vec2 velocity = texture2D(
            uVelocity,
            uv
        ).xy;

        velocity += force *
                    uStrength *
                    uDeltaTime;


        gl_FragColor = vec4(
            velocity,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   05. DIVERGENCE CALCULATION
========================================= */

const DIVERGENCE_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uVelocity;

    uniform vec2 uTexelSize;


    void main() {

        vec2 uv = vUv;

        vec2 left = texture2D(
            uVelocity,
            uv - vec2(uTexelSize.x, 0.0)
        ).xy;

        vec2 right = texture2D(
            uVelocity,
            uv + vec2(uTexelSize.x, 0.0)
        ).xy;

        vec2 bottom = texture2D(
            uVelocity,
            uv - vec2(0.0, uTexelSize.y)
        ).xy;

        vec2 top = texture2D(
            uVelocity,
            uv + vec2(0.0, uTexelSize.y)
        ).xy;


        /*
         * Divergence:
         *
         * div = du/dx + dv/dy
         */

        float divergence = 0.5 * (
            (right.x - left.x) / uTexelSize.x +
            (top.y - bottom.y) / uTexelSize.y
        );


        gl_FragColor = vec4(
            divergence,
            0.0,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   06. PRESSURE SOLVER — JACOBI ITERATION
========================================= */

const PRESSURE_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uPressure;
    uniform sampler2D uDivergence;

    uniform vec2 uTexelSize;


    void main() {

        vec2 uv = vUv;

        float left = texture2D(
            uPressure,
            uv - vec2(uTexelSize.x, 0.0)
        ).x;

        float right = texture2D(
            uPressure,
            uv + vec2(uTexelSize.x, 0.0)
        ).x;

        float bottom = texture2D(
            uPressure,
            uv - vec2(0.0, uTexelSize.y)
        ).x;

        float top = texture2D(
            uPressure,
            uv + vec2(0.0, uTexelSize.y)
        ).x;


        float divergence = texture2D(
            uDivergence,
            uv
        ).x;


        /*
         * Jacobi pressure iteration.
         */

        float dx2 = uTexelSize.x * uTexelSize.x;
        float dy2 = uTexelSize.y * uTexelSize.y;

        float pressure = (
            (left + right) * dy2 +
            (bottom + top) * dx2 -
            divergence * dx2 * dy2
        ) / max(
            2.0 * (dx2 + dy2),
            0.0000001
        );


        gl_FragColor = vec4(
            pressure,
            0.0,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   07. GRADIENT SUBTRACTION
========================================= */

const GRADIENT_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uVelocity;
    uniform sampler2D uPressure;

    uniform vec2 uTexelSize;


    void main() {

        vec2 uv = vUv;

        float left = texture2D(
            uPressure,
            uv - vec2(uTexelSize.x, 0.0)
        ).x;

        float right = texture2D(
            uPressure,
            uv + vec2(uTexelSize.x, 0.0)
        ).x;

        float bottom = texture2D(
            uPressure,
            uv - vec2(0.0, uTexelSize.y)
        ).x;

        float top = texture2D(
            uPressure,
            uv + vec2(0.0, uTexelSize.y)
        ).x;


        /*
         * Pressure gradient.
         */

        vec2 gradient = vec2(
            (right - left) / (2.0 * uTexelSize.x),
            (top - bottom) / (2.0 * uTexelSize.y)
        );


        /*
         * Project velocity onto
         * a divergence-free field.
         */

        vec2 velocity = texture2D(
            uVelocity,
            uv
        ).xy;

        velocity -= gradient;


        gl_FragColor = vec4(
            velocity,
            0.0,
            1.0
        );

    }

`;

/* =========================================
   08. DYE ADVECTION
========================================= */

const DYE_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uDye;
    uniform sampler2D uVelocity;

    uniform vec2 uPointer;
    uniform vec2 uTexelSize;

    uniform vec3 uColor;

    uniform float uDeltaTime;
    uniform float uAspect;

    uniform float uDissipation;
    uniform float uSplatRadius;
    uniform float uSplatStrength;

    uniform float uDiffusion;

    uniform float uPointerActive;

    uniform vec2 uPreviousPointer;  

    float getStrokeDistance(vec2 point) {

        vec2 p = point;
        vec2 start = uPreviousPointer;
        vec2 end = uPointer;

        // Correct the horizontal aspect ratio.
        p.x *= uAspect;
        start.x *= uAspect;
        end.x *= uAspect;

        // Direction of the pointer movement.
        vec2 segment = end - start;

        // Find the closest point on the segment.
        float segmentLength = max(
            dot(segment, segment),
            0.000001
        );

        float t = clamp(
            dot(p - start, segment) / segmentLength,
            0.0,
            1.0
        );

        vec2 closestPoint = start + segment * t;

        return length(p - closestPoint);
    }


   void main() {

    vec2 uv = vUv;

    // =========================================
    // 01. READ VELOCITY
    // =========================================

    vec2 velocity = texture2D(
        uVelocity,
        uv
    ).xy;

    // Prevent extreme velocity values.
    velocity = clamp(
        velocity,
        vec2(-0.5),
        vec2(0.5)
    );


    // =========================================
    // 02. GENTLE ADVECTION
    // =========================================

    float advectionStrength = 0.0;

    vec2 previousUV = uv -
        velocity * uDeltaTime * advectionStrength;

    previousUV = clamp(
        previousUV,
        uTexelSize * 0.5,
        1.0 - uTexelSize * 0.5
    );




    // =========================================
    // 03. READ EXISTING PIGMENT
    // =========================================

    vec4 dye = texture2D(
        uDye,
        previousUV
    );


    // =========================================
    // 04. ORGANIC PIGMENT DIFFUSION
    // =========================================

    vec2 texel = uTexelSize;

    vec4 left = texture2D(
        uDye,
        previousUV - vec2(texel.x, 0.0)
    );

    vec4 right = texture2D(
        uDye,
        previousUV + vec2(texel.x, 0.0)
    );

    vec4 top = texture2D(
        uDye,
        previousUV + vec2(0.0, texel.y)
    );

    vec4 bottom = texture2D(
        uDye,
        previousUV - vec2(0.0, texel.y)
    );


    // Average neighboring pigment.
    vec4 averagePigment = (
        left +
        right +
        top +
        bottom
    ) * 0.25;


    // Blend neighboring pigment into the current pixel.
    dye = mix(
        dye,
        averagePigment,
        uDiffusion
    );


    // =========================================
    // 04. PIGMENT PERSISTENCE
    // =========================================

    dye.a *= pow(
        uDissipation,
        uDeltaTime * 60.0
    );


    // =========================================
    // 05. POINTER STROKE
    // =========================================

    float distanceToPointer = getStrokeDistance(uv);

    float radius = uSplatRadius;

    float splat = exp(
        -(distanceToPointer * distanceToPointer) /
        max(radius * radius, 0.000001)
    );

    splat *= uPointerActive;


    // =========================================
    // 06. PIGMENT INJECTION
    // =========================================

    float deposit = clamp(
        splat * uSplatStrength,
        0.0,
        1.0
    );


    // =========================================
    // 07. COLOR MIXING
    // =========================================

    float newAlpha = deposit +
        dye.a * (1.0 - deposit);

    vec3 oldPigment = dye.rgb * dye.a;

    vec3 newPigment =
        uColor * deposit +
        oldPigment * (1.0 - deposit);


    // =========================================
    // 08. FINAL COLOR
    // =========================================

    vec3 finalColor = newAlpha > 0.0001
        ? newPigment / newAlpha
        : vec3(0.0);


    gl_FragColor = vec4(
        finalColor,
        newAlpha
    );

}

`;

/* =========================================
   09. ADVANCED PIGMENT DISPLAY
========================================= */

const DISPLAY_SHADER = `

    precision highp float;

    varying vec2 vUv;

    uniform sampler2D uDye;

    uniform vec2 uTexelSize;

   uniform float uOpacity;
    uniform float uGranulation;
    uniform float uEdgeDarkening;

    uniform float uTurbulence;
    uniform float uTime;

    uniform float uDensity;
    uniform float uContrast;

   uniform float uEdgeVariation;

    uniform float uDepth;
    uniform float uLayering;

    uniform float uBloom;
    uniform float uBloomStrength;

    uniform float uFineGrain;
    uniform float uMediumGrain;
    uniform float uBroadVariation;

   /*
    * =========================================
    * 01. HASH
    * =========================================
    */

    float hash(vec2 p) {

        return fract(
            sin(dot(p, vec2(127.1, 311.7))) *
            43758.5453
        );

    }


    /*
    * =========================================
    * 02. VALUE NOISE
    * =========================================
    */

    float noise(vec2 p) {

        vec2 i = floor(p);
        vec2 f = fract(p);

        f = f * f * (3.0 - 2.0 * f);

        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));

        return mix(
            mix(a, b, f.x),
            mix(c, d, f.x),
            f.y
        );

    }


    void main() {

        vec2 uv = vUv;

        // -------------------------------------
        // 01. ORGANIC UV DISTORTION
        // -------------------------------------

        float noiseA = noise(uv * 7.0 + uTime * 0.08);
        float noiseB = noise(uv * 15.0 - uTime * 0.05);

        float organicNoise = mix(
            noiseA,
            noiseB,
            0.5
        );

        uv += (organicNoise - 0.5) *
            uTurbulence * 0.012;

        // -------------------------------------
        // 02. SAMPLE PIGMENT
        // -------------------------------------

        vec4 pigment = texture2D(uDye, uv);

        float density = pigment.a;

        // -------------------------------------
        // 03. PIGMENT CONCENTRATION
        // -------------------------------------

        float concentratedDensity = pow(
            clamp(density, 0.0, 1.0),
            0.85
        );

        concentratedDensity *= uDensity;

                // -------------------------------------
        // 04. MULTI-SCALE PIGMENT TEXTURE
        // -------------------------------------

        // Fine grain: tiny pigment particles.
        float fineNoise = noise(
            uv * 220.0
        );

        float fineGrain = mix(
            1.0,
            0.78 + fineNoise * 0.44,
            uFineGrain * uGranulation
        );


        // Medium grain: uneven pigment distribution.
        float mediumNoise = noise(
            uv * 72.0 + vec2(4.7, 9.2)
        );

        float mediumGrain = mix(
            1.0,
            0.76 + mediumNoise * 0.48,
            uMediumGrain
        );


        // Broad variation: cloudy pigment regions.
        float broadNoise = noise(
            uv * 19.0 + vec2(12.4, 3.8)
        );

        float broadGrain = mix(
            1.0,
            0.82 + broadNoise * 0.36,
            uBroadVariation
        );


        // Combine the three scales.
        float pigmentTexture =
            fineGrain *
            mediumGrain *
            broadGrain;


        // Apply texture more strongly to pigment
        // than to nearly transparent boundaries.
        float textureMask = smoothstep(
            0.015,
            0.45,
            density
        );

        pigmentTexture = mix(
            1.0,
            pigmentTexture,
            textureMask
        );

        vec3 inkColor = pigment.rgb * pigmentTexture;

        // -------------------------------------
        // 05. EDGE DARKENING
        // -------------------------------------

        float leftAlpha = texture2D(
            uDye,
            uv - vec2(uTexelSize.x, 0.0)
        ).a;

        float rightAlpha = texture2D(
            uDye,
            uv + vec2(uTexelSize.x, 0.0)
        ).a;

        float topAlpha = texture2D(
            uDye,
            uv + vec2(0.0, uTexelSize.y)
        ).a;

        float bottomAlpha = texture2D(
            uDye,
            uv - vec2(0.0, uTexelSize.y)
        ).a;

        float neighborDensity = (
            leftAlpha +
            rightAlpha +
            topAlpha +
            bottomAlpha
        ) * 0.25;

        float edge = abs(
            density - neighborDensity
        );

        float edgeShade = 1.0 -
            edge * uEdgeDarkening;

        inkColor *= edgeShade;

        // -------------------------------------
        // 06. PIGMENT DEPTH
        // -------------------------------------

        // Thicker pigment receives a subtle,
        // darker and richer appearance.
        float depthAmount = clamp(
            concentratedDensity * uDepth,
            0.0,
            1.0
        );

        float depthNoise = noise(
            uv * 38.0 +
            vec2(uTime * 0.012, -uTime * 0.009)
        );

        float depthShade = mix(
            1.0,
            0.76 + depthNoise * 0.16,
            depthAmount
        );

        inkColor *= depthShade;


        // -------------------------------------
        // 07. PIGMENT LAYERING
        // -------------------------------------

        // Multiple noise scales create subtle
        // overlapping pigment variations.
        float layerNoiseA = noise(
            uv * 24.0 + 3.7
        );

        float layerNoiseB = noise(
            uv * 67.0 - 8.2
        );

        float layerPattern = mix(
            layerNoiseA,
            layerNoiseB,
            0.35
        );

        // Keep the effect strongest inside
        // the pigment rather than outside it.
        float layerAmount = clamp(
            density * uLayering,
            0.0,
            1.0
        );

        float layerVariation = mix(
            1.0,
            0.84 + layerPattern * 0.32,
            layerAmount
        );

        inkColor *= layerVariation;


        // -------------------------------------
        // 06. CONTRAST
        // -------------------------------------

        inkColor = (
            inkColor - 0.5
        ) * uContrast + 0.5;

        // -------------------------------------
        // 07. FINAL ALPHA
        // -------------------------------------

      // -------------------------------------
        // 07. ORGANIC EDGE BREAKUP
        // -------------------------------------

        // Fine-scale noise creates irregular pigment boundaries.
        float edgeNoise = noise(
            uv * 95.0 +
            vec2(uTime * 0.025, -uTime * 0.018)
        );

        // Detect the boundary between dense and sparse pigment.
        float edgeMask = smoothstep(
            0.015,
            0.22,
            edge
        );

        // Keep the center of the pigment relatively stable.
        float breakup = mix(
            1.0,
            0.72 + edgeNoise * 0.56,
            edgeMask * uEdgeVariation
        );

        // Apply the breakup to the pigment density.
        concentratedDensity *= breakup;


        // -------------------------------------
        // 08. FINAL ALPHA
        // -------------------------------------

               // -------------------------------------
        // 10. SOFT PIGMENT BLOOM
        // -------------------------------------

        float alpha = clamp(
            concentratedDensity * uOpacity,
            0.0,
            1.0
        );

        // Sample pigment around the current pixel.
        // The first ring captures nearby pigment.
        vec2 bloomOffset = uTexelSize * uBloom;

        float bloomInner = 0.0;

        bloomInner += texture2D(
            uDye,
            uv + vec2(bloomOffset.x, 0.0)
        ).a;

        bloomInner += texture2D(
            uDye,
            uv - vec2(bloomOffset.x, 0.0)
        ).a;

        bloomInner += texture2D(
            uDye,
            uv + vec2(0.0, bloomOffset.y)
        ).a;

        bloomInner += texture2D(
            uDye,
            uv - vec2(0.0, bloomOffset.y)
        ).a;

        bloomInner *= 0.25;


        // The second ring creates a softer,
        // wider atmospheric transition.
        vec2 outerOffset = bloomOffset * 2.0;

        float bloomOuter = 0.0;

        bloomOuter += texture2D(
            uDye,
            uv + vec2(outerOffset.x, 0.0)
        ).a;

        bloomOuter += texture2D(
            uDye,
            uv - vec2(outerOffset.x, 0.0)
        ).a;

        bloomOuter += texture2D(
            uDye,
            uv + vec2(0.0, outerOffset.y)
        ).a;

        bloomOuter += texture2D(
            uDye,
            uv - vec2(0.0, outerOffset.y)
        ).a;

        bloomOuter *= 0.25;


        // Combine both sampling rings.
        float bloomDensity = mix(
            bloomInner,
            bloomOuter,
            0.35
        );

        // Avoid adding a halo over the solid
        // center of the pigment.
        bloomDensity *= 1.0 - smoothstep(
            0.05,
            0.65,
            density
        );

        float bloomAlpha = clamp(
            bloomDensity *
            uBloomStrength *
            uOpacity,
            0.0,
            0.35
        );

        // Preserve the original pigment alpha
        // while extending its soft outer boundary.
        alpha = max(alpha, bloomAlpha);


        // -------------------------------------
        // 11. FINAL OUTPUT
        // -------------------------------------

        gl_FragColor = vec4(
            inkColor,
            alpha
        );
    }
`;

/* =========================================
   10. FLUID ENGINE
========================================= */

export class FluidEngine {
    constructor(canvas) {
        this.canvas = canvas;

        this.pointer = null;
        this.color = null;

        this.width = 1;
        this.height = 1;

        this.time = 0;
        this.lastTime = 0;

        this.running = false;

        this.resolution = 512;
        this.pressureIterations = 16;

        this.quality = "medium";
        this.vorticityStrength = 0.5;

        /*
         * Pigment appearance.
         */

        this.pigment = {
            opacity: 1.0,

            // Color concentration.
            density: 1.25,

            // Fine pigment texture.
            granulation: 0.45,

            // Darker pigment near ink boundaries.
            edgeDarkening: 0.65,

            // Organic variation.
            turbulence: 0.35,

            // Pigment diffusion strength.
            diffusion: 0.08,

            // Concentration contrast.
            contrast: 1.15,

            // New: organic pigment boundary variation.
            edgeVariation: 0.35,

            depth: 0.35,
            layering: 0.25,

            // Soft pigment halo.
            bloom: 3.0,

            // Visibility of the halo.
            bloomStrength: 0.35,

            // Multi-scale pigment texture.
            fineGrain: 0.15,
            mediumGrain: 0.18,
            broadVariation: 0.12,
        };

        this.interaction = {
            intensity: 0,
            targetIntensity: 0,

            injection: 1,
            targetInjection: 1,

            radius: 1,
            targetRadius: 1,
        };

        // =========================================
        // MULTIPLE VORTEX SOURCES
        // =========================================

        this.vortexSources = [];

        this.maxVortexSources = CONFIG.vortex.maxSources;

        for (let i = 0; i < this.maxVortexSources; i++) {
            this.vortexSources.push({
                x: 0.5,
                y: 0.5,

                velocityX: 0,
                velocityY: 0,

                strength: 0,

                active: false,
            });
        }

        this.activeVortexIndex = 0;

        this.velocityTargets = [];
        this.dyeTargets = [];
        this.pressureTargets = [];

        this.divergenceTarget = null;
        this.curlTarget = null;

        this.velocityIndex = 0;
        this.dyeIndex = 0;
        this.pressureIndex = 0;

        this.initialize();
    }

    /* =====================================
   ADAPTIVE QUALITY DETECTION
===================================== */

    configureQuality() {
        const performanceConfig = CONFIG.performance;

        if (!performanceConfig.adaptiveQuality) {
            this.quality = "medium";
        } else {
            const cores = navigator.hardwareConcurrency || 4;

            const screenWidth = window.innerWidth;

            const isMobile = window.matchMedia("(pointer: coarse)").matches;

            let quality = "medium";

            // =====================================
            // LOW PERFORMANCE DEVICES
            // =====================================

            if (isMobile || cores <= 4) {
                quality = "low";
            }

            // =====================================
            // HIGH PERFORMANCE DEVICES
            // =====================================
            else if (cores >= 8 && screenWidth >= 1440) {
                quality = "high";
            }

            this.quality = quality;
        }

        // =====================================
        // APPLY QUALITY PROFILE
        // =====================================

        const profile = performanceConfig.profiles[this.quality];

        this.resolution = profile.resolution;

        this.pressureIterations = profile.pressureIterations;

        console.log(
            `[CHROMA] Quality: ${this.quality.toUpperCase()} | ` +
                `${this.resolution}x${this.resolution} | ` +
                `${this.pressureIterations} pressure iterations`,
        );
    }

    /* =====================================
       INITIALIZE
    ===================================== */

    initialize() {
        // Choose simulation quality first.
        this.configureQuality();

        this.createRenderer();

        this.createScene();

        this.createRenderTargets();

        this.createMaterials();

        this.resize();

        this.running = true;

        console.log("[CHROMA] Advanced fluid engine initialized.");
    }

    /* =====================================
       RENDERER
    ===================================== */
    createRenderer() {
        try {
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: CONFIG.three.antialias,
                alpha: true,
                powerPreference: "high-performance",
                failIfMajorPerformanceCaveat: false,
            });

            this.renderer.setPixelRatio(
                Math.min(
                    window.devicePixelRatio || 1,
                    CONFIG.three.pixelRatioLimit,
                ),
            );

            this.renderer.setClearColor(0x000000, 0);
            this.renderer.autoClear = true;

            const gl = this.renderer.getContext();

            console.log("[CHROMA] WebGL context created.");

            console.log("[CHROMA] GPU:", gl.getParameter(gl.RENDERER));

            console.log("[CHROMA] WebGL:", gl.getParameter(gl.VERSION));

            const isWebGL2 = this.renderer.capabilities.isWebGL2;

            const floatColorBuffer = isWebGL2
                ? gl.getExtension("EXT_color_buffer_float")
                : gl.getExtension("EXT_color_buffer_half_float");

            if (!floatColorBuffer) {
                console.warn(
                    "[CHROMA] Half-float color buffer support unavailable.",
                );
            }
        } catch (error) {
            console.error(
                "[CHROMA] WebGL renderer initialization failed:",
                error,
            );

            throw new Error(
                "CHROMA requires a working WebGL context. Check browser GPU settings.",
            );
        }
    }

    /* =====================================
       SCENE
    ===================================== */

    createScene() {
        this.scene = new THREE.Scene();

        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

        this.geometry = new THREE.PlaneGeometry(2, 2);

        this.mesh = new THREE.Mesh(
            this.geometry,
            new THREE.MeshBasicMaterial(),
        );

        this.scene.add(this.mesh);
    }

    /* =====================================
       RENDER TARGET FACTORY
    ===================================== */

    createTarget() {
        return new THREE.WebGLRenderTarget(
            this.resolution,
            this.resolution,

            {
                format: THREE.RGBAFormat,

                type: THREE.HalfFloatType,

                minFilter: THREE.LinearFilter,

                magFilter: THREE.LinearFilter,

                wrapS: THREE.ClampToEdgeWrapping,

                wrapT: THREE.ClampToEdgeWrapping,

                depthBuffer: false,

                stencilBuffer: false,
            },
        );
    }

    /* =====================================
       CLEAR TARGET
    ===================================== */

    clearTarget(target) {
        this.renderer.setRenderTarget(target);

        this.renderer.setClearColor(0x000000, 0);

        this.renderer.clear(true, false, false);

        this.renderer.setRenderTarget(null);
    }

    /* =====================================
       RENDER TARGETS
    ===================================== */

    createRenderTargets() {
        /*
         * Velocity buffers.
         */

        this.velocityTargets = [this.createTarget(), this.createTarget()];

        /*
         * Dye buffers.
         */

        this.dyeTargets = [this.createTarget(), this.createTarget()];

        /*
         * Pressure buffers.
         */

        this.pressureTargets = [this.createTarget(), this.createTarget()];

        /*
         * Single-pass fields.
         */

        this.divergenceTarget = this.createTarget();

        this.curlTarget = this.createTarget();

        /*
         * Reset ping-pong indices.
         */

        this.velocityIndex = 0;
        this.dyeIndex = 0;
        this.pressureIndex = 0;

        /*
         * Initialize all simulation textures.
         */

        this.velocityTargets.forEach((target) => this.clearTarget(target));

        this.dyeTargets.forEach((target) => this.clearTarget(target));

        this.pressureTargets.forEach((target) => this.clearTarget(target));

        this.clearTarget(this.divergenceTarget);

        this.clearTarget(this.curlTarget);
    }

    /* =====================================
       SHARED UNIFORMS
    ===================================== */

    createTexelSize() {
        return new THREE.Vector2(
            1 / this.resolution,

            1 / this.resolution,
        );
    }

    /* =====================================
       SHADER MATERIALS
    ===================================== */

    createMaterials() {
        const texelSize = this.createTexelSize();

        this.texelSize = texelSize.clone();

        /*
         * VELOCITY ADVECTION
         */

        this.velocityMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: VELOCITY_SHADER,

            uniforms: {
                uVelocity: { value: null },

                uPointer: {
                    value: new THREE.Vector2(-1, -1),
                },

                uPointerVelocity: {
                    value: new THREE.Vector2(0, 0),
                },

                uTexelSize: {
                    value: texelSize.clone(),
                },

                uDeltaTime: { value: 0 },

                uTime: { value: 0 },

                uAspect: { value: 1 },

                uDissipation: { value: 0.997 },

                uSplatRadius: { value: 0.065 },

                uVortexStrength: {
                    value: CONFIG.vortex.strength,
                },
                uVortexRadius: {
                    value: CONFIG.vortex.radius,
                },

                uVortexPositions: {
                    value: Array.from(
                        { length: CONFIG.vortex.maxSources },
                        () => new THREE.Vector2(0.5, 0.5),
                    ),
                },
                uVortexVelocities: {
                    value: Array.from(
                        { length: CONFIG.vortex.maxSources },
                        () => new THREE.Vector2(0, 0),
                    ),
                },
                uVortexStrengths: {
                    value: new Float32Array(CONFIG.vortex.maxSources),
                },

                uPreviousPointer: {
                    value: new THREE.Vector2(-1, -1),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * CURL CALCULATION
         */

        this.curlMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: CURL_SHADER,

            uniforms: {
                uVelocity: { value: null },

                uTexelSize: {
                    value: texelSize.clone(),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * VORTICITY CONFINEMENT
         */

        this.vorticityMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: VORTICITY_SHADER,

            uniforms: {
                uVelocity: { value: null },

                uCurl: { value: null },

                uTexelSize: {
                    value: texelSize.clone(),
                },

                uDeltaTime: { value: 0 },

                uStrength: {
                    value: this.vorticityStrength,
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * DIVERGENCE
         */

        this.divergenceMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: DIVERGENCE_SHADER,

            uniforms: {
                uVelocity: { value: null },

                uTexelSize: {
                    value: texelSize.clone(),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * PRESSURE SOLVER
         */

        this.pressureMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: PRESSURE_SHADER,

            uniforms: {
                uPressure: { value: null },

                uDivergence: { value: null },

                uTexelSize: {
                    value: texelSize.clone(),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * GRADIENT SUBTRACTION
         */

        this.gradientMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: GRADIENT_SHADER,

            uniforms: {
                uVelocity: { value: null },

                uPressure: { value: null },

                uTexelSize: {
                    value: texelSize.clone(),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * DYE SIMULATION
         */

        this.dyeMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: DYE_SHADER,

            uniforms: {
                uDye: { value: null },

                uVelocity: { value: null },

                uPointer: {
                    value: new THREE.Vector2(-1, -1),
                },

                uTexelSize: {
                    value: texelSize.clone(),
                },

                uColor: {
                    value: new THREE.Vector3(1, 1, 1),
                },

                uDeltaTime: { value: 0 },

                uAspect: { value: 1 },

                uDissipation: { value: 0.997 },

                // Pigment diffusion.
                uDiffusion: {
                    value: this.pigment.diffusion,
                },

                uSplatRadius: { value: 0.025 },
                uSplatStrength: { value: 0.9 },

                uPointerActive: { value: 0 },

                uPreviousPointer: {
                    value: new THREE.Vector2(-1, -1),
                },
            },

            depthTest: false,
            depthWrite: false,
        });

        /*
         * =========================================
         * ADVANCED PIGMENT DISPLAY
         * =========================================
         */

        this.displayMaterial = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,

            fragmentShader: DISPLAY_SHADER,

            transparent: true,

            blending: THREE.NormalBlending,

            uniforms: {
                uDye: {
                    value: null,
                },

                uOpacity: {
                    value: this.pigment.opacity,
                },

                uGranulation: {
                    value: this.pigment.granulation,
                },

                uEdgeDarkening: {
                    value: this.pigment.edgeDarkening,
                },

                uTurbulence: {
                    value: this.pigment.turbulence,
                },

                uTime: {
                    value: 0,
                },

                uDensity: {
                    value: this.pigment.density,
                },

                uContrast: {
                    value: this.pigment.contrast,
                },

                uTexelSize: {
                    value: this.texelSize.clone(),
                },

                uEdgeVariation: {
                    value: this.pigment.edgeVariation,
                },

                uDepth: {
                    value: this.pigment.depth,
                },
                uLayering: {
                    value: this.pigment.layering,
                },

                uBloom: {
                    value: this.pigment.bloom,
                },
                uBloomStrength: {
                    value: this.pigment.bloomStrength,
                },

                uFineGrain: {
                    value: this.pigment.fineGrain,
                },
                uMediumGrain: {
                    value: this.pigment.mediumGrain,
                },
                uBroadVariation: {
                    value: this.pigment.broadVariation,
                },
            },

            depthTest: false,

            depthWrite: false,
        });
    }

    /* =========================================
    MULTIPLE VORTEX MEMORY
    ========================================= */

    updateVortexMemory(deltaTime) {
        if (!this.pointer) return;

        const sources = this.vortexSources;
        const pointer = this.pointer;

        const movement = Math.hypot(pointer.velocityX, pointer.velocityY);

        const isMoving = pointer.active && movement > CONFIG.vortex.minMovement;

        const response =
            1.0 - Math.pow(1.0 - CONFIG.vortex.response, deltaTime * 60.0);

        // =========================================
        // 01. DECAY ALL EXISTING SOURCES
        // =========================================

        const decay = Math.pow(CONFIG.vortex.memory, deltaTime * 60.0);

        for (const source of sources) {
            if (!source.active) continue;

            source.strength *= decay;

            source.velocityX *= decay;

            source.velocityY *= decay;

            if (source.strength < CONFIG.vortex.sourceThreshold) {
                source.strength = 0;

                source.velocityX = 0;

                source.velocityY = 0;

                source.active = false;
            }
        }

        // =========================================
        // 02. FIND OR CREATE CURRENT SOURCE
        // =========================================

        if (!isMoving) return;

        let source = sources[this.activeVortexIndex];

        const x = pointer.x / this.width;
        const y = 1.0 - pointer.y / this.height;

        // Create a new source when the pointer
        // has moved significantly from the previous one.

        const dx = (x - source.x) * (this.width / this.height);
        const dy = y - source.y;

        const distance = Math.hypot(dx, dy);

        if (!source.active || distance > 0.055) {
            this.activeVortexIndex =
                (this.activeVortexIndex + 1) % this.maxVortexSources;

            source = sources[this.activeVortexIndex];

            source.x = x;
            source.y = y;

            source.velocityX = 0;
            source.velocityY = 0;

            source.strength = 0;

            source.active = true;
        }

        // =========================================
        // 03. UPDATE SOURCE DIRECTION
        // =========================================

        const targetVelocityX = (pointer.velocityX * 60.0) / this.width;

        const targetVelocityY = (-pointer.velocityY * 60.0) / this.height;

        source.velocityX += (targetVelocityX - source.velocityX) * response;

        source.velocityY += (targetVelocityY - source.velocityY) * response;

        // =========================================
        // 04. UPDATE SOURCE STRENGTH
        // =========================================

        const targetStrength = Math.min(movement / 8.0, 1.0);

        source.strength += (targetStrength - source.strength) * response;

        // =========================================
        // 05. UPDATE SOURCE POSITION
        // =========================================

        source.x += (x - source.x) * response;
        source.y += (y - source.y) * response;

        source.active = true;
    }

    /* =====================================
       RENDER PASS
    ===================================== */

    renderPass(material, target) {
        this.mesh.material = material;

        this.renderer.setRenderTarget(target);

        this.renderer.render(this.scene, this.camera);
    }

    /* =====================================
       11. VELOCITY ADVECTION
    ===================================== */

    updateVelocity(deltaTime) {
        const source = this.velocityTargets[this.velocityIndex];

        const destinationIndex = 1 - this.velocityIndex;

        const destination = this.velocityTargets[destinationIndex];

        this.velocityMaterial.uniforms.uVelocity.value = source.texture;

        this.velocityMaterial.uniforms.uDeltaTime.value = deltaTime;

        this.velocityMaterial.uniforms.uTime.value = this.time;

        this.velocityMaterial.uniforms.uAspect.value = this.width / this.height;

        this.renderPass(this.velocityMaterial, destination);

        this.velocityIndex = destinationIndex;
    }

    /* =====================================
       12. CURL CALCULATION
    ===================================== */

    calculateCurl() {
        const velocity = this.velocityTargets[this.velocityIndex];

        this.curlMaterial.uniforms.uVelocity.value = velocity.texture;

        this.renderPass(this.curlMaterial, this.curlTarget);
    }

    /* =====================================
       13. VORTICITY CONFINEMENT
    ===================================== */

    applyVorticity(deltaTime) {
        const source = this.velocityTargets[this.velocityIndex];

        const destinationIndex = 1 - this.velocityIndex;

        const destination = this.velocityTargets[destinationIndex];

        this.vorticityMaterial.uniforms.uVelocity.value = source.texture;

        this.vorticityMaterial.uniforms.uCurl.value = this.curlTarget.texture;

        this.vorticityMaterial.uniforms.uDeltaTime.value = deltaTime;

        this.renderPass(this.vorticityMaterial, destination);

        this.velocityIndex = destinationIndex;
    }

    /* =====================================
       14. DIVERGENCE
    ===================================== */

    calculateDivergence() {
        const velocity = this.velocityTargets[this.velocityIndex];

        this.divergenceMaterial.uniforms.uVelocity.value = velocity.texture;

        this.renderPass(this.divergenceMaterial, this.divergenceTarget);
    }

    /* =====================================
       15. PRESSURE SOLVER
    ===================================== */

    solvePressure() {
        const divergence = this.divergenceTarget.texture;

        this.pressureMaterial.uniforms.uDivergence.value = divergence;

        /*
         * Jacobi iterations.
         *
         * Each iteration reads the previous
         * pressure texture and writes into
         * the other pressure texture.
         */

        for (let i = 0; i < this.pressureIterations; i++) {
            const source = this.pressureTargets[this.pressureIndex];

            const destinationIndex = 1 - this.pressureIndex;

            const destination = this.pressureTargets[destinationIndex];

            this.pressureMaterial.uniforms.uPressure.value = source.texture;

            this.renderPass(this.pressureMaterial, destination);

            this.pressureIndex = destinationIndex;
        }
    }

    /* =====================================
       16. VELOCITY PROJECTION
    ===================================== */

    projectVelocity() {
        const source = this.velocityTargets[this.velocityIndex];

        const destinationIndex = 1 - this.velocityIndex;

        const destination = this.velocityTargets[destinationIndex];

        const pressure = this.pressureTargets[this.pressureIndex];

        this.gradientMaterial.uniforms.uVelocity.value = source.texture;

        this.gradientMaterial.uniforms.uPressure.value = pressure.texture;

        this.renderPass(this.gradientMaterial, destination);

        this.velocityIndex = destinationIndex;
    }

    /* =====================================
       17. DYE SIMULATION
    ===================================== */

    updateDye(deltaTime) {
        const source = this.dyeTargets[this.dyeIndex];

        const destinationIndex = 1 - this.dyeIndex;

        const destination = this.dyeTargets[destinationIndex];

        const velocity = this.velocityTargets[this.velocityIndex];

        this.dyeMaterial.uniforms.uDye.value = source.texture;

        this.dyeMaterial.uniforms.uVelocity.value = velocity.texture;

        this.dyeMaterial.uniforms.uDeltaTime.value = deltaTime;

        this.dyeMaterial.uniforms.uAspect.value = this.width / this.height;

        this.renderPass(this.dyeMaterial, destination);

        this.dyeIndex = destinationIndex;
    }

    /* =====================================
       18. POINTER INPUT
    ===================================== */

    setInput(pointer, color) {
        this.pointer = pointer;

        this.color = color;
    }

    updateInput() {
        if (!this.pointer || !this.color) return;

        const pointer = this.pointer;

        /*
         * Current pointer position.
         */

        const x = pointer.x / this.width;
        const y = 1.0 - pointer.y / this.height;

        /*
         * Previous pointer position.
         */

        const previousPointer = new THREE.Vector2(
            pointer.previousX / this.width,
            1.0 - pointer.previousY / this.height,
        );

        /*
         * Screen aspect ratio.
         */

        const aspect = this.width / this.height;

        /*
         * VELOCITY INPUT
         */

        this.velocityMaterial.uniforms.uPointer.value.set(x, y);

        this.velocityMaterial.uniforms.uPreviousPointer.value.copy(
            previousPointer,
        );

        this.velocityMaterial.uniforms.uAspect.value = aspect;

        /*
         * DYE INPUT
         */

        this.dyeMaterial.uniforms.uPointer.value.set(x, y);

        this.dyeMaterial.uniforms.uPreviousPointer.value.copy(previousPointer);

        this.dyeMaterial.uniforms.uAspect.value = aspect;

        /*
         * Pointer velocity.
         */

        this.velocityMaterial.uniforms.uPointerVelocity.value.set(
            ((pointer.velocityX * 60) / this.width) * 4.0,
            ((-pointer.velocityY * 60) / this.height) * 4.0,
        );

        /*
         * Sampled background color.
         */

        this.dyeMaterial.uniforms.uColor.value.set(
            this.color.r / 255,
            this.color.g / 255,
            this.color.b / 255,
        );

        /*
         * Pointer activity.
         */

        this.dyeMaterial.uniforms.uPointerActive.value = pointer.active
            ? 1.0
            : 0.0;

        const interaction = this.interaction;

        this.dyeMaterial.uniforms.uSplatStrength.value =
            CONFIG.dye.splatStrength *
            interaction.intensity *
            interaction.injection;

        this.dyeMaterial.uniforms.uSplatRadius.value =
            CONFIG.dye.splatRadius * interaction.radius;

        // =========================================
        // MULTIPLE VORTEX INPUT
        // =========================================

        const sources = this.vortexSources;

        const uniforms = this.velocityMaterial.uniforms;

        for (let i = 0; i < this.maxVortexSources; i++) {
            const source = sources[i];

            uniforms.uVortexPositions.value[i].set(source.x, source.y);

            uniforms.uVortexVelocities.value[i].set(
                source.velocityX,
                source.velocityY,
            );

            uniforms.uVortexStrengths.value[i] = source.strength;
        }
    }

    /* =========================================
    19. FINAL PIGMENT DISPLAY
    ========================================= */

    render() {
        const dye = this.dyeTargets[this.dyeIndex];

        this.displayMaterial.uniforms.uDye.value = dye.texture;
        this.displayMaterial.uniforms.uTime.value = this.time;

        this.mesh.material = this.displayMaterial;

        this.renderer.setRenderTarget(null);

        this.renderer.setClearColor(0x000000, 0);

        this.renderer.clear(true, true, true);

        const displayUniforms = this.displayMaterial.uniforms;

        displayUniforms.uTime.value = this.time;
        displayUniforms.uDensity.value = this.pigment.density;
        displayUniforms.uGranulation.value = this.pigment.granulation;
        displayUniforms.uEdgeDarkening.value = this.pigment.edgeDarkening;
        displayUniforms.uTurbulence.value = this.pigment.turbulence;
        displayUniforms.uContrast.value = this.pigment.contrast;
        displayUniforms.uOpacity.value = this.pigment.opacity;

        displayUniforms.uEdgeVariation.value = this.pigment.edgeVariation;
        displayUniforms.uDepth.value = this.pigment.depth;
        displayUniforms.uLayering.value = this.pigment.layering;

        displayUniforms.uBloom.value = this.pigment.bloom;
        displayUniforms.uBloomStrength.value = this.pigment.bloomStrength;

        displayUniforms.uFineGrain.value = this.pigment.fineGrain;
        displayUniforms.uMediumGrain.value = this.pigment.mediumGrain;
        displayUniforms.uBroadVariation.value = this.pigment.broadVariation;

        displayUniforms.uGranulation.value = this.pigment.granulation;

        this.renderer.render(this.scene, this.camera);
    }

    /* =========================================
   INTERACTION CONTROLLER
========================================= */

    updateInteraction(deltaTime) {
        const pointer = this.pointer;

        if (!pointer || !pointer.active) {
            this.interaction.targetIntensity = 0;

            this.interaction.targetInjection = CONFIG.interaction.slowInjection;

            this.interaction.targetRadius = CONFIG.interaction.slowRadius;
        } else {
            const speed = pointer.speed;

            const cfg = CONFIG.interaction;

            const movement = THREE.MathUtils.clamp(speed / cfg.maxSpeed, 0, 1);

            const isMoving = speed > cfg.idleThreshold;

            this.interaction.targetIntensity = isMoving
                ? THREE.MathUtils.clamp(speed / cfg.activationSpeed, 0, 1)
                : 0;

            this.interaction.targetInjection = THREE.MathUtils.lerp(
                cfg.slowInjection,
                cfg.fastInjection,
                movement,
            );

            this.interaction.targetRadius = THREE.MathUtils.lerp(
                cfg.slowRadius,
                cfg.fastRadius,
                movement,
            );
        }

        const smoothing =
            1.0 - Math.pow(1.0 - CONFIG.interaction.smoothing, deltaTime * 60);

        this.interaction.intensity = THREE.MathUtils.lerp(
            this.interaction.intensity,
            this.interaction.targetIntensity,
            smoothing,
        );

        this.interaction.injection = THREE.MathUtils.lerp(
            this.interaction.injection,
            this.interaction.targetInjection,
            smoothing,
        );

        this.interaction.radius = THREE.MathUtils.lerp(
            this.interaction.radius,
            this.interaction.targetRadius,
            smoothing,
        );
    }

    /* =====================================
       20. UPDATE PIPELINE
    ===================================== */

    update(time = performance.now()) {
        if (!this.running) return;

        const rawDelta = this.lastTime ? (time - this.lastTime) / 1000 : 1 / 60;

        this.lastTime = time;

        /*
         * Avoid unstable simulation steps
         * after tab switching or frame drops.
         */

        const deltaTime = Math.min(Math.max(rawDelta, 0.001), 1 / 30);

        this.time += deltaTime;

        this.updateVortexMemory(deltaTime);

        this.updateInteraction(deltaTime);

        this.updateInput();

        /*
         * 02 — Velocity advection.
         */

        this.updateVelocity(deltaTime);

        /*
         * 03 — Calculate curl.
         */

        this.calculateCurl();

        /*
         * 04 — Restore swirling motion.
         */

        this.applyVorticity(deltaTime);

        /*
         * 05 — Calculate divergence.
         */

        this.calculateDivergence();

        /*
         * 06 — Solve pressure.
         */

        this.solvePressure();

        /*
         * 07 — Remove divergence.
         */

        this.projectVelocity();

        /*
         * 08 — Advect and inject dye.
         */

        this.updateDye(deltaTime);

        /*
         * 09 — Display final result.
         */

        this.render();
    }

    /* =====================================
       21. RESIZE
    ===================================== */

    resize() {
        this.width = window.innerWidth;

        this.height = window.innerHeight;

        this.renderer.setSize(this.width, this.height, false);

        const aspect = this.width / this.height;

        if (this.velocityMaterial) {
            this.velocityMaterial.uniforms.uAspect.value = aspect;
        }

        if (this.dyeMaterial) {
            this.dyeMaterial.uniforms.uAspect.value = aspect;
        }
    }

    /* =====================================
       22. CLEANUP
    ===================================== */

    destroy() {
        this.running = false;

        /*
         * Dispose simulation targets.
         */

        this.velocityTargets.forEach((target) => target.dispose());

        this.dyeTargets.forEach((target) => target.dispose());

        this.pressureTargets.forEach((target) => target.dispose());

        this.divergenceTarget?.dispose();

        this.curlTarget?.dispose();

        /*
         * Dispose shader materials.
         */

        this.velocityMaterial.dispose();

        this.curlMaterial.dispose();

        this.vorticityMaterial.dispose();

        this.divergenceMaterial.dispose();

        this.pressureMaterial.dispose();

        this.gradientMaterial.dispose();

        this.dyeMaterial.dispose();

        this.displayMaterial.dispose();

        /*
         * Dispose geometry.
         */

        this.geometry.dispose();

        /*
         * Dispose renderer.
         */

        this.renderer.dispose();

        console.log("[CHROMA] Advanced fluid engine destroyed.");
    }
}
