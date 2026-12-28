/** The crest on its own, in one colour: the favicon's shape without its gradient. */
export const MARK_PATH = 'M26.5 73.5 50 50l11.75 11.75L73.5 50 50 26.5 14.75 61.75 3 50 50 3l47 47-47 47Z';

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="3 3 94 94" fill="currentColor" aria-hidden>
      <path d={MARK_PATH} />
    </svg>
  );
}
