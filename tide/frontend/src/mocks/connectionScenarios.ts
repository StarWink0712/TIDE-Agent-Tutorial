import {
  ReadFailure,
  type DataPacket,
  type FailureCode,
  type ReadLoader,
} from "../shared/lib/readResource";

export const mockMarketUpdatedAt = "2026-11-30T14:55:00+08:00";
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}
// Deterministic read sequences used only by tests, never as a UI state switcher.
export function readSequence<T>(
  ...steps: (DataPacket<T> | FailureCode)[]
): ReadLoader<T> {
  let index = 0;
  return async () => {
    const step = steps[index++];
    if (!step) throw new Error("No read scenario remaining");
    if (typeof step === "string") throw new ReadFailure(step);
    return step;
  };
}
