import { isRecord } from "../../../shared/lib/configValidation";

import {
  boardColumns,
  type BoardColumn,
  type WatchboardBody,
} from "../../market/model/watchboard";
export {
  boardColumns,
  type BoardColumn,
  type WatchboardBody,
} from "../../market/model/watchboard";

export type ContentBody =
  | WatchboardBody
  | { kind: "document"; text: string; format: "markdown" | "text" }
  | { kind: "code"; text: string; language: "python" | "json" | "text" };
export interface ContentVersion {
  revision: number;
  title: string;
  body: ContentBody;
  updatedAt: string;
}
export interface AssistantContent {
  id: string;
  conversationId: string;
  versions: ContentVersion[];
}
export interface ContentView {
  openIds: string[];
  activeId: string | null;
  mode: "hidden" | "split" | "expanded";
}
export interface ContentReference {
  id: string;
  revision: number;
}
export interface ContentSnapshot extends ContentVersion {
  id: string;
}
export const emptyContentView: ContentView = {
  openIds: [],
  activeId: null,
  mode: "hidden",
};
export function latestContent(item: AssistantContent): ContentVersion {
  return item.versions[item.versions.length - 1];
}
export function mergeContent(
  items: AssistantContent[],
  incoming: AssistantContent,
): AssistantContent[] {
  const previous = items.find((item) => item.id === incoming.id);
  if (
    previous &&
    (previous.conversationId !== incoming.conversationId ||
      latestContent(previous).revision >= latestContent(incoming).revision)
  )
    return items;
  return previous
    ? items.map((item) => (item.id === incoming.id ? incoming : item))
    : [...items, incoming];
}
export function openContent(view: ContentView, id: string): ContentView {
  return {
    openIds: view.openIds.includes(id) ? view.openIds : [...view.openIds, id],
    activeId: id,
    mode: view.mode === "expanded" ? "expanded" : "split",
  };
}
export function closeContent(view: ContentView, id: string): ContentView {
  const index = view.openIds.indexOf(id);
  const openIds = view.openIds.filter((item) => item !== id);
  return {
    openIds,
    activeId:
      view.activeId === id
        ? (openIds[Math.min(index, openIds.length - 1)] ?? null)
        : view.activeId,
    mode: openIds.length ? view.mode : "hidden",
  };
}
export function reviseContent(
  item: AssistantContent,
  expectedRevision: number,
  title: string,
  body: ContentBody,
): AssistantContent {
  if (latestContent(item).revision !== expectedRevision)
    throw new Error("内容已更新，请重新打开后修改。");
  return {
    ...item,
    versions: [
      ...item.versions,
      {
        revision: expectedRevision + 1,
        title: title.trim(),
        body: structuredClone(body),
        updatedAt: new Date().toISOString(),
      },
    ],
  };
}
export function linkedContentSnapshot(
  contents: AssistantContent[],
  conversationId: string,
  reference?: ContentReference | null,
): ContentSnapshot | null {
  const item = contents.find(
    (item) =>
      item.id === reference?.id && item.conversationId === conversationId,
  );
  const version = item?.versions.find(
    (version) => version.revision === reference?.revision,
  );
  return item && version ? structuredClone({ id: item.id, ...version }) : null;
}

function isColumn(value: unknown): value is BoardColumn {
  return typeof value === "string" && Object.hasOwn(boardColumns, value);
}
export function parseContentFile(
  value: unknown,
): Pick<ContentVersion, "title" | "body"> {
  if (
    !isRecord(value) ||
    value.schema !== "tide.content.v1" ||
    typeof value.title !== "string" ||
    !value.title.trim() ||
    value.title.length > 80 ||
    !isRecord(value.body)
  )
    throw new Error("内容文件格式无效。");
  const body = value.body;
  if (body.kind === "watchboard") {
    if (
      !Array.isArray(body.symbols) ||
      body.symbols.length < 1 ||
      body.symbols.length > 16 ||
      !body.symbols.every(
        (symbol): symbol is string =>
          typeof symbol === "string" &&
          symbol.length > 0 &&
          symbol.length <= 128,
      ) ||
      new Set(body.symbols).size !== body.symbols.length ||
      !Array.isArray(body.columns) ||
      !body.columns.length ||
      !body.columns.every(isColumn) ||
      new Set(body.columns).size !== body.columns.length ||
      (body.period !== "1分钟" && body.period !== "日K")
    )
      throw new Error("看板的合约、报价列或周期无效。");
    return {
      title: value.title.trim(),
      body: {
        kind: "watchboard",
        symbols: body.symbols,
        columns: body.columns,
        period: body.period,
      },
    };
  }
  if (typeof body.text !== "string" || body.text.length > 200000)
    throw new Error("正文无效或超过 200,000 字。");
  if (
    body.kind === "document" &&
    (body.format === "markdown" || body.format === "text")
  )
    return {
      title: value.title.trim(),
      body: { kind: "document", text: body.text, format: body.format },
    };
  if (
    body.kind === "code" &&
    (body.language === "python" ||
      body.language === "json" ||
      body.language === "text")
  )
    return {
      title: value.title.trim(),
      body: { kind: "code", text: body.text, language: body.language },
    };
  throw new Error("不支持此内容类型。");
}
