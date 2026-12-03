import { lazy, Suspense } from "react";
import "../markdown.css";

const MarkdownRenderer = lazy(() => import("./MarkdownRenderer"));

export default function AssistantMarkdown({
  children,
  isStreaming = false,
}: {
  children: string;
  isStreaming?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <div className="assistant-markdown assistant-markdown-loading">
          {children}
        </div>
      }
    >
      <MarkdownRenderer isStreaming={isStreaming}>{children}</MarkdownRenderer>
    </Suspense>
  );
}
