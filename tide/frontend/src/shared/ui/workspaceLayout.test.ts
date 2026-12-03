import { expect, it } from "vitest";
import {
  defaultWorkspaceLayout,
  parseWorkspaceLayout,
} from "./workspaceLayout";

it("fills legacy layout defaults without sharing mutable objects", () => {
  expect(parseWorkspaceLayout(undefined)).toEqual(defaultWorkspaceLayout);
  expect(parseWorkspaceLayout({ researchWidth: 350 })).toEqual({
    ...defaultWorkspaceLayout,
    researchWidth: 350,
  });
  const first = parseWorkspaceLayout(undefined);
  first.watchlistWidth = 250;
  expect(parseWorkspaceLayout(undefined).watchlistWidth).toBe(206);
});

it.each([
  { watchlistWidth: 159 },
  { researchWidth: 481 },
  { conversationWidth: "240" },
  { contentWidth: null },
  { contentWidth: Infinity },
  { watchlistOpen: 1 },
  { rankingsOpen: "true" },
])("rejects invalid layout values %j", (value) => {
  expect(() => parseWorkspaceLayout(value)).toThrow();
});
