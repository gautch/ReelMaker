import { useEffect, useRef } from 'react';

interface Props {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  deps: unknown[]; // values `draw` depends on; the canvas redraws when any change
}

export function LaneCanvas({ width, height, draw, deps }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = width * dpr;
    c.height = height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
  }, [width, height, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="tl-lane-canvas" style={{ width, height }} />;
}
