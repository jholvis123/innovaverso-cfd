import { across, down, type Origin, type Prepared, prepareWave } from './theme-wave';

// Cada celda muestra lo que la onda ya alcanzó. La GPU puede reutilizar la
// misma imagen durante el barrido, incluidos sus huecos y partículas finas.
async function makeMasks({ cols, rows, field, range }: Prepared) {
  const sheet = new OffscreenCanvas(cols * across, rows * down);
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const cell = ctx.createImageData(cols, rows);
  const fade = (17 * 1000 * range) / 255;
  const count = across * down;
  for (let frame = 0; frame < count; frame++) {
    const front = (frame * 255) / (count - 1);
    for (let i = 3; i < field.length; i += 4) cell.data[i] = 128 + (front - field[i]!) * fade;
    ctx.putImageData(cell, (frame % across) * cols, Math.floor(frame / across) * rows);
  }
  return sheet.convertToBlob();
}

self.onmessage = async ({ data }: MessageEvent<Origin>) => {
  const wave: Prepared = prepareWave(data);
  try {
    wave.masks = await makeMasks(wave);
  } catch {
    /* Sin OffscreenCanvas sigue disponible el mapa del polvo y el logo. */
  }
  self.postMessage(wave, { transfer: [wave.field.buffer] });
};
