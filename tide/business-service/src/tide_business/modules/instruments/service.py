from tide_business.errors import BusinessError
from tide_business.modules.instruments.schemas import (
    Catalog,
    Instrument,
    InstrumentPage,
)


def search_instruments(
    catalog: Catalog,
    q: str,
    exchange_id: str | None,
    instrument_class: str | None,
    offset: int,
    limit: int,
    catalog_version: str | None,
) -> InstrumentPage:
    """Search one immutable catalog version without subscribing to quotes."""
    if catalog_version is not None and catalog_version != catalog.catalog_version:
        raise BusinessError("CATALOG_CHANGED", "合约目录已更新，请重新查询。", 409)
    query = q.strip().casefold()
    matches = [
        item
        for item in catalog.items
        if (
            not query
            or query in f"{item.symbol} {item.name} {item.product_id}".casefold()
        )
        and (exchange_id is None or item.exchange_id == exchange_id)
        and (instrument_class is None or item.instrument_class == instrument_class)
    ]
    return InstrumentPage(
        items=matches[offset : offset + limit],
        total=len(matches),
        updated_at=catalog.updated_at,
        catalog_version=catalog.catalog_version,
    )


def require_instrument(catalog: Catalog, symbol: str) -> Instrument:
    for item in catalog.items:
        if item.symbol == symbol:
            return item
    raise BusinessError("INSTRUMENT_NOT_FOUND", "未找到合约。", 404)
