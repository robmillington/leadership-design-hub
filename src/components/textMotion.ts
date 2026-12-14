export interface TextMotionTuning {
  /** How long one line takes to settle, in seconds. */
  duration: number;
  /** Gap between successive lines, in seconds. */
  stagger: number;
  /** Latest a line is allowed to start, so the whole entrance stays short. */
  maxDelay: number;
  /** Upward travel for headings, in px. Body copy travels a little less. */
  distance: number;
  /** Soft focus at the start of a line, in px. Cleared by the end of the line. */
  blur: number;
  /** How long the page takes to wash away on the way out. */
  exitDuration: number;
  /** How far the page drifts while it washes out, in px. */
  exitDistance: number;
}

export interface RevealPlan {
  headingDelays: number[];
  bodyDelays: number[];
}

/**
 * Headings lead, body follows, and nothing starts after `maxDelay`.
 * The entrance is done by `duration + maxDelay`.
 */
export function planReveal(headings: number, body: number, tuning: TextMotionTuning): RevealPlan {
  const headingDelays: number[] = [];
  const headingCap = tuning.maxDelay * 0.4;
  for (let i = 0; i < headings; i++) {
    headingDelays.push(roundDelay(Math.min(i * tuning.stagger, headingCap)));
  }

  const bodyLead = headings > 0 ? Math.min(tuning.stagger * 2, tuning.maxDelay * 0.45) : 0;
  const bodyDelays: number[] = [];
  for (let i = 0; i < body; i++) {
    bodyDelays.push(roundDelay(Math.min(bodyLead + i * tuning.stagger, tuning.maxDelay)));
  }

  return { headingDelays, bodyDelays };
}

function roundDelay(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const BLOCK = "h1, h2, h3, h4, p, li, blockquote";

/** True for a visible text block we should reveal on its own, not a nested one. */
export function isRevealTarget(node: HTMLElement): boolean {
  if (node.closest("[data-no-reveal]")) return false;
  if (!(node.textContent || "").trim()) return false;
  const parentBlock = node.parentElement?.closest(BLOCK);
  if (parentBlock && parentBlock !== node) return false;
  return true;
}
