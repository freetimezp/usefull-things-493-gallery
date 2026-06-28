import { images } from "../assets/js/assets";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const Gallery = () => {
    const containerRef = useRef(null);

    useGSAP(
        () => {
            const cards = gsap.utils.toArray(".stack-card");

            const STACK_OFFSET = 125;
            const SCALE_STEP = 0.15;

            let iteration = 0;

            const total = images.length;
            const updateStack = (virtualProgress) => {
                const current = virtualProgress * total;

                cards.forEach((card, index) => {
                    let relative = ((index - current + total / 2) % total) - total / 2;

                    if (relative < -total / 2) {
                        relative += total;
                    }

                    let y = 700;
                    let scale = 1;
                    let opacity = 0;

                    let zIndex =
                        relative > 0 ? 100 + Math.round((1 - relative) * 10) : 100 - Math.abs(Math.round(relative));

                    if (relative >= -3 && relative <= 1) {
                        opacity = 1;

                        if (relative <= 0) {
                            const depth = Math.abs(relative);

                            y = -depth * STACK_OFFSET;
                            scale = 1 - depth * SCALE_STEP;
                        } else {
                            y = relative * 500;
                            scale = 1;
                        }
                    } else if (relative < -3) {
                        const fadeProgress = gsap.utils.clamp(0, 1, Math.abs(relative + 3));

                        y = -3 * STACK_OFFSET;
                        scale = 1 - 3 * SCALE_STEP;
                        opacity = 1 - fadeProgress;
                    }

                    gsap.set(card, {
                        y: y,
                        scale: scale,
                        opacity: opacity,
                        zIndex: zIndex,
                    });
                });
            };

            const trigger = ScrollTrigger.create({
                trigger: containerRef.current,
                start: 0,
                end: "+=3000",
                pin: true,
                scrub: 2,

                onUpdate: (self) => {
                    if (self.progress > 0.99 && self.direction > 0 && !self.wrapping) {
                        iteration++;

                        self.wrapping = true;
                        self.scroll(self.start + 2);
                    } else if (self.progress < 0.01 && self.direction < 0 && !self.wrapping) {
                        iteration--;

                        self.wrapping = true;
                        self.scroll(self.end - 2);
                    } else {
                        const virtualProgress = iteration + self.progress;

                        updateStack(virtualProgress);

                        self.wrapping = false;
                    }
                },
            });

            updateStack(0);

            return () => {
                trigger.kill();
            };
        },
        { scope: containerRef }
    );

    return (
        <section ref={containerRef} className="relative h-screen overflow-hidden bg-[#ffb374]">
            <div className="relative h-full w-full flex items-center justify-center">
                {images.map((item, index) => (
                    <div
                        key={index}
                        className="stack-card rounded-4xl absolute w-[85vw] top-[50%] aspect-16/10 overflow-hidden will-change-transform"
                    >
                        <img
                            src={item.image}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                            draggable={false}
                            decoding="async"
                        />
                    </div>
                ))}
            </div>
        </section>
    );
};

export default Gallery;
