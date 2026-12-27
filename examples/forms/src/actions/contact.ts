'use server';

export interface SubscribeResult {
  email?: string;
  error?: string;
  success?: boolean;
}

export async function subscribe(formData: FormData): Promise<SubscribeResult> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email.includes('@')) {
    return { email, error: 'Enter a valid email address.' };
  }
  return { email, success: true };
}
