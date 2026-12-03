import asyncio

import pytest

from tide_business.adapters.tqsdk.client import DOMESTIC_EXCHANGES, TqClient
from tide_business.errors import BusinessError
from tide_business.modules.instruments.service import search_instruments


class CatalogApi:
    def __init__(self, empty=False):
        self.empty = empty
        self.calls = []
        self.records = [
            {
                "instrument_id": "SHFE.cu2701",
                "instrument_name": "沪铜2701",
                "ins_class": "FUTURE",
                "exchange_id": "SHFE",
                "product_id": "cu",
            },
            {
                "instrument_id": "KQ.m@SHFE.cu",
                "instrument_name": "沪铜主连",
                "ins_class": "CONT",
                "exchange_id": "KQ",
                "product_id": "cu",
                "underlying_symbol": "SHFE.cu2701",
            },
            {
                "instrument_id": "KQ.i@SHFE.cu",
                "instrument_name": "沪铜指数",
                "ins_class": "INDEX",
                "exchange_id": "KQ",
                "product_id": "cu",
            },
        ]

    async def query_quotes(self, **query):
        self.calls.append(query)
        if self.empty:
            return []
        if query.get("exchange_id"):
            # SDK's exchange filter excludes KQ synthetics for list-valued classes.
            return ["SHFE.cu2701"]
        return ["KQ.m@SHFE.cu", "KQ.i@SHFE.cu", "KQD.m@CME.ES", "SSE.000300"]

    async def query_symbol_info(self, symbols):
        assert symbols == ["SHFE.cu2701", "KQ.m@SHFE.cu", "KQ.i@SHFE.cu"]
        return self

    def to_dict(self, orient):
        assert orient == "records"
        return self.records


def test_catalog_keeps_domestic_synthetics_and_main_mapping():
    client = TqClient.__new__(TqClient)
    client._api = CatalogApi()
    catalog = asyncio.run(client._catalog())

    assert client._api.calls == [
        {
            "ins_class": "FUTURE",
            "exchange_id": list(DOMESTIC_EXCHANGES),
            "expired": False,
        },
        {"ins_class": ["CONT", "INDEX"]},
    ]
    by_symbol = {item.symbol: item for item in catalog.items}
    continuous = by_symbol["KQ.m@SHFE.cu"]
    assert continuous.underlying_symbol == "SHFE.cu2701"
    assert by_symbol[continuous.underlying_symbol].instrument_class == "FUTURE"
    assert continuous.exchange_id == "SHFE"
    assert continuous.product_id == "cu"
    index = by_symbol["KQ.i@SHFE.cu"]
    assert index.exchange_id == "SHFE"
    assert index.product_id == "cu"
    assert index.underlying_symbol is None
    assert search_instruments(catalog, "", "SHFE", "CONT", 0, 10, None).total == 1


def test_empty_catalog_still_reports_upstream_failure():
    client = TqClient.__new__(TqClient)
    client._api = CatalogApi(empty=True)
    with pytest.raises(BusinessError) as error:
        asyncio.run(client._catalog())
    assert error.value.code == "CATALOG_EMPTY"
