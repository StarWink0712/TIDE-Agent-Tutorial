import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { movingAverage } from "../features/charts/model/math.js";
import {
  bollingerBands,
  macd,
  rsi,
} from "../features/charts/model/indicators.js";

const fixture = JSON.parse(
  readFileSync(
    resolve(
      process.cwd(),
      "../business-service/tests/fixtures/indicators-v1.json",
    ),
    "utf8",
  ),
);
for (const sample of fixture.cases) {
  it(`matches shared backend fixture: ${sample.request.id}`, () => {
    const candles = sample.closes.map((close) => ({ close }));
    const request = sample.request;
    let result;
    if (request.name === "MA")
      result = { ma: movingAverage(candles, request.period) };
    else if (request.name === "BOLL")
      result = bollingerBands(candles, request.period, request.multiplier);
    else if (request.name === "MACD")
      result = macd(candles, request.fast, request.slow, request.signal);
    else result = { rsi: rsi(candles, request.period) };
    for (const [key, expected] of Object.entries(sample.expected)) {
      expect(result[key]).toHaveLength(expected.length);
      expected.forEach((value, index) => {
        if (value === null) expect(result[key][index]).toBeNull();
        else expect(result[key][index]).toBeCloseTo(value, 10);
      });
    }
  });
}
