import { useEffect, useState } from 'react';
export default function useScrollDirection() {
  const [direction, set] = useState<'up' | 'down'>('up');
  useEffect(() => {
    let last = window.scrollY;
    function scroll() {
      const y = window.scrollY;
      set(y < 10 || y < last ? 'up' : 'down');
      last = y;
    }
    window.addEventListener('scroll', scroll, { passive: true });
    return () => window.removeEventListener('scroll', scroll);
  }, []);
  return direction;
}
