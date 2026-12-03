import { expect, it } from "vitest";
import { selectionFromBrush } from "./selection";

it("maps brush coordinates to inclusive timestamps in either drag direction", () => {
  const times = [100, 200, 300, 400, 500];
  expect(selectionFromBrush(times, [1, 3])).toEqual({
    startTime: 200,
    endTime: 400,
    count: 3,
  });
  expect(selectionFromBrush(times, [3, 1])).toEqual(
    selectionFromBrush(times, [1, 3]),
  );
  expect(selectionFromBrush(times, [-3, 20])).toEqual({
    startTime: 100,
    endTime: 500,
    count: 5,
  });
});
it("rejects a click, non-numeric coordinates and insufficient samples", () => {
  expect(selectionFromBrush([100, 200], [1, 1])).toBeNull();
  expect(selectionFromBrush([100, 200], [NaN, 1])).toBeNull();
  expect(selectionFromBrush([], [0, 1])).toBeNull();
});
