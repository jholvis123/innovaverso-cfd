import { plural } from '@innovaverso/contracts';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const format = (options: Intl.DateTimeFormatOptions) => (date: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat('es', { ...options, timeZone }).format(new Date(date));

/** «martes, 10 de marzo, 14:00» en la zona horaria de la organización. */
export const formatMoment = format({
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const formatShort = format({
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const formatDay = format({ day: 'numeric', month: 'long', year: 'numeric' });
export const formatClock = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** «5 h 42 min». Con `precise`, los últimos diez minutos llevan segundos. */
export function formatDuration(milliseconds: number, precise = false): string {
  if (milliseconds < minute) return `${Math.max(0, Math.floor(milliseconds / 1000))} s`;
  if (precise && milliseconds < 10 * minute)
    return `${Math.floor(milliseconds / minute)} min ${Math.floor((milliseconds % minute) / 1000)} s`;
  const [days, hours, minutes] = [
    Math.floor(milliseconds / day),
    Math.floor((milliseconds % day) / hour),
    Math.floor((milliseconds % hour) / minute),
  ];
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : plural(days, 'día', 'días');
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  return `${minutes} min`;
}

/** «Hace 12 min». */
export function formatAgo(date: string, now: number): string {
  const passed = now - new Date(date).getTime();
  return passed < minute ? 'Ahora mismo' : `Hace ${formatDuration(passed)}`;
}

/** Diferencia entre la hora de una zona y la universal en ese momento. */
function offsetAt(time: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(time);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return (
    Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) -
    Math.floor(time / 1000) * 1000
  );
}

/** Fecha para un campo `datetime-local`, en la hora de la organización. */
export function toLocalInput(date: string | Date, timeZone: string): string {
  const time = new Date(date).getTime();
  return new Date(time + offsetAt(time, timeZone)).toISOString().slice(0, 16);
}

/** Lo contrario: de la hora escrita en la zona de la organización a una fecha completa. */
export function fromLocalInput(value: string, timeZone: string): string {
  const time = new Date(`${value}Z`).getTime();
  if (Number.isNaN(time)) return '';
  // Dos pasos: cerca de un cambio de horario, la primera diferencia puede ser la de antes del cambio.
  const guess = time - offsetAt(time, timeZone);
  return new Date(time - offsetAt(guess, timeZone)).toISOString();
}

interface EventTimes {
  startsAt: string;
  endsAt: string;
}

/** Cuenta atrás del evento: cuánto falta para que empiece o para que termine. */
export function eventCountdown(event: EventTimes, now: number): { label: string; value: string } {
  const [start, end] = [Date.parse(event.startsAt), Date.parse(event.endsAt)];
  if (now < start) return { label: 'Empieza en', value: formatDuration(start - now, true) };
  if (now < end) return { label: 'Termina en', value: formatDuration(end - now, true) };
  return { label: 'Estado', value: 'Terminado' };
}

/** Ciudad de una zona horaria: `America/La_Paz` → «La Paz». */
export const zoneName = (timeZone: string): string => timeZone.split('/').at(-1)!.replaceAll('_', ' ');

const tickSteps = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 7200, 14400].map(
  (value) => value * minute,
);

/** Marcas para un eje de tiempo en horas redondas de la zona de la organización. */
export function timeTicks(start: number, end: number, timeZone: string, count = 5): number[] {
  const step = tickSteps.find((size) => (end - start) / size <= count) ?? (end - start) / count;
  const offset = offsetAt(start, timeZone);
  const ticks: number[] = [];
  for (let tick = Math.ceil((start + offset) / step) * step - offset; tick <= end; tick += step)
    ticks.push(tick);
  return ticks;
}

const formatDate = format({ day: 'numeric', month: 'short' });

/** Hora de una marca; si el gráfico abarca varios días, la fecha. */
export function formatTick(time: number, timeZone: string, span: number): string {
  const date = new Date(time);
  if (span <= 2 * day) return formatClock(date, timeZone);
  return formatDate(date, timeZone);
}
