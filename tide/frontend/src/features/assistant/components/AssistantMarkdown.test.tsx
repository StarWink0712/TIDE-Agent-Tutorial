import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { assistantMarkdown } from "../../../testing/fixtures/assistantMarkdown";
import AssistantMarkdown from "./MarkdownRenderer";

it("renders headings, nested lists, numbered paragraphs, tables and links", () => {
  const { container } = render(
    <AssistantMarkdown>{assistantMarkdown}</AssistantMarkdown>,
  );
  expect(screen.getByRole("heading", { name: "1. 数据准备" })).toHaveProperty(
    "tagName",
    "H3",
  );
  expect(container.querySelector("ul ul")).not.toBeNull();
  const ordered = container.querySelector("ol");
  expect(ordered).toHaveAttribute("start", "9");
  expect(ordered?.children).toHaveLength(2);
  expect(ordered?.querySelector("li p")).not.toBeNull();
  expect(ordered?.querySelector("li table")).not.toBeNull();
  expect(screen.getAllByRole("table")).toHaveLength(2);
  expect(screen.getByRole("columnheader", { name: "用途" })).toHaveStyle({
    textAlign: "right",
  });
  expect(container.querySelector("strong")).toHaveTextContent("成交量");
  const link = screen.getByRole("link", { name: "TqSdk 文档" });
  expect(link).toHaveAttribute(
    "href",
    "https://doc.shinnytech.com/tqsdk/latest/",
  );
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
  expect(screen.getAllByRole("checkbox")[0]).toBeDisabled();
});

it("highlights and copies code, preserves blank lines and reports copy failures", async () => {
  const user = userEvent.setup();
  const source = "prices = [3500, 3512]\n\nprint(prices)";
  const { container } = render(
    <AssistantMarkdown>{"```python\n" + source + "\n```"}</AssistantMarkdown>,
  );
  await waitFor(() =>
    expect(container.querySelector('pre [style*="--sdm-c: #"]')).not.toBeNull(),
  );
  const copy = screen.getByRole("button", { name: "复制代码" });
  await user.click(copy);
  expect((await navigator.clipboard.readText()).trimEnd()).toBe(source);
  expect(screen.getByRole("status")).toHaveTextContent("已复制");
  expect(container.querySelectorAll("pre code > span")).toHaveLength(3);
  expect(container.querySelector("pre code")?.children[1]).toHaveTextContent(
    "",
  );

  const second = render(
    <AssistantMarkdown>{"```text\nnext\n```"}</AssistantMarkdown>,
  );
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
    new Error("denied"),
  );
  await user.click(
    within(second.container).getByRole("button", { name: "复制代码" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("复制失败");
});

it("renders partial streaming blocks and settles to the complete Markdown", () => {
  const { container, rerender } = render(
    <AssistantMarkdown isStreaming>{"正在解释**成交量"}</AssistantMarkdown>,
  );
  expect(container.querySelector("strong")).toHaveTextContent("成交量");
  rerender(
    <AssistantMarkdown isStreaming>{"```python\nprint(1)"}</AssistantMarkdown>,
  );
  expect(container.querySelector("pre")).toHaveTextContent("print(1)");
  expect(screen.getByRole("button", { name: "复制代码" })).toBeDisabled();
  rerender(
    <AssistantMarkdown isStreaming>
      {"| 合约 | 价格 |\n| --- | ---: |\n| 沪铜 | 900"}
    </AssistantMarkdown>,
  );
  expect(screen.getByRole("table")).toHaveTextContent("沪铜");
  rerender(<AssistantMarkdown>{assistantMarkdown}</AssistantMarkdown>);
  expect(screen.getAllByRole("table")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "复制代码" })).toBeEnabled();
});

it.each([false, true])(
  "keeps HTML, images and unsafe URLs inert (streaming=%s)",
  (isStreaming) => {
    const { container } = render(
      <AssistantMarkdown isStreaming={isStreaming}>
        {`<script>alert(1)</script>

<iframe src="https://example.com"></iframe>

<b>HTML 不生成元素</b>

![外链图片](https://example.com/tracking.png)

[危险链接](javascript:alert%281%29)

[数据链接](data:text/html,test)

[普通链接](https://example.com)
`}
      </AssistantMarkdown>,
    );
    expect(container.querySelector("script, iframe, img, b")).toBeNull();
    expect(screen.queryByRole("link", { name: "危险链接" })).toBeNull();
    expect(screen.queryByRole("link", { name: "数据链接" })).toBeNull();
    expect(screen.getByRole("link", { name: "普通链接" })).toHaveAttribute(
      "href",
      "https://example.com/",
    );
  },
);
