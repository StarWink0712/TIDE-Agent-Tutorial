"""Bounded local logs without request bodies or credentials."""

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path


def configure_logging(directory: Path) -> None:
    handler = RotatingFileHandler(
        directory / "business.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8"
    )
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s")
    )
    logger = logging.getLogger("tide_business")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
