/**
 * Error boundaries.
 *
 * ```tsx
 * <ErrorBoundary fallback={(error) => <p>Failed: {error.message}</p>}>
 *   <DangerousWidget />
 * </ErrorBoundary>
 * ```
 *
 * Boundaries catch errors thrown while rendering or patching their subtree,
 * on both the server and the client. Event-handler errors are not caught
 * (they happen outside of a render pass); handle those in the handler.
 */
import type { ComponentFunction, RenderResult } from '@fumaly/jango-shared';

export type ErrorBoundaryFallback =
  RenderResult | ((error: unknown, reset: () => void) => RenderResult);

export interface ErrorBoundaryProps {
  children?: RenderResult;
  [key: string]: unknown;
  fallback: ErrorBoundaryFallback;
  /** Called once per caught error; useful for logging. */
  onError?: (error: unknown) => void;
}

export interface ErrorBoundaryComponent extends ComponentFunction<ErrorBoundaryProps> {
  readonly __jangoErrorBoundary: true;
}

/**
 * Boundary component. The renderers intercept its subtree; the function body
 * only forwards children so a boundary can also be rendered by a plain
 * renderer without interception.
 */
export const ErrorBoundary: ErrorBoundaryComponent = Object.assign(
  (props: ErrorBoundaryProps): RenderResult => props.children,
  { __jangoErrorBoundary: true as const },
);
Object.defineProperty(ErrorBoundary, 'displayName', { value: 'ErrorBoundary' });

/** True when a component function is an error boundary. */
export function isErrorBoundary(fn: unknown): fn is ErrorBoundaryComponent {
  return (
    typeof fn === 'function' &&
    (fn as { __jangoErrorBoundary?: boolean }).__jangoErrorBoundary === true
  );
}

/** Build the fallback render result for a caught error. */
export function renderBoundaryFallback(
  props: ErrorBoundaryProps,
  error: unknown,
  reset: () => void,
): RenderResult {
  if (typeof props.fallback === 'function') {
    return (props.fallback as (error: unknown, reset: () => void) => RenderResult)(error, reset);
  }
  return props.fallback;
}

/** Describe a thrown value for diagnostics. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
