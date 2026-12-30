/**
 * `<Form>`: progressive-enhancement form submissions.
 *
 * Without JavaScript the form posts to `action` (the current route by
 * default) and the server runs the page's `action` export, re-rendering the
 * page with the returned data (field errors, values, redirects).
 *
 * With JavaScript the submit is intercepted and sent to the same endpoint
 * with an `x-jango-action` header; the server answers with a JSON payload and
 * the client router applies the data and revalidates loaders.
 *
 * ```tsx
 * <Form method="post">
 *   <input name="name" />
 *   <SubmitButton>Save</SubmitButton>
 * </Form>
 * ```
 */
import { component, createElement, type RenderResult, state } from '@fumaly/jango-core';
import { getRouter } from './client';
import { FormErrorContext, type FormStatus, FormStatusContext, useFormStatus } from './context';

export type FormAction = string | ((formData: FormData) => unknown | Promise<unknown>);

export interface FormProps {
  action?: FormAction;
  method?: 'get' | 'post' | 'put' | 'patch' | 'delete';
  replace?: boolean;
  /** Set to false to opt out of client-side enhancement. */
  enhance?: boolean;
  onSubmit?: (event: SubmitEvent) => void;
  children?: RenderResult;
  [key: string]: unknown;
}

function isServerAction(fn: unknown): fn is (formData: FormData) => unknown {
  return typeof fn === 'function';
}

/** Form with pending status, field-error plumbing and server actions. */
export const Form = component(
  (props: FormProps): RenderResult => {
    const status = state<FormStatus>({
      pending: false,
      method: (props.method ?? 'post').toUpperCase(),
      action: typeof props.action === 'string' ? props.action : '',
    });
    const error = state<unknown>(undefined);

    const actionValue = props.action;
    const method = (props.method ?? 'post').toUpperCase();
    const actionUrl = typeof actionValue === 'string' ? actionValue : undefined;

    const handleSubmit = (event: SubmitEvent): void => {
      props.onSubmit?.(event);
      if (event.defaultPrevented || props.enhance === false) {
        return;
      }
      const form = event.currentTarget as HTMLFormElement | null;
      if (form === null) {
        return;
      }
      event.preventDefault();
      error.value = undefined;
      status.value = { pending: true, method, action: actionUrl ?? form.action };
      void (async () => {
        try {
          const formData = new FormData(form);
          if (isServerAction(actionValue)) {
            const result = await actionValue(formData);
            const router = getRouter();
            if (router !== null) {
              router.setActionData(result);
              router.revalidate();
            }
          } else {
            const router = getRouter();
            if (router === null) {
              form.submit();
              return;
            }
            await router.submit(formData, {
              action: actionUrl,
              method,
              replace: props.replace === true,
            });
          }
        } catch (submitError) {
          error.value = submitError;
          console.error('[jango] Form submission failed:', submitError);
        } finally {
          status.value = {
            pending: false,
            method,
            action: actionUrl ?? '',
          };
        }
      })();
    };

    const {
      action: _action,
      method: _method,
      replace: _replace,
      enhance,
      onSubmit: _onSubmit,
      children,
      ...rest
    } = props;

    const form = createElement(
      'form',
      {
        ...rest,
        ...(actionUrl !== undefined ? { action: actionUrl } : {}),
        method: enhance === false ? method : method.toLowerCase(),
        onSubmit: handleSubmit,
      },
      children,
    );
    return createElement(
      FormErrorContext.Provider,
      { value: error },
      createElement(FormStatusContext.Provider, { value: status }, form),
    );
  },
  { name: 'Form' },
);

export interface SubmitButtonProps {
  pendingLabel?: string;
  children?: RenderResult;
  [key: string]: unknown;
}

/**
 * Submit button that disables itself while the enclosing form is pending.
 * Reads the form status signal, so it re-renders without remounting inputs.
 */
export const SubmitButton = component(
  (props: SubmitButtonProps): RenderResult => {
    const status = useFormStatus();
    const { pendingLabel, children, disabled, ...rest } = props;
    return createElement(
      'button',
      { type: 'submit', ...rest, disabled: disabled === true || status.pending },
      status.pending && pendingLabel !== undefined ? pendingLabel : children,
    );
  },
  { name: 'SubmitButton' },
);
