/** A card back drawn the same way as the ones on the table. */
import { useEffect, useRef } from 'react';
import { paintBack } from '../scene/textures';

export function Back({ id }: { id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => paintBack(canvas.current!, 0, id), [id]);
  return <canvas ref={canvas} className="card-back" width={250} height={350} aria-hidden />;
}
