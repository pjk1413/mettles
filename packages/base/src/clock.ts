// The only source of "now". Tests replace it with setClock(); test servers start from TEST_NOW.
let current: () => Date = () => new Date();

export function now(): Date {
  return current();
}

export function setClock(fn: () => Date): void {
  current = fn;
}

export function resetClock(): void {
  current = () => new Date();
}
