import { test } from "vitest";
import assert from "node:assert/strict";
import { generateCandles } from "./market.js";
import {
  marketContracts,
  generateOrderBook,
  generateTicks,
  tradingSessions,
} from "./marketCatalog.js";
import {
  initialMarketFilters,
  selectMarketContracts,
} from "../features/market/model/selectors.js";

test("catalog separates monthly contracts and continuous series with valid mappings", () => {
  assert.equal(
    new Set(marketContracts.map((contract) => contract.id)).size,
    marketContracts.length,
  );
  assert.equal(
    marketContracts.filter((contract) => contract.kind === "future").length,
    24,
  );
  const continuous = marketContracts.filter(
    (contract) => contract.kind === "continuous",
  );
  assert.equal(continuous.length, 6);
  for (const contract of continuous) {
    const underlying = marketContracts.find(
      (item) => item.id === contract.underlyingId,
    );
    assert.equal(underlying.kind, "future");
    assert.equal(contract.price, underlying.price);
    assert.equal(contract.isMain, false);
    assert.equal(contract.expiryDate, null);
    assert.deepEqual(generateCandles(contract), generateCandles(underlying));
  }
});

test("market filters combine exchange, group, category, search and favorites", () => {
  const mainFilters = {
    ...initialMarketFilters,
    exchange: "上期所",
    group: "金属",
  };
  const metals = selectMarketContracts(marketContracts, mainFilters, []);
  assert.ok(metals.length > 1);
  assert.ok(
    metals.every(
      (contract) =>
        contract.isMain &&
        contract.exchange === "上期所" &&
        contract.group === "金属",
    ),
  );
  const favorites = selectMarketContracts(
    marketContracts,
    { ...initialMarketFilters, onlyFavorites: true },
    ["DCE.m2701"],
  );
  assert.deepEqual(
    favorites.map((contract) => contract.id),
    ["DCE.m2701"],
  );
  const months = selectMarketContracts(
    marketContracts,
    { ...initialMarketFilters, kind: "future", query: " CU2702 " },
    [],
  );
  assert.deepEqual(
    months.map((contract) => contract.id),
    ["SHFE.cu2702"],
  );
  assert.equal(
    selectMarketContracts(
      marketContracts,
      { ...initialMarketFilters, query: "不存在" },
      [],
    ).length,
    0,
  );
});

test("numeric ranking sorts volume and prices without mutating catalog order", () => {
  const ids = marketContracts.map((contract) => contract.id);
  for (const sortKey of ["change", "price", "volumeValue", "positionChange"]) {
    const sorted = selectMarketContracts(
      marketContracts,
      { ...initialMarketFilters, sortKey, direction: "desc" },
      [],
    );
    assert.ok(
      sorted.every(
        (contract, index) =>
          index === 0 || contract[sortKey] <= sorted[index - 1][sortKey],
      ),
    );
    const ascending = selectMarketContracts(
      marketContracts,
      { ...initialMarketFilters, sortKey, direction: "asc" },
      [],
    );
    assert.ok(
      ascending.every(
        (contract, index) =>
          index === 0 || contract[sortKey] >= ascending[index - 1][sortKey],
      ),
    );
  }
  assert.deepEqual(
    marketContracts.map((contract) => contract.id),
    ids,
  );
});

test("order book has ordered levels and a one-tick uncrossed spread", () => {
  for (const contract of marketContracts.filter(
    (item) => item.kind === "future",
  )) {
    const book = generateOrderBook(contract);
    assert.equal(book.asks.length, 5);
    assert.equal(book.bids.length, 5);
    assert.ok(
      Math.abs(book.asks[0].price - book.bids[0].price - contract.tick) <
        0.000001,
    );
    assert.ok(
      book.asks.every(
        (level, index) =>
          index === 0 || level.price > book.asks[index - 1].price,
      ),
    );
    assert.ok(
      book.bids.every(
        (level, index) =>
          index === 0 || level.price < book.bids[index - 1].price,
      ),
    );
  }
});

test("tick fixture is newest-first and deltas agree with cumulative volume and positions", () => {
  const contract = marketContracts[0];
  const ticks = generateTicks(contract);
  assert.equal(ticks.length, 50);
  assert.equal(ticks[0].price, contract.price);
  assert.equal(ticks[0].cumulativeVolume, contract.volumeValue);
  for (let index = 0; index < ticks.length - 1; index += 1) {
    assert.ok(ticks[index].time > ticks[index + 1].time);
    assert.equal(
      ticks[index].cumulativeVolume - ticks[index + 1].cumulativeVolume,
      ticks[index].volumeDelta,
    );
    assert.equal(
      ticks[index].position - ticks[index + 1].position,
      ticks[index].positionChange,
    );
  }
});

test("trading-session fixtures differentiate financial and night-session products", () => {
  const financial = marketContracts.find((item) => item.id === "CFFEX.IF2703");
  assert.equal(tradingSessions(financial).length, 2);
  assert.ok(
    tradingSessions(marketContracts[0]).some(
      (session) => session.label === "夜盘",
    ),
  );
  assert.ok(
    tradingSessions(financial).every(
      (session) => !session.time.includes("21:00"),
    ),
  );
});
