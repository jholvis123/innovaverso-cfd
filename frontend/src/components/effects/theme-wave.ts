// Tiempos de la maqueta en segundos, reproducidos a 1,55×.
export const speed = 1.55;
export const duration = 2460 / speed;
const range = 1.42;
export const revealDuration = (range * 1000) / speed;

export function makeNoise() {
  const samples = new Float32Array(256 * 256);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() - 0.5;
  return (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    let u = x - i;
    let v = y - j;
    u = u ** 2 * (3 - 2 * u);
    v = v ** 2 * (3 - 2 * v);
    const a = (j & 255) << 8;
    const b = ((j + 1) & 255) << 8;
    const c = i & 255;
    const d = (i + 1) & 255;
    return (
      (samples[a + c]! * (1 - u) + samples[a + d]! * u) * (1 - v) +
      (samples[b + c]! * (1 - u) + samples[b + d]! * u) * v
    );
  };
}

export type Origin = { x: number; y: number; width: number; height: number; mobile: boolean };

// Una lámina de 8 × 7 cubre los 916 ms del frente a unos 60 cuadros/s.
export const across = 8;
export const down = 7;

// El cálculo no necesita el DOM. Al prepararlo con tiempo se ejecuta en un worker.
export function prepareWave(origin: Origin, quick = false) {
  const { x, y, width, height, mobile } = origin;
  const scale = Math.min(1.5, Math.min(width / 1080, height / 630) * 0.72 + 0.28);
  const resolution = Math.min(
    quick ? 0.16 : 0.44,
    4096 / (width * across),
    4096 / (height * down),
    Math.sqrt((quick ? 12000 : mobile ? 48000 : 86000) / (width * height)),
  );
  const cols = Math.max(1, Math.round(width * resolution));
  const rows = Math.max(1, Math.round(height * resolution));

  const noise = makeNoise();
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y) * 0.88);
  const field = new Uint8ClampedArray(cols * rows * 4);
  for (let j = 0, k = 3; j < rows; j++) {
    const top = ((j + 0.5) * height) / rows;
    const v = top / scale;
    const dy = (top - y) * 0.88;
    for (let i = 0; i < cols; i++, k += 4) {
      const left = ((i + 0.5) * width) / cols;
      const u = left / scale;
      const dx = left - x;
      const distance = Math.sqrt(dx * dx + dy * dy) / reach;
      // Deformación en varias escalas para formar jirones de ceniza en el borde.
      const a = u + 60 * noise(u * 0.008, v * 0.007) + 17 * noise(v * 0.028, u * 0.022);
      const b = v + 74 * noise(u * 0.007 - 27, v * 0.008) + 21 * noise(u * 0.024, v * 0.025);
      const p = a + 0.54 * b;
      const q = b - 0.12 * a;
      const flakes =
        0.265 * noise(p / 156, q / 145) +
        0.158 * noise(p / 77, q / 54) +
        0.102 * noise(p / 37, q / 23) +
        0.082 * noise(p / 19, q / 10) +
        0.072 * noise(p / 9, q / 5) +
        0.059 * noise(p / 4, q / 3) +
        0.071 * (Math.random() - 0.5);
      const time = 0.06 + 1.24 * distance + flakes * Math.min(1, distance * 7, (1.08 - distance) * 6);
      field[k] = (Math.max(0.032, Math.min(1.39, time)) * 255) / range;
    }
  }
  return { ...origin, cols, rows, scale, field, range };
}

export type Prepared = ReturnType<typeof prepareWave> & { masks?: Blob };

export function createWave(data: Prepared) {
  const { cols, rows, field, width, height } = data;

  const timeAt = (left: number, top: number) => {
    const index = Math.floor((top * rows) / height) * cols + Math.floor((left * cols) / width);
    return (field[index * 4 + 3]! * range) / 255;
  };
  return { ...data, timeAt };
}

export type Wave = ReturnType<typeof createWave>;
