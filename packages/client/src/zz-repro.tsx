import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const TILE = 4.2;

interface LogEntry {
  tag: string;
  name: string;
  value: string;
}

const log: LogEntry[] = [];
(window as unknown as { __log: LogEntry[] }).__log = log;

const original = Element.prototype.setAttribute;
Element.prototype.setAttribute = function patched(this: Element, name: string, value: unknown) {
  log.push({ tag: this.tagName, name, value: String(value) });
  return original.call(this, name, value as string);
};

// Copie exacte de Board.tsx:526-534 (halo de la case jouable)
function Suspect() {
  return (
    <motion.circle
      cx={10}
      cy={10}
      fill="none"
      stroke="var(--laiton-sur-ardoise)"
      strokeWidth={0.45}
      animate={{ r: [TILE * 0.5, TILE * 1.05], opacity: [0.9, 0] }}
      transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
    />
  );
}

function App() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      setShown(true);
    }, 500);
    return () => {
      clearTimeout(id);
    };
  }, []);
  return (
    <svg viewBox="0 0 20 20" width="400" height="400">
      <g>{shown && <Suspect />}</g>
    </svg>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
