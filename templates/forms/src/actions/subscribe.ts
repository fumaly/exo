'use server';

/**
 * A server action: this module is executed on the server only, and the
 * exported function can be passed to `<Form action={subscribe}>`.
 */

export interface SubscribeResult {
  email?: string;
  error?: string;
  success?: boolean;
}

export async function subscribe(formData: FormData): Promise<SubscribeResult> {
  const email = String(formData.get('email') ?? '')
    .trim()
    .toLowerCase();

  if (email === '') {
    throw new Error('Enter your email address to subscribe.');
  }
  if (!email.includes('@') || email.endsWith('@')) {
    throw new Error('That email address does not look right.');
  }

  // A real action would persist the address here.
  return { email, success: true };
}
