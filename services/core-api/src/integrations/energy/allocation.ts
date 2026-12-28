// Round the source total once at database precision. Differences of rounded
// boundaries conserve the total and keep the four quarters within one storage unit.
export function storedShare(value: number, scale: number, parts: number, index: number): number {
  const units = Math.round(value * scale);
  if (parts === 1) return units / scale;
  return (Math.round(units * (index + 1) / parts) - Math.round(units * index / parts)) / scale;
}
