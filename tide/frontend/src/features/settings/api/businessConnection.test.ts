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
        { ...business, kind: "model" },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("maps local session failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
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
