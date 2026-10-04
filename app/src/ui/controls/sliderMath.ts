export function fraction(value: number, min: number, max: number): number {
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

function snap(v: number, min: number, max: number, step: number): number {
  const stepped = Math.round((v - min) / step) * step + min;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Math.min(max, Math.max(min, Number(stepped.toFixed(decimals))));
}

export function valueFromPointer(clientX: number, left: number, width: number, min: number, max: number, step: number): number {
  const f = Math.min(1, Math.max(0, (clientX - left) / width));
  return snap(min + f * (max - min), min, max, step);
}

export function dialAngle(frac: number): number {
  return -135 + frac * 270;
}

export function valueFromDrag(startValue: number, deltaY: number, min: number, max: number, step: number, pxPerRange = 200): number {
  return snap(startValue - (deltaY / pxPerRange) * (max - min), min, max, step);
}
