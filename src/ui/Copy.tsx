/** Puts a match's ID, or its link, on the clipboard. */
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useNet } from '../net/client';
import { tr } from '../lang';

export function Copy({ text, label = tr('Copy match ID'), className, bare = false }: { text: string; label?: string; className: string; bare?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(timer);
  }, [done]);

  // a browser that keeps its clipboard to itself still gets to see it
  const copy = () => void navigator.clipboard.writeText(text).then(() => setDone(true), () => useNet.setState({ said: text }));

  return (
    <button className={className} onClick={copy} aria-label={label} title={label}>
      {done ? <IconCheck /> : <IconCopy />} {!bare && (done ? tr('Copied') : label)}
    </button>
  );
}
