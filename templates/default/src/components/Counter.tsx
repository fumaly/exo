import { component, state } from '@fumaly/exo';

/** An interactive counter demonstrating reactive state and events. */
export default component(function Counter() {
  const count = state(0);

  return (
    <div class="exo-counter">
      <button
        type="button"
        class="exo-counter-button"
        onClick={() => {
          count.value -= 1;
        }}
      >
        −
      </button>
      <output class="exo-counter-value">{count.value}</output>
      <button
        type="button"
        class="exo-counter-button"
        onClick={() => {
          count.value += 1;
        }}
      >
        +
      </button>
    </div>
  );
});
