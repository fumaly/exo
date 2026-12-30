/**
 * Route contexts and hooks, shared by the server renderer and the client
 * router. All contexts hold stable "readable" objects so components
 * re-render when route data or navigation state changes, even when the
 * provider component itself is not re-created.
 */
import { createContext, type State, useContext } from '@fumaly/jango-core';
import type { PageMetadata, RouteData, RouteParams, RouteSnapshot } from './types';

/** Anything a component can read reactively. */
export interface Readable<T> {
  readonly value: T;
}

export function readable<T>(value: T): Readable<T> {
  return { value };
}

export interface NavigationState {
  state: 'idle' | 'loading' | 'submitting';
  path: string;
  method: string | null;
}

export interface RouteContextValue {
  path: string;
  params: RouteParams;
  query: Record<string, string>;
  status: number;
  isPending: boolean;
}

export const RouteContext = createContext<Readable<RouteContextValue> | null>(null, {
  name: 'JangoRoute',
});
export const RouteDataContext = createContext<Readable<RouteData> | null>(null, {
  name: 'JangoRouteData',
});
export const RouteMetadataContext = createContext<Readable<PageMetadata | null> | null>(null, {
  name: 'JangoRouteMetadata',
});
export const ActionDataContext = createContext<Readable<unknown> | null>(null, {
  name: 'JangoActionData',
});
export const NavigationContext = createContext<Readable<NavigationState> | null>(null, {
  name: 'JangoNavigation',
});
export const LayoutIndexContext = createContext<number>(-1, { name: 'JangoLayoutIndex' });
export const FormStatusContext = createContext<Readable<FormStatus> | null>(null, {
  name: 'JangoFormStatus',
});
export const FormErrorContext = createContext<Readable<unknown> | null>(null, {
  name: 'JangoFormError',
});

export interface FormStatus {
  pending: boolean;
  method: string;
  action: string;
}

const IDLE_NAVIGATION: NavigationState = { state: 'idle', path: '/', method: null };

/** Current route params (`/blog/:slug` -> `{ slug }`). */
export function useParams<T extends RouteParams = RouteParams>(): T {
  const route = useContext(RouteContext);
  return (route?.value.params ?? {}) as T;
}

/** Current query string as a plain object. */
export function useQuery(): Record<string, string> {
  const route = useContext(RouteContext);
  return route?.value.query ?? {};
}

/** Current route path, params, query and status. */
export function useRoute(): RouteContextValue {
  const route = useContext(RouteContext);
  return route?.value ?? { path: '/', params: {}, query: {}, status: 200, isPending: false };
}

/** Route metadata exported by the page module. */
export function useMetadata(): PageMetadata | null {
  const metadata = useContext(RouteMetadataContext);
  return metadata?.value ?? null;
}

/**
 * Loader data for the current page or layout.
 *
 * Inside a layout, returns that layout's own loader result; inside a page,
 * returns the page loader result. Must be called during render.
 */
export function useLoaderData<T = unknown>(): T {
  const data = useContext(RouteDataContext);
  const index = useContext(LayoutIndexContext);
  if (data === null) {
    return undefined as T;
  }
  const value = data.value;
  if (index < 0) {
    return value.page as T;
  }
  return value.layouts[index] as T;
}

/** Data returned by the most recent action submission for this route. */
export function useActionData<T = unknown>(): T | undefined {
  const action = useContext(ActionDataContext);
  return action?.value as T | undefined;
}

/** Navigation state: `idle`, `loading` or `submitting`. */
export function useNavigation(): NavigationState {
  const navigation = useContext(NavigationContext);
  return navigation?.value ?? IDLE_NAVIGATION;
}

/** Pending state of the enclosing `<Form>`. */
export function useFormStatus(): FormStatus {
  const status = useContext(FormStatusContext);
  return status?.value ?? { pending: false, method: 'get', action: '' };
}

/** Error thrown by the most recent form submission, if any. */
export function useFormError(): unknown {
  const error = useContext(FormErrorContext);
  return error?.value;
}

/** @internal Create a signal-backed readable for client use. */
export function signalReadable<T>(signal: State<T>): Readable<T> {
  return signal;
}

/** Route snapshot -> context values (used by tests and tooling). */
export function contextValuesFor(snapshot: RouteSnapshot): RouteContextValue {
  return {
    path: snapshot.path,
    params: snapshot.params,
    query: snapshot.query,
    status: snapshot.status,
    isPending: false,
  };
}
