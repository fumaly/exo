import { component, useActionData, useFormError, useNavigation } from '@fumaly/exo';
import { Form, SubmitButton } from '@fumaly/exo/router';

export const metadata = {
  title: 'Contact',
  description: 'A server-validated contact form that works without JavaScript.',
};

interface ContactResult {
  errors?: Record<string, string>;
  values?: { name: string; email: string; topic: string; message: string };
  success?: boolean;
  receivedAt?: string;
}

const TOPICS = ['Product question', 'Bug report', 'Partnership', 'Something else'];

/** Route action: runs on the server for both no-JS posts and enhanced submits. */
export const action = async ({ formData }: { formData: FormData }): Promise<ContactResult> => {
  const values = {
    name: String(formData.get('name') ?? '').trim(),
    email: String(formData.get('email') ?? '').trim(),
    topic: String(formData.get('topic') ?? '').trim(),
    message: String(formData.get('message') ?? '').trim(),
  };

  const errors: Record<string, string> = {};
  if (values.name.length < 2) {
    errors.name = 'Enter your name (at least 2 characters).';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Enter a valid email address, such as you@example.com.';
  }
  if (!TOPICS.includes(values.topic)) {
    errors.topic = 'Choose a topic.';
  }
  if (values.message.length < 20) {
    errors.message = `Add a little more detail (${values.message.length}/20 characters).`;
  }

  if (Object.keys(errors).length > 0) {
    return { errors, values };
  }

  return {
    success: true,
    values,
    receivedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
  };
};

function FormLevelError() {
  const error = useFormError();
  if (error === undefined || error === null) {
    return null;
  }
  return (
    <p class="error form-error" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>
  );
}

export default component(function Contact() {
  const result = useActionData<ContactResult>();
  const navigation = useNavigation();
  const errors = result?.errors ?? {};
  const values = result?.values;

  return (
    <section class="layout">
      <div class="intro">
        <p class="eyebrow">Route action</p>
        <h1>Talk to the team</h1>
        <p>
          This form posts to the route&rsquo;s <code>action</code>. Validation runs on the server,
          field errors are rendered from the response and the form keeps working when JavaScript is
          unavailable.
        </p>
        <ul class="notes">
          <li>Field errors are returned as data, not thrown.</li>
          <li>Values survive a failed submission.</li>
          <li>Submitting twice is prevented by a disabled button.</li>
        </ul>
      </div>

      <div class="card">
        {result?.success === true ? (
          <div class="banner success" role="status">
            <strong>Message received.</strong>
            <p>
              Thanks {values?.name ?? 'there'} — we will reply to {values?.email} within one
              business day. (Received at {result.receivedAt}.)
            </p>
          </div>
        ) : null}

        <Form method="post" aria-describedby="contact-status">
          <div class={errors.name !== undefined ? 'field has-error' : 'field'}>
            <label for="name">Name</label>
            <input
              id="name"
              name="name"
              autocomplete="name"
              defaultValue={values?.name ?? ''}
              aria-invalid={errors.name !== undefined ? 'true' : undefined}
              aria-describedby={errors.name !== undefined ? 'name-error' : undefined}
            />
            {errors.name !== undefined ? (
              <p class="error" id="name-error">
                {errors.name}
              </p>
            ) : null}
          </div>

          <div class={errors.email !== undefined ? 'field has-error' : 'field'}>
            <label for="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autocomplete="email"
              defaultValue={values?.email ?? ''}
              aria-invalid={errors.email !== undefined ? 'true' : undefined}
              aria-describedby={errors.email !== undefined ? 'email-error' : undefined}
            />
            {errors.email !== undefined ? (
              <p class="error" id="email-error">
                {errors.email}
              </p>
            ) : null}
          </div>

          <div class={errors.topic !== undefined ? 'field has-error' : 'field'}>
            <label for="topic">Topic</label>
            <select
              id="topic"
              name="topic"
              defaultValue={values?.topic ?? ''}
              aria-describedby={errors.topic !== undefined ? 'topic-error' : undefined}
            >
              <option value="">Choose a topic…</option>
              {TOPICS.map((topic) => (
                <option value={topic}>{topic}</option>
              ))}
            </select>
            {errors.topic !== undefined ? (
              <p class="error" id="topic-error">
                {errors.topic}
              </p>
            ) : null}
          </div>

          <div class={errors.message !== undefined ? 'field has-error' : 'field'}>
            <label for="message">Message</label>
            <textarea
              id="message"
              name="message"
              rows={5}
              defaultValue={values?.message ?? ''}
              aria-invalid={errors.message !== undefined ? 'true' : undefined}
              aria-describedby={errors.message !== undefined ? 'message-error' : undefined}
            />
            {errors.message !== undefined ? (
              <p class="error" id="message-error">
                {errors.message}
              </p>
            ) : null}
          </div>

          <FormLevelError />

          <div class="actions">
            <SubmitButton pendingLabel="Sending…">Send message</SubmitButton>
            <p class="status" id="contact-status" aria-live="polite">
              {navigation.state === 'submitting'
                ? 'Submitting…'
                : 'All fields are validated on the server.'}
            </p>
          </div>
        </Form>
      </div>
    </section>
  );
});
