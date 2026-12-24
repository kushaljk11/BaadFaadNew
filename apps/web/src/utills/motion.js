import { useEffect, useRef, useState } from "react";

/** Has this person asked their device for less movement? */
export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** True once the element has scrolled into view. */
export function useInView(amount = 0.35) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setSeen(true); watcher.disconnect(); }
    }, { threshold: amount });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [amount]);
  return [ref, seen];
}
