from typing import Annotated

from fastapi import APIRouter, Body

from tide_business.api.dependencies import RuntimeDependency
from tide_business.modules.research.live_term import query_live_term
from tide_business.modules.research.live_term_schemas import (
    LiveTermQuery,
    LiveTermResult,
)
from tide_business.modules.research.reader import read_research
from tide_business.modules.research.schemas import ResearchQuery, ResearchResult
from tide_business.modules.research.term import query_term
from tide_business.modules.research.term_schemas import TermQuery, TermResult

router = APIRouter(prefix="/api/v1/research", tags=["research"])


@router.post("/query", operation_id="query_futures_research")
async def query_research(
    query: ResearchQuery, runtime: RuntimeDependency
) -> ResearchResult:
    return await read_research(runtime.data_connection.worker, query)


@router.post("/term-structure", operation_id="query_term_structure")
async def term_structure(
    query: Annotated[TermQuery | LiveTermQuery, Body(discriminator="basis")],
    runtime: RuntimeDependency,
) -> TermResult | LiveTermResult:
    if isinstance(query, LiveTermQuery):
        return await query_live_term(runtime.data_connection.worker, query)
    return await query_term(runtime.data_connection.worker, query)
