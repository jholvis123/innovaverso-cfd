import { playCue } from './sound';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let effects: typeof import('./color-wave') | undefined;

export function prepareColor(target: Element | null) {
  if (!target?.clientWidth || reduced()) return;
  void import('./color-wave')
    .then((module) => {
      effects = module;
      module.warmWave(target);
    })
    .catch(() => {});
}

export function changeColor(target: Element | null, night: boolean, apply: () => void) {
  playCue('theme');
  if (!target || reduced()) return apply();
  if (effects) return effects.colorWave(target, night, apply);
  void import('./color-wave').then((module) => {
    effects = module;
    if (target.isConnected) module.colorWave(target, night, apply);
    else apply();
  }, apply);
}
