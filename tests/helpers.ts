import { act, fireEvent, screen } from "@testing-library/react";

/**
 * Simulates holding the tactical Hold-to-Lock button until lock completes.
 * Works with both real timers (pass `holdLockDurationMs={20}` on <App />)
 * and fake timers (pass `useFakeTimers: true` + `durationMs`).
 */
export async function holdLockToScan(options?: {
  durationMs?: number;
  useFakeTimers?: boolean;
  advanceTimers?: (ms: number) => void;
}) {
  const durationMs = options?.durationMs ?? 25;
  const button = screen.getByTestId("hold-lock-button");

  await act(async () => {
    fireEvent.pointerDown(button, { pointerId: 1 });
  });

  if (options?.useFakeTimers && options.advanceTimers) {
    await act(async () => {
      options.advanceTimers!(durationMs);
      await Promise.resolve();
      await Promise.resolve();
    });
  } else {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, durationMs + 15));
    });
  }

  await act(async () => {
    fireEvent.pointerUp(button, { pointerId: 1 });
    await Promise.resolve();
    await Promise.resolve();
  });
}
