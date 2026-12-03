import { test } from "vitest";
import assert from "node:assert/strict";
import { contracts, generateCandles } from "./market.js";
import { filterContracts } from "../features/market/model/selectors.js";
import { movingAverage } from "../features/charts/model/math.js";

test("generated chart fixtures are deterministic and consistent with selected quote", () => {
  for (const contract of contracts) {
    const candles = generateCandles(contract);
    assert.deepEqual(candles, generateCandles(contract));
    assert.equal(candles.at(-1).close, contract.price);
    assert.ok(
      Math.abs(candles.at(-1).close - candles.at(-1).open) <
        contract.price * 0.01,
    );
    candles.forEach((candle, index) => {
      assert.ok(candle.high >= Math.max(candle.open, candle.close));
      assert.ok(candle.low <= Math.min(candle.open, candle.close));
      assert.ok(candle.volume > 0);
      if (index) assert.ok(candle.time > candles[index - 1].time);
    });
  }
});

test("search supports Chinese names, case-insensitive codes, groups and no results", () => {
  assert.equal(filterContracts(contracts, "沪铜", "全部")[0].id, "SHFE.cu2701");
  assert.equal(filterContracts(contracts, " CU2701 ", "金属").length, 1);
  assert.equal(filterContracts(contracts, "CU2701", "能源").length, 0);
  assert.equal(filterContracts(contracts, "不存在", "全部").length, 0);
});

test("periods change chart data and moving averages skip incomplete windows", () => {
  assert.notDeepEqual(
    generateCandles(contracts[0], "日K"),
    generateCandles(contracts[0], "5分钟"),
  );
  assert.deepEqual(
    movingAverage([{ close: 2 }, { close: 4 }, { close: 6 }], 2),
    [null, 3, 5],
  );
});
