import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { parseWorkspaceConfig } from "./workspaceConfig";

it("reads the same workspace document as the Python API fixture", () => {
  const fixture = JSON.parse(
    readFileSync(
      resolve(
        process.cwd(),
        "../business-service/tests/fixtures/workspace-v1.json",
      ),
      "utf8",
    ),
  );
  expect(parseWorkspaceConfig(fixture)).toEqual(fixture.sections);
});
