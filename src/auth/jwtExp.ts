/**
 * Reads the `exp` claim (as epoch milliseconds) from a JWT payload strictly
 * for client-side silent refresh scheduling. Cryptographic signature and claim
 * validation are performed server-side by waink-api.
 */
export function parseJwtExpMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const decoded = atob(padded);
    const payload: unknown = JSON.parse(decoded);

    if (
      typeof payload === "object" &&
      payload !== null &&
      "exp" in payload &&
      typeof (payload as { exp: unknown }).exp === "number" &&
      Number.isFinite((payload as { exp: number }).exp)
    ) {
      return (payload as { exp: number }).exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}
