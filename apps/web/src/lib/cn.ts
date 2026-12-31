import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({ extend: { classGroups: { 'font-size': [{ text: ['note'] }] } } });

/** Une clases de Tailwind; si dos se contradicen, gana la última. */
export const cn = (...classes: ClassValue[]): string => merge(clsx(classes));
