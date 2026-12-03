"""Reviewed exchange specifications; unknown products keep their unit missing."""

from dataclasses import dataclass
from datetime import date

from tide_business.modules.instruments.schemas import Instrument, QuoteUnit


@dataclass(frozen=True)
class Specification:
    category: str
    multiplier: float
    unit: str
    published_on: str | None
    source_url: str | None = None


NONFERROUS = "metal/nonferrousmetal"
METAL = "metal/ferrousandpreciousmetal"
CHEMICAL = "energyandchemical"
SPECIFICATIONS = {
    "ad": Specification(NONFERROUS, 10, "元/吨", "2025-06-09"),
    "al": Specification(NONFERROUS, 5, "元/吨", "2024-07-12"),
    "ao": Specification(NONFERROUS, 20, "元/吨", "2023-06-16"),
    "cu": Specification(NONFERROUS, 5, "元/吨", "2023-03-29"),
    "ni": Specification(NONFERROUS, 1, "元/吨", "2025-10-31"),
    "pb": Specification(NONFERROUS, 5, "元/吨", "2024-04-12"),
    "sn": Specification(NONFERROUS, 1, "元/吨", "2023-03-29"),
    "zn": Specification(NONFERROUS, 5, "元/吨", "2023-03-29"),
    "ag": Specification(METAL, 15, "元/千克", "2023-03-29"),
    "au": Specification(METAL, 1000, "元/克", "2020-08-31"),
    "hc": Specification(METAL, 10, "元/吨", "2025-10-31"),
    "rb": Specification(METAL, 10, "元/吨", "2024-09-24"),
    "ss": Specification(METAL, 5, "元/吨", "2025-10-31"),
    "wr": Specification(METAL, 10, "元/吨", "2024-09-24"),
    "br": Specification(CHEMICAL, 5, "元/吨", "2023-07-26"),
    "bu": Specification(CHEMICAL, 10, "元/吨", "2024-12-27"),
    "fu": Specification(CHEMICAL, 10, "元/吨（不含税）", "2024-11-13"),
    "op": Specification(CHEMICAL, 40, "元/吨", "2025-09-08"),
    "ru": Specification(CHEMICAL, 10, "元/吨", "2024-11-13"),
    "sp": Specification(CHEMICAL, 10, "元/吨", "2024-11-13"),
}

INE_SPECIFICATIONS = {
    "sc": Specification(CHEMICAL, 1000, "元/桶（不含税）", None),
    "lu": Specification(CHEMICAL, 10, "元/吨（不含税）", "2020-06-18"),
    "nr": Specification(CHEMICAL, 10, "元/吨（不含税）", "2019-08-06"),
    "bc": Specification(NONFERROUS, 5, "元/吨（不含税）", "2020-11-14"),
    "ec": Specification("index_f", 50, "指数点", "2026-05-11"),
}
CFFEX_SPECIFICATIONS = {
    # Treasury quotes are per 100 yuan face value; match the SDK multiplier to face / 100.
    "TS": Specification(
        "", 20000, "元/百元面值（净价）", None, "http://www.cffex.com.cn/cn/2ts.html"
    ),
    "TF": Specification(
        "", 10000, "元/百元面值（净价）", None, "http://www.cffex.com.cn/cn/5tf.html"
    ),
    "T": Specification(
        "", 10000, "元/百元面值（净价）", None, "http://www.cffex.com.cn/cn/10t.html"
    ),
    "TL": Specification(
        "", 10000, "元/百元面值（净价）", None, "http://www.cffex.com.cn/cn/30tl.html"
    ),
    "IF": Specification(
        "", 300, "指数点", None, "http://www.cffex.com.cn/cn/hs300.html"
    ),
    "IH": Specification(
        "", 300, "指数点", None, "http://www.cffex.com.cn/cn/sz50gzqh.html"
    ),
    "IC": Specification(
        "", 200, "指数点", None, "http://www.cffex.com.cn/cn/zz500.html"
    ),
    "IM": Specification(
        "", 200, "指数点", None, "http://www.cffex.com.cn/cn/zz1000.html"
    ),
}
EXCHANGE_SPECIFICATIONS = {
    "SHFE": SPECIFICATIONS,
    "INE": INE_SPECIFICATIONS,
    "CFFEX": CFFEX_SPECIFICATIONS,
}


def with_quote_unit(instrument: Instrument) -> Instrument:
    if instrument.instrument_class != "FUTURE":
        return instrument
    exchange = EXCHANGE_SPECIFICATIONS.get(instrument.exchange_id)
    if exchange is None:
        return instrument
    specification = exchange.get(instrument.product_id)
    if specification is None or instrument.volume_multiple != specification.multiplier:
        return instrument
    return instrument.model_copy(
        update={
            "quote_unit": QuoteUnit(
                label=specification.unit,
                source_url=specification.source_url
                or (
                    "https://www.shfe.com.cn/products/futures/"
                    f"{specification.category}/{instrument.product_id}_f/"
                ),
                published_on=date.fromisoformat(specification.published_on)
                if specification.published_on
                else None,
                reviewed_on=date(2026, 12, 2),
            )
        }
    )
