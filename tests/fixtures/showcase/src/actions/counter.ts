'use server';

const SERVER_ONLY_SECRET = 'TOP_SECRET_SERVER_VALUE';

export async function increment(value: number): Promise<{ value: number; token: string }> {
  return { value: value + 1, token: SERVER_ONLY_SECRET.slice(0, 4) };
}

export async function createUser(formData: FormData): Promise<{ name: string; ok: boolean }> {
  const name = String(formData.get('name') ?? '');
  if (name.length < 2) {
    throw new Error('Name is too short.');
  }
  return { name, ok: true };
}

export async function saveNote(formData: FormData): Promise<{ saved: string }> {
  return { saved: String(formData.get('note') ?? '') };
}
