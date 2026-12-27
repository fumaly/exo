import { component, state } from '@fumaly/exo';

/** Demonstrates fine-grained reactivity: only the output text updates. */
export const Counter = component(function Counter() {
  const count = state(0);

  return (
    <div class="card">
      <h2>Fine-grained reactivity</h2>
      <p>Each click updates a single signal; the surrounding DOM is untouched.</p>
      <div class="counter-row">
        <button type="button" aria-label="Decrement" onClick={() => (count.value -= 1)}>
          −
        </button>
        <output class="counter-value" aria-live="polite">
          {count.value}
        </output>
        <button type="button" aria-label="Increment" onClick={() => (count.value += 1)}>
          +
        </button>
      </div>
    </div>
  );
});
