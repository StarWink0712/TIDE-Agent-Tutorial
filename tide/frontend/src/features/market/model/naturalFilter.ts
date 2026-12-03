import {
  initialMarketFilters,
  emptySmartConditions,
  type MarketFilters,
} from "./filters";

type ParseResult =
  { ok: true; filters: MarketFilters } | { ok: false; error: string };
export function parseNaturalFilter(
  input: string,
  groups: string[],
  exchanges: string[],
): ParseResult {
  let rest = input.trim().replaceAll("％", "%");
  if (!rest) return { ok: false, error: "请先描述筛选条件。" };
  const filters = {
    ...initialMarketFilters,
    smart: { ...emptySmartConditions },
  };
  let recognized = 0;
  const consume = (expression: RegExp) => {
    const match = rest.match(expression);
    if (match) {
      rest = rest.replace(expression, "");
      recognized++;
    }
    return match;
  };
  const sort = consume(/按(涨跌幅|成交量|持仓量)(升序|降序)/);
  if (sort) {
    filters.sortKey =
      { 涨跌幅: "change", 成交量: "volumeValue", 持仓量: "positionValue" }[
        sort[1]
      ] || "change";
    filters.direction = sort[2] === "升序" ? "asc" : "desc";
  }
  if (consume(/(我的)?自选/)) filters.onlyFavorites = true;
  if (consume(/全市场/) && filters.onlyFavorites)
    return { ok: false, error: "请在全市场和自选中选择一个范围。" };
  const kinds = [
    { pattern: /主力连续|主连/, value: "continuous" },
    { pattern: /全部月份|月份/, value: "future" },
    { pattern: /主力/, value: "main" },
  ].filter((entry) => consume(entry.pattern));
  if (kinds.length > 1) return { ok: false, error: "请只指定一种合约类型。" };
  if (kinds[0]) filters.kind = kinds[0].value;
  const chosenExchanges = exchanges.filter(
    (item) => item !== "全部交易所" && consume(new RegExp(item)),
  );
  if (chosenExchanges.length > 1)
    return { ok: false, error: "当前规则仅支持一个交易所。" };
  if (chosenExchanges[0]) filters.exchange = chosenExchanges[0];
  const chosenGroups = [...groups]
    .filter((item) => item !== "全部")
    .sort((a, b) => b.length - a.length)
    .filter((item) => consume(new RegExp(item)));
  if (chosenGroups.length > 1)
    return { ok: false, error: "当前规则仅支持一种品种分类。" };
  if (chosenGroups[0]) filters.group = chosenGroups[0];
  const change = consume(/涨跌幅大于(-?\d+(?:\.\d+)?)%/);
  if (change) filters.smart.minChange = Number(change[1]);
  const volume = consume(/成交量大于(\d+(?:\.\d+)?)(万)?手/);
  if (volume)
    filters.smart.minVolume = Number(volume[1]) * (volume[2] ? 10000 : 1);
  const up = consume(/上涨|涨了/);
  const down = consume(/下跌|跌了/);
  if (up && down)
    return { ok: false, error: "上涨与下跌条件冲突，请分别筛选。" };
  if (up) filters.smart.priceDirection = "up";
  if (down) filters.smart.priceDirection = "down";
  const increase = consume(/持仓增加|增仓/);
  const decrease = consume(/持仓减少|减仓/);
  if (increase && decrease)
    return { ok: false, error: "增仓与减仓条件冲突，请分别筛选。" };
  if (increase) filters.smart.positionDirection = "increase";
  if (decrease) filters.smart.positionDirection = "decrease";
  rest = rest.replace(
    /请|帮我|找出|筛选出|筛选|查看|只看|今天|今日|里面|中的|并且|以及|期货|合约|里|中|且|和|的|[\s，,。；;]/g,
    "",
  );
  if (rest || !recognized)
    return {
      ok: false,
      error: `无法完整识别${rest ? `「${rest}」` : "这段描述"}。请调整描述，或通过“新建条件”设置筛选。`,
    };
  return { ok: true, filters };
}
