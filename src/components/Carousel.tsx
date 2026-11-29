import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EASE } from "./Motion";

interface CarouselProps {
  slides: { key: string; content: ReactNode }[];
  autoMs?: number;
}

/** Drag/swipe carousel with framer-motion transitions, arrows, dots and autoplay. */
export default function Carousel({ slides, autoMs = 6500 }: CarouselProps) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const go = useCallback(
    (next: number) => {
      setDirection(next > index ? 1 : -1);
      setIndex(((next % slides.length) + slides.length) % slides.length);
    },
    [index, slides.length]
  );

  useEffect(() => {
    if (paused || reduced || slides.length < 2) return;
    timer.current = setInterval(() => {
      setDirection(1);
      setIndex((i) => (i + 1) % slides.length);
    }, autoMs);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [paused, reduced, autoMs, slides.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  const variants = {
    enter: (d: number) => ({ x: d > 0 ? "8%" : "-8%", opacity: 0, scale: 0.985 }),
    center: { x: 0, opacity: 1, scale: 1 },
    exit: (d: number) => ({ x: d > 0 ? "-8%" : "8%", opacity: 0, scale: 0.985 }),
  };

  return (
    <div className="carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <AnimatePresence initial={false} custom={direction} mode="popLayout">
        <motion.div
          key={slides[index]?.key}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.45, ease: EASE }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.14}
          onDragEnd={(_e, info) => {
            if (info.offset.x < -70) go(index + 1);
            else if (info.offset.x > 70) go(index - 1);
          }}
        >
          <div className="car-slide">{slides[index]?.content}</div>
        </motion.div>
      </AnimatePresence>
      {slides.length > 1 ? (
        <>
          <button className="car-arrow left" aria-label="Previous slide" onClick={() => go(index - 1)}>
            <ChevronLeft size={17} />
          </button>
          <button className="car-arrow right" aria-label="Next slide" onClick={() => go(index + 1)}>
            <ChevronRight size={17} />
          </button>
        </>
      ) : null}
      <div className="car-dots">
        {slides.map((s, i) => (
          <button key={s.key} className={`car-dot${i === index ? " on" : ""}`} aria-label={`Slide ${i + 1}`} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}
