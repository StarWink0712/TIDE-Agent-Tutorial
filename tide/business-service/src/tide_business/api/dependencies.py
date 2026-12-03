"""Typed access to resources assembled by the application factory."""

from typing import Annotated, cast

from fastapi import Depends, Request

from tide_business.runtime.lifecycle import BusinessRuntime


def get_runtime(request: Request) -> BusinessRuntime:
    return cast(BusinessRuntime, request.app.state.runtime)


RuntimeDependency = Annotated[BusinessRuntime, Depends(get_runtime)]
