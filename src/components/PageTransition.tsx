/* Tuning is exported from this file on purpose, next to the transition that reads it. */
/* eslint-disable react-refresh/only-export-components */
import { motion } from "framer-motion";
import { ReactNode, useLayoutEffect, useRef, useState } from "react";
import { isRevealTarget, planReveal, type TextMotionTuning } from "./textMotion";

/**
 * Page text motion. Entrance is `duration + maxDelay` (kept inside 0.6–0.9s).
 * Exit is the wash on the way to the next page.
 */
export const TEXT_MOTION: TextMotionTuning = {
  duration: 0.68,
  stagger: 0.042,
  maxDelay: 0.18,
  distance: 14,
  blur: 5,
  exitDuration: 0.34,
  exitDistance: 12,
};

interface PageTransitionProps {
  children: ReactNode;
}

export function PageTransition({ children }: PageTransitionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    scrollToTop();
    if (reduce) return;
    revealText(root, TEXT_MOTION);
  }, [reduce]);

  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      exit={
        reduce
          ? { opacity: 1, transition: { duration: 0 } }
          : {
              opacity: 0,
              y: -TEXT_MOTION.exitDistance,
              filter: "blur(6px)",
              transition: { duration: TEXT_MOTION.exitDuration, ease: [0.4, 0, 1, 1] },
            }
      }
    >
      {children}
    </motion.div>
  );
}

function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => prefersReducedMotion());

  useLayoutEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduce(query.matches);
    onChange();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduce;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function scrollToTop() {
  const root = document.documentElement;
  const previous = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";
  try {
    window.scrollTo(0, 0);
  } catch {
    // jsdom does not implement scrolling.
  }
  root.style.scrollBehavior = previous;
}

function revealText(root: HTMLElement, tuning: TextMotionTuning) {
  root.style.setProperty("--reveal-distance", `${tuning.distance}px`);
  root.style.setProperty("--reveal-blur", `${tuning.blur}px`);

  const scope = root.querySelector("main") ?? root;
  const nodes = scope.querySelectorAll("h1, h2, h3, h4, p, li, blockquote");
  const limit = window.innerHeight * 1.15;
  const headings: HTMLElement[] = [];
  const body: HTMLElement[] = [];

  nodes.forEach((node) => {
    if (!(node instanceof HTMLElement) || !isRevealTarget(node)) return;
    const rect = node.getBoundingClientRect();
    if (rect.height < 1 && rect.width > 0) return;
    if (rect.height > 0 && (rect.bottom < 0 || rect.top > limit)) return;
    if (/^H[1-4]$/.test(node.tagName)) headings.push(node);
    else body.push(node);
  });

  const plan = planReveal(headings.length, body.length, tuning);
  headings.forEach((element, index) =>
    arm(element, "text-reveal-heading", plan.headingDelays[index], tuning)
  );
  body.forEach((element, index) =>
    arm(element, "text-reveal-body", plan.bodyDelays[index], tuning)
  );
}

function arm(element: HTMLElement, kind: string, delay: number, tuning: TextMotionTuning) {
  element.style.setProperty("--reveal-delay", `${delay}s`);
  element.style.setProperty("--reveal-duration", `${tuning.duration}s`);
  element.classList.add("text-reveal", kind);

  const clear = (event: AnimationEvent) => {
    if (event.target !== element) return;
    element.removeEventListener("animationend", clear);
    element.classList.remove("text-reveal", "text-reveal-heading", "text-reveal-body");
  };
  element.addEventListener("animationend", clear);
}
