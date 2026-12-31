/** Marcas redondas que cubren de `min` a `max`: 0, 500, 1.000, 1.500… */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = Math.max(1, max - min);
  const rough = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    1,
    [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((size) => size >= rough)!,
  );
  const whole = Math.ceil(step);
  const first = Math.floor(min / whole) * whole;
  const ticks = [first];
  while (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + whole);
  if (ticks.length === 1) ticks.push(first + whole);
  return ticks;
}

/** Separa posiciones para que las etiquetas no se pisen, sin salirse de `[min, max]` ni cambiar su orden. */
export function spread(positions: number[], gap: number, min: number, max: number): number[] {
  const result = [...positions];
  for (let i = 0; i < result.length; i++)
    result[i] = Math.max(result[i]!, i === 0 ? min : result[i - 1]! + gap);
  for (let i = result.length - 1; i >= 0; i--)
    result[i] = Math.min(result[i]!, i === result.length - 1 ? max : result[i + 1]! - gap);
  return result;
}
