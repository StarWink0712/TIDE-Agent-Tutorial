import { afterEach, describe, expect, it, vi } from "vitest";
import { businessConnectionProbe } from "./businessConnection";

const business = {
  id: "business",
  kind: "business" as const,
  name: "本地业务服务",
  configured: true,
  enabled: true,
  revision: 0,
  href: "/settings",
};
afterEach(() => vi.unstubAllGlobals());

describe("business connection", () => {
  it("accepts readiness from the real service", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ status: "ready", storage: "ready" })),
        ),
    );
    await expect(
      businessConnectionProbe(business, new AbortController().signal),
    ).resolves.toBeUndefined();
  });
  it("does not mark unimplemented services connected", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      businessConnectionProbe(
        { ...business, kind: "account" },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("checks models through the Agent gateway", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    await expect(
      businessConnectionProbe(
        { ...business, id: "model:configured-provider", kind: "model" },
        signal,
      ),
    ).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/agent/models/configured-provider/check",
      expect.objectContaining({ method: "POST", signal }),
    );
  });
  it("maps local session failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: "AUTH_REQUIRED", message: "expired" },
          }),
          { status: 401 },
        ),
      ),
    );
    await expect(
      businessConnectionProbe(business, new AbortController().signal),
    ).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  });
});
