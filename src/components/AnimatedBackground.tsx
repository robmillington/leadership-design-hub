/* Tuning is exported from this file on purpose, next to the field that reads it. */
/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from "react";
import { shouldRunFluid, type FluidTuning } from "./fluidConfig";

/**
 * Ambient field. These are the knobs:
 * density       — particle count. Lower leaves more air between them.
 * fadeSeconds   — how quickly a cursor trail disappears (about one second).
 * intensity     — dye strength. Keep it low so type stays quiet.
 * ambient       — idle drift when the pointer is still. 0 is frozen.
 * splatRadius   — cursor splash size, as a fraction of the view.
 * force         — how strongly the cursor stirs the field.
 * centerCalm    — how much of the effect shows behind the text column (0–1).
 * particleSize  — soft dot diameter, in CSS pixels.
 * maxDpr        — cap on the canvas backing-store scale.
 * colours       — slate, stone and mist, separate for light and dark.
 */
export const FLUID: FluidTuning = {
  density: 34,
  fadeSeconds: 0.8,
  intensity: 0.7,
  ambient: 0.35,
  splatRadius: 0.12,
  force: 0.32,
  centerCalm: 0.22,
  particleSize: 14,
  maxDpr: 1.5,
  simScale: 0.38,
  maxSimResolution: 256,
  colors: {
    light: {
      dye: [
        [0.45, 0.52, 0.6],
        [0.58, 0.52, 0.46],
        [0.48, 0.56, 0.58],
      ],
      particle: [0.33, 0.4, 0.5],
    },
    dark: {
      dye: [
        [0.62, 0.7, 0.8],
        [0.74, 0.68, 0.6],
        [0.58, 0.72, 0.74],
      ],
      particle: [0.7, 0.76, 0.84],
    },
  },
};

export function AnimatedBackground() {
  const [runFluid, setRunFluid] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(pointer: fine) and (min-width: 768px)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setRunFluid(
        shouldRunFluid({
          reducedMotion: motion.matches,
          finePointer: window.matchMedia("(pointer: fine)").matches,
          viewportWidth: window.innerWidth,
        }) && desktop.matches
      );
    };
    update();
    desktop.addEventListener("change", update);
    motion.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      desktop.removeEventListener("change", update);
      motion.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className="ambient-field" aria-hidden="true">
      <div className="ambient-wash" />
      {runFluid ? <FluidCanvas /> : null}
    </div>
  );
}

function FluidCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let destroyed = false;
    let idleId: number | null = null;
    let timerId: number | null = null;
    let cleanup = () => {};

    const start = () => {
      void import("./fluidField").then(({ mountFluid }) => {
        if (destroyed || !canvas.isConnected) return;
        try {
          const handle = mountFluid(canvas, FLUID);
          cleanup = () => handle.destroy();
        } catch (error) {
          canvas.dataset.ready = "false";
          console.warn("Ambient field unavailable, using the static wash.", error);
        }
      });
    };

    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(start, { timeout: 900 });
    } else {
      timerId = window.setTimeout(start, 280);
    }

    return () => {
      destroyed = true;
      if (idleId != null) window.cancelIdleCallback(idleId);
      if (timerId != null) window.clearTimeout(timerId);
      cleanup();
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-canvas" />;
}
