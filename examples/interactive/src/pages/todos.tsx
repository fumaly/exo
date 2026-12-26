import { state } from '@fumaly/exo';

export default function Todos() {
  const draft = state('');
  const todos = state([
    { id: 1, text: 'Install @fumaly/exo', done: true },
    { id: 2, text: 'Build something', done: false },
  ]);

  const add = (): void => {
    const text = draft.value.trim();
    if (text === '') {
      return;
    }
    todos.value = [...todos.value, { id: Date.now(), text, done: false }];
    draft.value = '';
  };

  return (
    <section>
      <h2>Todos</h2>
      <div class="add">
        <input
          type="text"
          value={draft.value}
          placeholder="What needs doing?"
          onInput={(event) => {
            draft.value = (event.target as HTMLInputElement).value;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              add();
            }
          }}
        />
        <button type="button" onClick={add}>
          Add
        </button>
      </div>
      <ul>
        {todos.value.map((todo) => (
          <li key={todo.id} class={todo.done ? 'done' : ''}>
            <input
              type="checkbox"
              checked={todo.done}
              onChange={() => {
                todos.value = todos.value.map((t) =>
                  t.id === todo.id ? { ...t, done: !t.done } : t,
                );
              }}
            />
            <span>{todo.text}</span>
            <button
              type="button"
              class="remove"
              onClick={() => {
                todos.value = todos.value.filter((t) => t.id !== todo.id);
              }}
            >
              x
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
