import { component, useActionData, useFormError, useFormStatus } from '@fumaly/exo';
import { Form, SubmitButton } from '@fumaly/exo/router';
import { type FeedbackResult, submitFeedback } from '../actions/feedback';

export const metadata = {
  title: 'Feedback',
  description: 'A server action form with pending states and form-level errors.',
};

const RATINGS = [
  { value: 1, label: '1 — Poor' },
  { value: 2, label: '2 — Fair' },
  { value: 3, label: '3 — Good' },
  { value: 4, label: '4 — Great' },
  { value: 5, label: '5 — Excellent' },
];

function FormError() {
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

function SubmitState() {
  const status = useFormStatus();
  return (
    <p class="status" aria-live="polite">
      {status.pending ? 'Sending feedback…' : 'Ready when you are.'}
    </p>
  );
}

export default component(function Feedback() {
  const result = useActionData<FeedbackResult>();

  return (
    <section class="layout">
      <div class="intro">
        <p class="eyebrow">Server action</p>
        <h1>How did we do?</h1>
        <p>
          This form calls a <code>use server</code> action directly. Invalid submissions throw on
          the server and the message is shown here as a form-level error.
        </p>
        <ul class="notes">
          <li>The action module never ships to the browser.</li>
          <li>Pending state comes from the enclosing form.</li>
          <li>Errors are announced with a live region.</li>
        </ul>
      </div>

      <div class="card">
        {result?.success === true ? (
          <div class="banner success" role="status">
            <strong>Thanks for the feedback.</strong>
            <p>
              You rated us {result.rating}/5
              {result.comment !== undefined && result.comment !== '' ? (
                <>
                  {' '}
                  and wrote: <q>{result.comment}</q>
                </>
              ) : null}
              .
            </p>
          </div>
        ) : null}

        <Form action={submitFeedback}>
          <fieldset class="field">
            <legend>Rating</legend>
            <div class="rating">
              {RATINGS.map((rating) => (
                <label class="rating-option">
                  <input type="radio" name="rating" value={rating.value} />
                  <span>{rating.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div class="field">
            <label for="comment">Comment (optional)</label>
            <textarea id="comment" name="comment" rows={4} maxlength={400} />
          </div>

          <FormError />

          <div class="actions">
            <SubmitButton pendingLabel="Sending…">Send feedback</SubmitButton>
            <SubmitState />
          </div>
        </Form>
      </div>
    </section>
  );
});
