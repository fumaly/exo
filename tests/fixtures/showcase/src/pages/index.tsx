import {
  component,
  computed,
  state,
  useActionData,
  useFormError,
  useLoaderData,
  useNavigation,
} from '@fumaly/exo';
import { Form, SubmitButton } from '@fumaly/exo/router';
import { increment, saveNote } from '../actions/counter';

export const metadata = {
  title: 'Home — Showcase',
  description: 'Loader data, reactivity and a progressive-enhancement form.',
};

function ActionFormError() {
  const error = useFormError();
  return <p id="action-form-error">{error === undefined ? '' : String(error)}</p>;
}

interface HomeData {
  greeting: string;
  items: string[];
}

export async function loader(): Promise<HomeData> {
  return { greeting: 'Hello from the loader', items: ['alpha', 'beta'] };
}

export async function action({ formData }: { formData: FormData }) {
  const message = String(formData.get('message') ?? '').trim();
  if (message === '') {
    return { error: 'Message is required.' };
  }
  return { message: `Received: ${message}` };
}

export default component(function Home() {
  const data = useLoaderData<HomeData>();
  const actionData = useActionData<{ message?: string; error?: string }>();
  const navigation = useNavigation();
  const count = state(1);
  const doubled = computed(() => count.value * 2);
  const serverValue = state('');

  return (
    <section>
      <h1 id="title">Showcase home</h1>
      <p id="greeting">{data?.greeting}</p>
      <ul id="items">
        {(data?.items ?? []).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <button type="button" id="local" onClick={() => (count.value = count.value + 1)}>
        local +
      </button>
      <span id="count">{count.value}</span>
      <span id="doubled">{doubled.value}</span>

      <button
        type="button"
        id="server"
        onClick={async () => {
          const result = await increment(count.value);
          serverValue.value = `${result.value}:${result.token}`;
        }}
      >
        server action
      </button>
      <span id="server-value">{serverValue.value}</span>

      <Form method="post">
        <input id="message" name="message" />
        <SubmitButton>Send</SubmitButton>
      </Form>

      <Form id="action-form" action={saveNote}>
        <input id="action-note" name="note" />
        <SubmitButton pendingLabel="Saving...">Save note</SubmitButton>
        <ActionFormError />
      </Form>
      <p id="action-result">{actionData?.saved ?? ''}</p>
      <p id="navigation">{navigation.state}</p>
      {actionData?.error !== undefined ? <p id="form-error">{actionData.error}</p> : null}
      {actionData?.message !== undefined ? <p id="form-message">{actionData.message}</p> : null}
    </section>
  );
});
