import { flushSync } from 'react-dom';
import { createThemeAsh } from './theme-ash';
import {
  across,
  createWave,
  down,
  duration,
  type Origin,
  type Prepared,
  prepareWave,
  revealDuration,
} from './theme-wave';

// Adaptación de la onda de la portada Astro. Solo se carga en el navegador.
const cells = Array.from({ length: across * down }, (_, i) => ({
  maskPosition: `${(100 * (i % across)) / (across - 1)}% ${(100 * Math.floor(i / across)) / (down - 1)}%`,
  easing: 'steps(1, end)',
}));
let cancel: (() => void) | undefined;
let worker: Worker | undefined;
let cached: { data: Prepared; image: HTMLImageElement } | undefined;
const root = document.documentElement;

function origin(target: Element): Origin {
  const box = target.getBoundingClientRect();
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    width: root.clientWidth,
    height: root.clientHeight,
    mobile: root.clientWidth < 700 || matchMedia('(pointer: coarse)').matches,
  };
}
function matches(point: Origin, data: Prepared) {
  return (
    point.width === data.width &&
    point.height === data.height &&
    Math.abs(point.x - data.x) < 1 &&
    Math.abs(point.y - data.y) < 1
  );
}

export function warmWave(target: Element) {
  if (
    !target.isConnected ||
    !target.clientWidth ||
    !window.Worker ||
    !window.OffscreenCanvas ||
    worker ||
    cancel
  )
    return;
  const point = origin(target);
  if (cached && matches(point, cached.data)) return;
  const task = new Worker(new URL('./theme-wave.worker.ts', import.meta.url), { type: 'module' });
  worker = task;
  const stop = () => {
    task.terminate();
    worker = undefined;
  };
  task.onerror = stop;
  task.onmessage = async ({ data }: MessageEvent<Prepared>) => {
    stop();
    if (!data.masks) return;
    const image = new Image();
    image.src = URL.createObjectURL(data.masks);
    try {
      await image.decode();
      if (cached) URL.revokeObjectURL(cached.image.src);
      cached = { data, image };
    } catch {
      URL.revokeObjectURL(image.src);
    }
  };
  task.postMessage(point);
}

export function colorWave(target: Element, night: boolean, update: () => void) {
  cancel?.();
  const point = origin(target);
  const prepared = cached && matches(point, cached.data) ? cached : undefined;
  const wave = createWave(prepared?.data ?? prepareWave(point, true));
  const ash = createThemeAsh(wave, night);
  if (!ash) return update();
  let transition: ViewTransition | undefined;
  let reveal: Animation | undefined;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let applied = false;
  // El cambio se aplica siempre, aunque otra onda interrumpa esta antes de que empiece.
  const apply = () => {
    if (applied) return;
    applied = true;
    flushSync(update);
  };
  const clear = () => {
    if (cancel !== interrupt) return;
    cancel = undefined;
    reveal?.cancel();
    ash.remove();
    motion.removeEventListener('change', interrupt);
    delete root.dataset.themeWave;
    for (const key of ['mask', 'grid', 'origin', 'radius', 'reveal-duration', 'ash-duration'])
      root.style.removeProperty(`--theme-${key}`);
  };
  const interrupt = () => {
    transition?.skipTransition();
    clear();
    apply();
  };
  cancel = interrupt;
  motion.addEventListener('change', interrupt);
  const show = () => {
    apply();
    if (cancel === interrupt) document.body.append(ash.canvas);
  };
  if (typeof document.startViewTransition !== 'function') {
    show();
    ash.start(performance.now(), clear);
    return;
  }
  const { x, y, width, height } = point;
  root.dataset.themeWave = 'circle';
  root.style.setProperty('--theme-origin', `${x}px ${y}px`);
  root.style.setProperty(
    '--theme-radius',
    `${Math.ceil(Math.hypot(Math.max(x, width - x), Math.max(y, height - y)))}px`,
  );
  root.style.setProperty('--theme-reveal-duration', `${revealDuration}ms`);
  root.style.setProperty('--theme-ash-duration', `${duration}ms`);
  if (prepared && 'pseudoElement' in KeyframeEffect.prototype && CSS.supports('mask-position', '0% 0%')) {
    root.dataset.themeWave = 'sheet';
    root.style.setProperty('--theme-mask', `url("${prepared.image.src}")`);
    root.style.setProperty('--theme-grid', `${across * 100}% ${down * 100}%`);
  }
  transition = document.startViewTransition(show);
  void transition.ready.then(() => {
    if (cancel !== interrupt) return;
    ash.start(performance.now());
    if (root.dataset.themeWave === 'sheet') {
      try {
        reveal = root.animate(cells, {
          duration: revealDuration,
          fill: 'both',
          pseudoElement: '::view-transition-new(root)',
        });
      } catch {
        root.dataset.themeWave = 'circle';
      }
    }
  }, clear);
  void transition.finished.then(clear, clear);
}
