import { computed, state } from '@fumaly/exo';

export const metadata = { description: 'Reactive state, memo and events.' };

export default function Counter() {
  const count = state(0);
  const doubled = computed(() => count.value * 2);

  return (
    <section>
      <h2>Reactive counter</h2>
      <p>
        <code>state()</code> holds the count and <code>computed()</code> derives double the value.
        Click the buttons — the DOM updates without a page reload.
      </p>
      <div class="counter">
        <button type="button" onClick={() => count.value--}>
          −
        </button>
        <output>
          count: {count.value} · doubled: {doubled.value}
        </output>
        <button type="button" onClick={() => count.value++}>
          +
        </button>
      </div>
    </section>
  );
}
