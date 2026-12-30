import { component, state } from 'jango-web';

export default component(function Counter() {
  const count = state(5);
  return (
    <button type="button" id="counter" onClick={() => (count.value = count.value + 1)}>
      clicks: {count.value}
    </button>
  );
});
