/**
 * JSON-safe payload encoding shared by route data, server action arguments
 * and mutation results.
 *
 * Plain JSON is preserved as-is; values JSON cannot express are tagged:
 * `undefined`, `NaN`, `Infinity`, `-Infinity`, `-0`, `bigint`, `date`, `map`,
 * `set`, `regexp`, `error` and `url`. Decoding is strict: unknown tags are
 * rejected instead of being silently coerced.
 */
export type EncodedValue =
  | string
  | number
  | boolean
  | null
  | EncodedValue[]
  | { [key: string]: EncodedValue }
  | {
      $jango: string;
      value?: EncodedValue;
      entries?: Array<[EncodedValue, EncodedValue]>;
      values?: EncodedValue[];
    };

const TAGS = {
  undefined: '$undefined',
  nan: '$nan',
  infinity: '$infinity',
  negInfinity: '$negInfinity',
  negZero: '$negZero',
  bigint: '$bigint',
  date: '$date',
  map: '$map',
  set: '$set',
  regexp: '$regexp',
  error: '$error',
  url: '$url',
} as const;

export const MAX_PAYLOAD_BYTES = 1024 * 1024;

export class PayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PayloadError';
  }
}

/** Encode a value into a JSON-stringifiable structure. */
export function encodePayload(value: unknown, depth = 0): EncodedValue {
  if (depth > 64) {
    throw new PayloadError('Payload is nested too deeply (max depth 64).');
  }
  if (value === undefined) {
    return { $jango: TAGS.undefined };
  }
  if (value === null) {
    return null;
  }
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      if (Number.isNaN(value)) {
        return { $jango: TAGS.nan };
      }
      if (value === Number.POSITIVE_INFINITY) {
        return { $jango: TAGS.infinity };
      }
      if (value === Number.NEGATIVE_INFINITY) {
        return { $jango: TAGS.negInfinity };
      }
      if (Object.is(value, -0)) {
        return { $jango: TAGS.negZero };
      }
      return value;
    case 'bigint':
      return { $jango: TAGS.bigint, value: value.toString() };
    case 'function':
    case 'symbol':
      throw new PayloadError(
        `Cannot serialize a ${typeof value} in route data or action arguments.`,
      );
    default:
      break;
  }

  if (value instanceof Date) {
    return { $jango: TAGS.date, value: value.toISOString() };
  }
  if (value instanceof URL) {
    return { $jango: TAGS.url, value: value.href };
  }
  if (value instanceof RegExp) {
    return { $jango: TAGS.regexp, value: value.source, entries: [[value.flags, null]] };
  }
  if (value instanceof Map) {
    const entries: Array<[EncodedValue, EncodedValue]> = [];
    for (const [key, item] of value) {
      entries.push([encodePayload(key, depth + 1), encodePayload(item, depth + 1)]);
    }
    return { $jango: TAGS.map, entries };
  }
  if (value instanceof Set) {
    const values: EncodedValue[] = [];
    for (const item of value) {
      values.push(encodePayload(item, depth + 1));
    }
    return { $jango: TAGS.set, values };
  }
  if (value instanceof Error) {
    return { $jango: TAGS.error, value: value.message };
  }
  if (Array.isArray(value)) {
    return value.map((item) => encodePayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, EncodedValue> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item === undefined) {
        continue;
      }
      out[key] = encodePayload(item, depth + 1);
    }
    return out;
  }
  throw new PayloadError(`Cannot serialize value of type ${typeof value}.`);
}

/** Decode an encoded payload back into JavaScript values. */
export function decodePayload(value: EncodedValue): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decodePayload);
  }
  const tag = (value as { $jango?: unknown }).$jango;
  if (typeof tag === 'string') {
    switch (tag) {
      case TAGS.undefined:
        return undefined;
      case TAGS.nan:
        return Number.NaN;
      case TAGS.infinity:
        return Number.POSITIVE_INFINITY;
      case TAGS.negInfinity:
        return Number.NEGATIVE_INFINITY;
      case TAGS.negZero:
        return -0;
      case TAGS.bigint:
        return BigInt(String((value as { value: EncodedValue }).value));
      case TAGS.date:
        return new Date(String((value as { value: EncodedValue }).value));
      case TAGS.url:
        return new URL(String((value as { value: EncodedValue }).value));
      case TAGS.regexp: {
        const entries = (value as { entries?: Array<[EncodedValue, EncodedValue]> }).entries ?? [];
        const flags = entries[0] !== undefined ? String(decodePayload(entries[0][0])) : '';
        return new RegExp(String((value as { value: EncodedValue }).value), flags);
      }
      case TAGS.map: {
        const entries = (value as { entries?: Array<[EncodedValue, EncodedValue]> }).entries ?? [];
        return new Map(entries.map(([key, item]) => [decodePayload(key), decodePayload(item)]));
      }
      case TAGS.set: {
        const values = (value as { values?: EncodedValue[] }).values ?? [];
        return new Set(values.map(decodePayload));
      }
      case TAGS.error:
        return new Error(String((value as { value: EncodedValue }).value));
      default:
        throw new PayloadError(`Unknown payload tag "${tag}".`);
    }
  }
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = decodePayload(item as EncodedValue);
  }
  return out;
}

/** Encode and stringify, enforcing a size limit. */
export function encodePayloadJson(value: unknown, maxBytes = MAX_PAYLOAD_BYTES): string {
  const json = JSON.stringify(encodePayload(value));
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > maxBytes) {
    throw new PayloadError(`Serialized payload exceeds the ${maxBytes} byte limit.`);
  }
  return json;
}

/** Parse and decode JSON produced by `encodePayloadJson`. */
export function decodePayloadJson(json: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new PayloadError('Payload is not valid JSON.');
  }
  return decodePayload(parsed as EncodedValue);
}
