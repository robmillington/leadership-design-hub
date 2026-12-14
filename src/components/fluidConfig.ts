export interface FluidPalette {
  /** Cursor dye, rgb channels in 0–1. */
  dye: [number, number, number][];
  /** Particle colour, rgb in 0–1. */
  particle: [number, number, number];
}

export interface FluidTuning {
  /** Particle count. Lower leaves more space. */
  density: number;
  /** Seconds until a cursor trail is essentially gone. */
  fadeSeconds: number;
  /** Dye strength. Keep this low. */
  intensity: number;
  /** Idle drift. 0 is still. */
  ambient: number;
  /** Cursor splash size, as a fraction of the view. */
  splatRadius: number;
  /** How hard pointer movement stirs the field. */
  force: number;
  /** How much of the effect remains behind the text column, 0–1. */
  centerCalm: number;
  /** Particle diameter in CSS pixels. */
  particleSize: number;
  /** Caps the canvas device-pixel ratio. */
  maxDpr: number;
  /** Simulation resolution relative to the CSS size. */
  simScale: number;
  /** Longest simulation edge, in texels. */
  maxSimResolution: number;
  colors: { light: FluidPalette; dark: FluidPalette };
}

/** After `fadeSeconds`, a trail is about 3% of the strength it was born with. */
export function trailDissipation(dt: number, fadeSeconds: number): number {
  const fade = Math.max(0.05, fadeSeconds);
  return Math.exp((-3.5 * dt) / fade);
}

/** Velocity lingers a fraction longer than dye, then settles inside the same second. */
export function velocityDissipation(dt: number, fadeSeconds: number): number {
  const fade = Math.max(0.05, fadeSeconds);
  return Math.exp((-2.4 * dt) / fade);
}

export function shouldRunFluid(input: {
  reducedMotion: boolean;
  finePointer: boolean;
  viewportWidth: number;
}): boolean {
  return !input.reducedMotion && input.finePointer && input.viewportWidth >= 768;
}
