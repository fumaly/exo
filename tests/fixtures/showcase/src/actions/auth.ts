'use server';

import { redirect } from '@fumaly/exo/router';

export async function goHome(): Promise<never> {
  redirect('/');
}

export async function fail(): Promise<never> {
  throw new Error('Action failed on purpose.');
}
