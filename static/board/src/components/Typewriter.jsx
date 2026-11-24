import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/** Types text out character by character (instantly when the user prefers reduced motion). */
export default function Typewriter({ text, speed = 22, className }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? text.length : 0);

  useEffect(() => {
    if (reduce) return setShown(text.length);
    setShown(0);
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= text.length) clearInterval(t);
    }, speed);
    return () => clearInterval(t);
  }, [text, speed, reduce]);

  return (
    <p className={className} aria-label={text}>
      <span aria-hidden="true">{text.slice(0, shown)}</span>
      {shown < text.length && <span className="caret" aria-hidden="true" />}
    </p>
  );
}
