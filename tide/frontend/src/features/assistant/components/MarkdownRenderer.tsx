import { useState } from "react";
import {
  Streamdown,
  defaultRehypePlugins,
  defaultUrlTransform,
  type Components,
} from "streamdown";
import { code } from "@streamdown/code";
import { cjk } from "@streamdown/cjk";

const plugins = { code, cjk };
// Omit rehype-raw: model output and imported documents remain Markdown, not HTML.
const rehypePlugins = [
  defaultRehypePlugins.sanitize,
  defaultRehypePlugins.undoubleClobberPrefix,
  defaultRehypePlugins.harden,
];
const components: Components = {
  strong: ({ children }) => <strong>{children}</strong>,
  a: ({ href, children, title }) =>
    href && href !== "streamdown:incomplete-link" ? (
      <a href={href} title={title} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
};

export default function MarkdownRenderer({
  children,
  isStreaming = false,
}: {
  children: string;
  isStreaming?: boolean;
}) {
  const [copyError, setCopyError] = useState(false);
  return (
    <div className="assistant-markdown">
      <Streamdown
        mode={isStreaming ? "streaming" : "static"}
        isAnimating={isStreaming}
        plugins={plugins}
        components={components}
        rehypePlugins={rehypePlugins}
        remarkRehypeOptions={{ allowDangerousHtml: false }}
        urlTransform={defaultUrlTransform}
        skipHtml
        disallowedElements={["img"]}
        lineNumbers={false}
        controls={{
          table: false,
          code: {
            copy: {
              onCopy: () => setCopyError(false),
              onError: () => setCopyError(true),
            },
            download: false,
          },
        }}
        translations={{ copyCode: "复制代码", copied: "已复制" }}
      >
        {children}
      </Streamdown>
      {copyError && (
        <p className="assistant-markdown-error" role="alert">
          复制失败，请选择代码后复制。
        </p>
      )}
    </div>
  );
}
