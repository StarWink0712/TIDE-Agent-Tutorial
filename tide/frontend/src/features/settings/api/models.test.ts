import { afterEach, expect, it, vi } from "vitest";
import { localModels, parseModelSettings } from "./models";
import { createProviderDraft, providers } from "../model/providers";

const response = (storage: string, hasKey: boolean) => ({
  default_provider: "deepseek",
  providers: [
    {
      id: "deepseek",
      enabled: true,
      has_key: hasKey,
      revision: 1,
      credential_storage: storage,
      config: {
        endpoint: "https://api.deepseek.com",
        protocol: "openai",
        model_id: "deepseek-v4-pro",
      },
    },
  ],
});

afterEach(() => vi.unstubAllGlobals());

it("defaults replacement of an expired session key to local storage", () => {
  expect(
    parseModelSettings(response("session", false)).configs.deepseek,
  ).toMatchObject({
    apiKey: "",
    hasKey: false,
    rememberKey: true,
  });
  expect(
    parseModelSettings(response("session", true)).configs.deepseek.rememberKey,
  ).toBe(false);
  expect(
    parseModelSettings(response("keyring", true)).configs.deepseek.rememberKey,
  ).toBe(true);
});

it.each([undefined, true, false])(
  "saves the selected key persistence policy (%s)",
  async (rememberKey) => {
    const fetch = vi.fn(
      async () => new Response(JSON.stringify(response("keyring", true))),
    );
    vi.stubGlobal("fetch", fetch);
    await localModels.save("deepseek", {
      ...createProviderDraft(providers[0]),
      apiKey: "test-only-key",
      rememberKey,
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/agent/models/deepseek",
      expect.objectContaining({
        body: expect.stringContaining(`"remember_key":${rememberKey ?? true}`),
      }),
    );
  },
);
