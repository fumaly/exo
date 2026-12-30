/**
 * Component lifecycle helpers.
 *
 * ```tsx
 * onMount(() => { const id = setInterval(tick, 1000); onCleanup(() => clearInterval(id)); });
 * ```
 *
 * `onMount` runs after the component's DOM is attached (client only; it is a
 * no-op during server rendering). `onCleanup` runs when the enclosing
 * component unmounts, or before the enclosing effect re-runs.
 */
import { cleanup, isSSRMode, queueMountHook, queueUpdateHook } from './reactivity';

/** Run `fn` once after the component is attached to the DOM. */
export function onMount(fn: () => void): void {
  if (typeof fn !== 'function') {
    throw new TypeError(`[jango] onMount() expects a function, received ${typeof fn}.`);
  }
  if (isSSRMode()) {
    return;
  }
  queueMountHook(fn);
}

/** Run `fn` when the component unmounts (or the enclosing effect re-runs). */
export function onCleanup(fn: () => void): void {
  cleanup(fn);
}

/** Alias of `onCleanup` with unmount-focused naming. */
export const onUnmount = onCleanup;

/** Run `fn` after every re-render of the component (skips the first render). */
export function onUpdate(fn: () => void): void {
  if (typeof fn !== 'function') {
    throw new TypeError(`[jango] onUpdate() expects a function, received ${typeof fn}.`);
  }
  if (isSSRMode()) {
    return;
  }
  queueUpdateHook(fn);
}
