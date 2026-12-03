import { test } from "vitest";
import assert from "node:assert/strict";
import {
  providers,
  createProviderDraft,
  validateProviderConfig,
} from "./providers.ts";

test("provider templates have no saved keys and use unique identifiers", () => {
  assert.equal(
    new Set(providers.map((provider) => provider.id)).size,
    providers.length,
  );
  for (const provider of providers) {
    const draft = createProviderDraft(provider);
    assert.equal(draft.apiKey, "");
    assert.equal(draft.rememberKey, true);
    assert.ok(validateProviderConfig(draft).apiKey);
  }
});

test("DeepSeek templates use the current official API model ids", () => {
  const provider = providers.find((item) => item.id === "deepseek");
  assert.deepEqual(provider.models, ["deepseek-v4-pro", "deepseek-flash"]);
  assert.equal(createProviderDraft(provider).modelId, "deepseek-v4-pro");
});

test("configuration checks address, key and model without assuming a vendor key prefix", () => {
  const config = {
    ...createProviderDraft(providers[0]),
    apiKey: "demo-key-not-a-real-secret",
  };
  assert.deepEqual(validateProviderConfig(config), {});
  assert.deepEqual(
    Object.keys(
      validateProviderConfig({
        ...config,
        endpoint: "invalid",
        apiKey: " ",
        modelId: " ",
      }),
    ),
    ["endpoint", "apiKey", "modelId"],
  );
  assert.ok(
    validateProviderConfig({ ...config, endpoint: "javascript:alert(1)" })
      .endpoint,
  );
  assert.deepEqual(
    validateProviderConfig({
      ...config,
      endpoint: "http://localhost:1234/v1",
      modelId: "local/custom-model",
    }),
    {},
  );
});
