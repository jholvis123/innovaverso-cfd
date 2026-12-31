import { duration, makeNoise, speed, type Wave } from './theme-wave';

const dark = ['#efeeff', '#c0b1ff', '#baa6ff', '#7757de', '#8967ff', '#c8c0fe', '#fcfaff', '#756bc8'];
const light = ['#322957', '#17132b', '#5234ae', '#7857db', '#8670eb', '#4d4281', '#372b67', '#ae94fe'];
const tau = Math.PI * 2;
const random = Math.random;
const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function createDust({ width, height, scale, mobile, timeAt }: Wave) {
  const noise = makeNoise();
  const count = Math.floor(Math.min(mobile ? 4800 : 12500, (width * height * 0.013) / scale));
  return Array.from({ length: count }, () => {
    const x = random() * width;
    const y = random() * height;
    const wind = noise(x / (138 * scale), y / (92 * scale));
    const swirl = noise(x / (48 * scale), y / (44 * scale));
    const size = random();
    const depth = random();
    const energy = scale * (0.36 + 1.1 * depth) * (0.57 + random() * 0.82);
    const born = timeAt(x, y) + 0.033 * (random() - 0.45);
    return {
      x,
      y,
      depth,
      born,
      life: Math.min(0.51 + 0.54 * random() + swirl * 0.22, 2.42 - born),
      size: scale * ((mobile ? 1 : 0.76) + 2.1 * size ** 2 + 6.1 * size ** 18),
      vx: (96 + wind * 180 + swirl * 65 + 63 * (random() - 0.5)) * energy,
      vy: (-102 + swirl * 126 + wind * 30 + 65 * (random() - 0.5)) * energy,
      spin: random() * tau,
      twist: random() * 11 - 5.5,
      wave: energy * (4 + 26 * random()),
      color: Math.floor(8 * random()),
      alpha: 0.45 + 0.55 * random(),
    };
  });
}

const star = new Path2D('M-1 0 Q0 0 0 -1 Q0 0 1 0 Q0 0 0 1 Q0 0 -1 0');
// El tamaño y la opacidad cambian en cada cuadro, el dibujo de cada luz se reutiliza.
const lights = new Map<string, HTMLCanvasElement>();
function lightStamp(color: string, sharp: boolean) {
  const key = color + sharp;
  const saved = lights.get(key);
  if (saved) return saved;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const brush = tile.getContext('2d', { willReadFrequently: true });
  if (!brush) return;
  if (sharp) {
    brush.setTransform(64, 0, 0, 64, 64, 64);
    brush.fillStyle = color;
    brush.fill(star);
  } else {
    const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.27, `${color}73`);
    gradient.addColorStop(0.6, `${color}1a`);
    gradient.addColorStop(1, `${color}00`);
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 128, 128);
  }
  lights.set(key, tile);
  return tile;
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
  sharp = false,
) {
  if (alpha < 0.001) return;
  const tile = lightStamp(color, sharp);
  if (!tile) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(tile, x - radius, y - radius, radius * 2, radius * 2);
}

function createFlash({ x, y, scale }: Wave, night: boolean) {
  const rays = Array.from({ length: 72 }, () => ({
    angle: random() * tau,
    life: 0.22 + 0.5 * random(),
    radius: scale * (40 + 151 * random()),
    length: 0.5 + random() * 2,
  }));
  return (ctx: CanvasRenderingContext2D, t: number) => {
    const u = t / 0.78;
    const radius = scale * (26 + 204 * (1 - (1 - u) ** 3));
    glow(ctx, x, y, radius * 1.15, '#976bff', (1 - ease(u)) * 0.45);
    glow(ctx, x, y, 93 * scale, night ? '#e2daff' : '#ffffff', 1 - ease(t / 0.38));
    ctx.strokeStyle = night ? '#fff' : '#8455f6';
    for (const ray of rays) {
      const age = t / ray.life;
      if (age >= 1) continue;
      const d = ray.radius * (1 - (1 - age) ** 3);
      const end = d + ray.length * (1 - age) * 5;
      const dx = Math.cos(ray.angle);
      const dy = Math.sin(ray.angle);
      ctx.globalAlpha = (1 - age) ** 1.5;
      ctx.lineWidth = 0.65 + ray.length * 0.35;
      ctx.beginPath();
      ctx.moveTo(x + d * dx, y + d * dy);
      ctx.lineTo(x + end * dx, y + end * dy);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.54 * (1 - u) ** 3;
    ctx.lineWidth = (2 - u) * scale;
    ctx.strokeStyle = '#bf99ff';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.78, 0, tau);
    ctx.stroke();
    const shine = 1 - ease(t / 0.32);
    if (shine > 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.17 + t * 0.48);
      ctx.scale(1.8, 0.9);
      glow(ctx, 0, 0, shine * 51 * scale, '#fff', shine, true);
      ctx.restore();
    }
  };
}

function createEdge({ cols, rows, field, range, width, height }: Wave) {
  const layer = document.createElement('canvas');
  layer.width = cols;
  layer.height = rows;
  const brush = layer.getContext('2d');
  if (!brush) return;
  const image = brush.createImageData(layer.width, layer.height);
  const pixels = new Uint32Array(image.data.buffer);
  // Brillo violeta a ambos lados del frente, precalculado para cada distancia.
  const colors = Uint32Array.from({ length: Math.ceil((1.66 * 255) / range) + 1 }, (_, i) => {
    const d = (i * range) / 255;
    const core = Math.exp(-d / 0.012);
    const alpha = Math.round((109 * Math.exp(-d / 0.048) + 99 * core) * ease((0.25 - d) * 10));
    return (alpha << 24) | 0xff0000 | ((63 + Math.round(92 * core)) << 8) | (102 + Math.round(112 * core));
  });
  return (ctx: CanvasRenderingContext2D, t: number) => {
    if (t >= 1.66) return;
    const front = (t * 255) / range;
    for (let i = 0; i < pixels.length; i++) {
      const d = field[i * 4 + 3]! - front;
      pixels[i] = colors[Math.round(Math.abs(d))] ?? 0;
    }
    brush.putImageData(image, 0, 0);
    ctx.globalAlpha = 0.91 * ease(t / 0.19);
    ctx.drawImage(layer, 0, 0, width, height);
  };
}

export function createThemeAsh(wave: Wave, night: boolean) {
  const { width, height, scale } = wave;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  const ctx = context;
  const resolution = Math.min(
    devicePixelRatio,
    wave.mobile ? 1.25 : 2,
    Math.sqrt((wave.mobile ? 640_000 : 2_000_000) / (width * height)),
  );
  canvas.width = Math.ceil(width * resolution);
  canvas.height = Math.ceil(height * resolution);
  canvas.className = 'theme-ash';
  canvas.setAttribute('aria-hidden', 'true');
  ctx.scale(resolution, resolution);

  const colors = night ? dark : light;
  const edge = createEdge(wave);
  if (!edge) return;
  const dust = createDust(wave);
  const flash = createFlash(wave, night);
  let frameId = 0;

  const draw = (t: number) => {
    ctx.clearRect(0, 0, width, height);
    edge(ctx, t);
    for (const p of dust) {
      const u = (t - p.born) / p.life;
      if (u < 0 || u >= 1) continue;
      const drift = u * (2 - u);
      const swirl = Math.sin(u * Math.PI) * p.wave;
      const z = 1 / (1 - (p.depth - 0.45) * drift * 0.56);
      const x = p.x + (p.vx * u * (0.72 + 0.68 * u) + swirl * Math.cos(p.spin + 4 * u)) * z;
      const y = p.y + (p.vy * drift + swirl * Math.sin(p.spin + 4 * u) + p.wave * u * u * 1.7) * z;
      if (x < -12 || x > width + 12 || y < -12 || y > height + 12) continue;
      const r = p.size * z * (1 - 0.64 * u);
      const alpha = p.alpha * (1 - ease((u - 0.12) / 0.88));
      ctx.fillStyle = colors[p.color]!;
      ctx.globalAlpha = alpha;
      if (p.size < (wave.mobile ? 3.1 : 2.45) * scale) {
        ctx.fillRect(x, y, r, r * 0.89);
        continue;
      }
      const angle = p.spin + p.twist * u;
      const dx = Math.cos(angle) * r;
      const dy = Math.sin(angle) * r;
      const tilt = 0.16 + 0.5 * Math.abs(Math.sin(p.spin + 7 * u));
      ctx.beginPath();
      ctx.moveTo(x - dx * 0.68, y - dy * 0.68);
      ctx.lineTo(x - dy * tilt * 0.61, y + dx * tilt * 0.61);
      ctx.lineTo(x + dx * 0.67, y + dy * 0.67);
      ctx.lineTo(x + dy * tilt * 0.4, y - dx * tilt * 0.4);
      ctx.fill();
      if (p.color === 2 && p.depth > 0.76 && u < 0.61) {
        const shine = Math.max(0, Math.sin(14 * u + p.spin)) ** 10 * alpha;
        if (shine > 0.12) {
          glow(ctx, x, y, r * 3, '#a47eff', shine * 0.59);
          glow(ctx, x, y, r * 1.3, night ? '#fff' : '#7253ed', shine, true);
        }
      }
    }
    if (t < 0.78) flash(ctx, t);
  };

  return {
    canvas,
    start(started: number, onEnd?: () => void) {
      const frame = (now: number) => {
        const elapsed = Math.max(0, now - started);
        draw((elapsed * speed) / 1000);
        if (elapsed < duration) frameId = requestAnimationFrame(frame);
        else onEnd?.();
      };
      frameId = requestAnimationFrame(frame);
    },
    remove() {
      cancelAnimationFrame(frameId);
      canvas.remove();
    },
  };
}
