import { statisticalResearchSource } from "../features/assistant/model/statisticalResearch";

export const mockResearchSource = {
  ...statisticalResearchSource,
  info: { id: "tide-sample", label: "TIDE 本地行情样例", isSample: true },
};
