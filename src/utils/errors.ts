/**
 * Extracts a readable error message from Error instances, Supabase PostgREST/Auth
 * error objects ({ message, code, details, hint }), or plain strings.
 */
export function formatErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }

  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }

  if (typeof err === 'object' && err !== null) {
    const record = err as Record<string, unknown>;
    const rawMessage =
      typeof record.message === 'string'
        ? record.message.trim()
        : typeof record.error_description === 'string'
          ? record.error_description.trim()
          : '';
    const code = typeof record.code === 'string' ? record.code.trim() : '';
    const hint = typeof record.hint === 'string' ? record.hint.trim() : '';

    if (rawMessage) {
      if (
        code === 'PGRST205' ||
        code === '42P01' ||
        /could not find the table|relation .* does not exist/i.test(rawMessage)
      ) {
        return `Database tables are not set up (${code ? `${code}: ` : ''}${rawMessage}). Run migrations 0001–0008 in the Supabase SQL Editor.`;
      }

      if (code === 'PGRST200' || /could not find a relationship/i.test(rawMessage)) {
        return `Database table relationship is missing (${code ? `${code}: ` : ''}${rawMessage}). Run migration 0008 in the Supabase SQL Editor.`;
      }

      if (code === '42501' || /permission denied/i.test(rawMessage)) {
        return `Database permission denied (${code ? `${code}: ` : ''}${rawMessage}). Run migrations 0007 and 0008 in the Supabase SQL Editor.`;
      }

      const prefix = code ? `[${code}] ` : '';
      const suffix = hint ? ` (${hint})` : '';
      return `${prefix}${rawMessage}${suffix}`;
    }
  }

  return fallback;
}
