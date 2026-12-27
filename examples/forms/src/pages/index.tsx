import { useActionData, useFormError, useFormStatus, useNavigation } from '@fumaly/exo';
import { Form, SubmitButton } from '@fumaly/exo/router';
import { type SubscribeResult, subscribe } from '../actions/contact';

interface ContactResult {
  errors?: Record<string, string>;
  values?: Record<string, string>;
  success?: boolean;
}

export const metadata = {
  title: 'Forms — @fumaly/exo',
  description: 'Progressive-enhancement and server action forms.',
};

export async function action({ formData }: { formData: FormData }): Promise<ContactResult> {
  const name = String(formData.get('name') ?? '').trim();
  const email = String(formData.get('email') ?? '').trim();
  const message = String(formData.get('message') ?? '').trim();
  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = 'Enter your name.';
  if (!email.includes('@')) errors.email = 'Enter a valid email address.';
  if (message.length < 10) errors.message = 'Tell us a little more (10 characters).';
  if (Object.keys(errors).length > 0) {
    return { errors, values: { name, email, message } };
  }
  return { success: true, values: { name, email, message } };
}

function ActionFormError() {
  const error = useFormError();
  return <p class="error">{error === undefined ? '' : String(error)}</p>;
}

function PendingLabel() {
  const { pending } = useFormStatus();
  return <p id="status">{pending ? 'Submitting...' : 'Ready'}</p>;
}

export default function FormsPage() {
  const result = useActionData<ContactResult & SubscribeResult>();
  const navigation = useNavigation();
  return (
    <section>
      <div class="card">
        <h2>Contact us</h2>
        <p>This route action works with and without JavaScript.</p>
        <Form method="post">
          <label>
            Name
            <input name="name" defaultValue={result?.values?.name ?? ''} />
          </label>
          {result?.errors?.name !== undefined ? <p class="error">{result.errors.name}</p> : null}
          <label>
            Email
            <input name="email" type="email" defaultValue={result?.values?.email ?? ''} />
          </label>
          {result?.errors?.email !== undefined ? <p class="error">{result.errors.email}</p> : null}
          <label>
            Message
            <textarea name="message" defaultValue={result?.values?.message ?? ''} />
          </label>
          {result?.errors?.message !== undefined ? (
            <p class="error">{result.errors.message}</p>
          ) : null}
          <SubmitButton pendingLabel="Sending...">Send message</SubmitButton>
          <PendingLabel />
        </Form>
        {result?.success === true && result?.error === undefined ? (
          <p class="success" id="contact-success">
            Thanks — we received your message.
          </p>
        ) : null}
        <p id="navigation">{navigation.state}</p>
      </div>

      <div class="card">
        <h2>Newsletter</h2>
        <p>
          This form calls a <code>"use server"</code> action. It requires JavaScript and applies the
          serialized result to <code>useActionData()</code>.
        </p>
        <Form action={subscribe}>
          <label>
            Email
            <input name="email" type="email" />
          </label>
          <SubmitButton pendingLabel="Subscribing...">Subscribe</SubmitButton>
          <ActionFormError />
        </Form>
        {result?.success === true && result?.email !== undefined ? (
          <p class="success" id="subscribe-success">
            Subscribed {result.email}
          </p>
        ) : null}
        {result?.error !== undefined ? <p class="error">{result.error}</p> : null}
      </div>
    </section>
  );
}
