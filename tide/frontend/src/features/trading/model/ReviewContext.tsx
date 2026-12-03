import {
  createContext,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { ReadFailure, useReadResource } from "../../../shared/lib/readResource";
import type { ReviewNotes, ReviewSource } from "./review";
import { useTrading } from "./TradingContext";

const ReviewContext = createContext<{
  source?: ReviewSource;
  notes: ReviewNotes;
  saveNote: (accountId: string, tradeId: string, text: string) => void;
} | null>(null);
export function ReviewProvider({
  source,
  children,
}: PropsWithChildren<{ source?: ReviewSource }>) {
  const [notes, setNotes] = useState<ReviewNotes>({});
  return (
    <ReviewContext
      value={{
        source,
        notes,
        saveNote: (accountId, tradeId, text) =>
          setNotes((current) => ({
            ...current,
            [accountId]: { ...current[accountId], [tradeId]: text.trim() },
          })),
      }}
    >
      {children}
    </ReviewContext>
  );
}
export function useReview() {
  const value = useContext(ReviewContext);
  if (!value) throw new Error("ReviewProvider is required");
  return value;
}
export function useAccountHistory() {
  const { source } = useReview();
  const { activeAccount } = useTrading();
  const loader = useMemo(
    () =>
      source && activeAccount
        ? async (signal: AbortSignal) => {
            const packet = await source.load(activeAccount.id, signal);
            if (packet.data.accountId !== activeAccount.id)
              throw new ReadFailure("UNAVAILABLE");
            return packet;
          }
        : undefined,
    [source, activeAccount],
  );
  return useReadResource(null, loader);
}
