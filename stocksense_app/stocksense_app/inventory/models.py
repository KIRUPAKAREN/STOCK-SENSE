"""
`inventory` no longer defines duplicate Item or StockTransaction tables.
All models are owned by `core.models` (single source of truth).
"""
from core.models import (  # noqa: F401
    Item,
    MovementTypeChoices,
    SectionChoices,
    SemiFinishedSkuMatrix,
    StockBalance,
    StockMovement,
    StorageLocation,
    VerificationStatus,
)

# Category alias mapping for backward compatibility
CATEGORY_CODE_MAP = {
    "RAW_MATERIALS": SectionChoices.RAW,
    "TRADING_GOODS": SectionChoices.TRADING,
    "SEMI_FINISHED_GOODS": SectionChoices.SEMI,
    "FINISHED_GOODS": SectionChoices.FINISHED,
    "RAW": SectionChoices.RAW,
    "TRADING": SectionChoices.TRADING,
    "SEMI": SectionChoices.SEMI,
    "FINISHED": SectionChoices.FINISHED,
}


def normalize_category(value: str) -> str:
    cleaned = (value or "").strip().upper()
    return CATEGORY_CODE_MAP.get(cleaned, cleaned)
