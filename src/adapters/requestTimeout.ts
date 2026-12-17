import type { ApiResult } from "../types";

/**
 * Runs an API request with a hard client-side deadline so the UI never spins forever on
 * flaky mobile networks. Aborting `parentSignal` still aborts the request.
 */
export async function withRequestTimeout<T>(
  parentSignal: AbortSignal,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<ApiResult<T>>,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();
  if (parentSignal.aborted) {
    controller.abort();
  } else {
    parentSignal.addEventListener("abort", abortFromParent, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ApiResult<T>>((resolve) => {
    timer = setTimeout(() => {
      resolve({
        ok: false,
        error: {
          code: "SERVER_ERROR",
          status: 504,
          message: "Server WAiNK terlalu lama merespons. Coba lagi.",
        },
      });
      controller.abort();
    }, timeoutMs);
  });

  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", abortFromParent);
  }
}
