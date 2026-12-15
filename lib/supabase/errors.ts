export type SupabaseErrorLike = {
  code?: string;
  message?: string;
};

const staleSessionCodes = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_expired",
]);

export function isStaleSessionError(
  error: SupabaseErrorLike,
): boolean {
  return (
    error.code !== undefined
    && staleSessionCodes.has(error.code)
  );
}

export function isMissingSchemaCacheTableError(
  error: SupabaseErrorLike,
  tableName: string,
): boolean {
  return (
    error.code === "PGRST205"
    && error.message?.includes(`public.${tableName}`) === true
  );
}
