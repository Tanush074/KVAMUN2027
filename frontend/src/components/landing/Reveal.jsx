import { useEffect, useRef, useState } from "react";

/**
 * Fades content up the first time it scrolls into view.
 *
 * The motion itself lives in index.css (`.reveal` / `.is-visible`), so this
 * component only decides *when* to add the class. `prefers-reduced-motion`
 * is handled entirely in CSS.
 *
 * Usage: <Reveal delay={120} className="h-full">...</Reveal>
 */
export const Reveal = ({ as: Tag = "div", delay = 0, className = "", children, ...rest }) => {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Very old browser: show everything immediately rather than leave it hidden.
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      style={delay ? { "--reveal-delay": `${delay}ms` } : undefined}
      className={`reveal ${shown ? "is-visible" : ""} ${className}`.trim()}
      {...rest}
    >
      {children}
    </Tag>
  );
};
