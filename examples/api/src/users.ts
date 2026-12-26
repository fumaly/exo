/** In-memory user store (per server process). */
export interface User {
  id: number;
  name: string;
  email: string;
}

let nextId = 3;
export const users: User[] = [
  { id: 1, name: 'Ada Lovelace', email: 'ada@example.com' },
  { id: 2, name: 'Grace Hopper', email: 'grace@example.com' },
];

export function create(input: { name?: unknown; email?: unknown }): User | string {
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    return 'Body must include a non-empty string "name".';
  }
  if (typeof input.email !== 'string' || !input.email.includes('@')) {
    return 'Body must include a valid string "email".';
  }
  const user: User = { id: nextId++, name: input.name.trim(), email: input.email.trim() };
  users.push(user);
  return user;
}

export function update(
  id: number,
  input: { name?: unknown; email?: unknown },
): User | undefined | string {
  const user = users.find((u) => u.id === id);
  if (user === undefined) {
    return undefined;
  }
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim() === '') {
      return '"name" must be a non-empty string.';
    }
    user.name = input.name.trim();
  }
  if (input.email !== undefined) {
    if (typeof input.email !== 'string' || !input.email.includes('@')) {
      return '"email" must be a valid string.';
    }
    user.email = input.email.trim();
  }
  return user;
}

export function remove(id: number): boolean {
  const index = users.findIndex((u) => u.id === id);
  if (index === -1) {
    return false;
  }
  users.splice(index, 1);
  return true;
}
