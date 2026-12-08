// Express's body parser rejects a request before Nest sees it, e.g. a body
// over the size limit (413). Nest maps only its bad-JSON error; the rest keep
// their own 4xx status, and `expose` marks the message as safe to show.
export function isClientHttpError(
  exception: unknown,
): exception is Error & { status: number } {
  if (!(exception instanceof Error)) return false;
  const { status, expose } = exception as {
    status?: unknown;
    expose?: unknown;
  };
  return (
    expose === true &&
    typeof status === 'number' &&
    status >= 400 &&
    status < 500
  );
}
