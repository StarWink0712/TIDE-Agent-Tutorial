import { test } from "vitest";
import assert from "node:assert/strict";
import {
  bollingerBands,
  macd,
  rsi,
  defaultIndicatorParams,
  validateIndicatorParams,
} from "./indicators.js";

const candles = (values) => values.map((close) => ({ close }));
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test("BOLL uses a complete window and population standard deviation", () => {
  const values = bollingerBands(candles([1, 2, 3, 4]), 3, 2);
  assert.deepEqual(values.middle, [null, null, 2, 3]);
  assert.deepEqual(values.upper.slice(0, 2), [null, null]);
  near(values.upper[2], 2 + 2 * Math.sqrt(2 / 3));
  near(values.lower[3], 3 - 2 * Math.sqrt(2 / 3));
  assert.deepEqual(bollingerBands(candles([5, 5, 5]), 2, 2), {
    middle: [null, 5, 5],
    upper: [null, 5, 5],
    lower: [null, 5, 5],
  });
});

test("MACD seeds EMA at the first close and doubles DIF minus DEA", () => {
  const values = macd(candles([1, 2, 3]), 2, 3, 2);
  [0, 1 / 6, 11 / 36].forEach((value, index) => near(values.dif[index], value));
  [0, 1 / 9, 13 / 54].forEach((value, index) => near(values.dea[index], value));
  [0, 1 / 9, 7 / 54].forEach((value, index) =>
    near(values.histogram[index], value),
  );
  assert.deepEqual(macd(candles([5, 5, 5]), 2, 3, 2).histogram, [0, 0, 0]);
});

test("RSI uses Wilder smoothing after the initial average of N changes", () => {
  const values = rsi(candles([1, 2, 1, 3, 2]), 2);
  assert.deepEqual(values.slice(0, 3), [null, null, 50]);
  near(values[3], (100 * 1.25) / 1.5);
  near(values[4], 50);
  assert.deepEqual(rsi(candles([1, 2, 3, 4]), 2), [null, null, 100, 100]);
  assert.deepEqual(rsi(candles([4, 3, 2, 1]), 2), [null, null, 0, 0]);
  assert.deepEqual(rsi(candles([2, 2, 2, 2]), 2), [null, null, 50, 50]);
});

test("incomplete windows stay null instead of displaying zero", () => {
  assert.deepEqual(bollingerBands(candles([1, 2]), 3, 2).middle, [null, null]);
  assert.deepEqual(rsi(candles([1, 2]), 3), [null, null]);
  assert.deepEqual(rsi([], 3), []);
  assert.deepEqual(macd([], 2, 3, 2), { dif: [], dea: [], histogram: [] });
});

test("indicator parameters validate ranges, steps and MACD ordering", () => {
  assert.deepEqual(validateIndicatorParams(defaultIndicatorParams), {});
  const errors = validateIndicatorParams({
    ...defaultIndicatorParams,
    maFast: "",
    maMedium: 2.5,
    maSlow: 61,
    bollPeriod: "abc",
    bollMultiplier: 1.2,
    macdFast: 26,
    macdSlow: 12,
    rsiPeriod: Infinity,
  });
  assert.deepEqual(
    Object.keys(errors).sort(),
    [
      "maFast",
      "maMedium",
      "maSlow",
      "bollPeriod",
      "bollMultiplier",
      "macdFast",
      "rsiPeriod",
    ].sort(),
  );
  assert.ok(
    validateIndicatorParams({ ...defaultIndicatorParams, macdFast: 26 })
      .macdFast,
  );
  assert.deepEqual(
    validateIndicatorParams({
      ...defaultIndicatorParams,
      maFast: "2",
      maSlow: 60,
      bollMultiplier: "0.5",
    }),
    {},
  );
});
