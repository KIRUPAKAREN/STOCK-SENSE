"""
Read-only inventory summary helpers using `core.models` as the single source of truth.
All stock mutations MUST go through `core.services.inventory`.
"""
from collections import defaultdict
from decimal import Decimal

from django.db.models import Sum

from core.models import (
    Item,
    SectionChoices,
    StockBalance,
    VerificationStatus,
)


def get_category_summary():
    """
    Return category-wise inventory summary strictly separating UOM totals.
    Live quantities come from `core.StockBalance` (never a duplicate field on Item).
    """
    items = list(
        Item.objects.filter(is_active=True).annotate(total_qty=Sum("balances__qty"))
    )
    summary = []

    for cat_code, cat_label in SectionChoices.choices:
        qs = [it for it in items if it.category == cat_code]
        current_by_uom = defaultdict(Decimal)
        sub_counts = defaultdict(int)
        est_weight_kg = Decimal("0")
        flagged = 0
        pending = 0
        verified = 0
        sample_count = 0

        for it in qs:
            qty = it.total_qty or Decimal("0")
            current_by_uom[it.uom] += qty
            if it.sub_category:
                sub_counts[it.sub_category] += 1
            if it.approx_unit_weight_kg is not None:
                est_weight_kg += qty * it.approx_unit_weight_kg
            if it.verification_status == VerificationStatus.FLAGGED:
                flagged += 1
            elif it.verification_status == VerificationStatus.PENDING_VERIFICATION:
                pending += 1
            else:
                verified += 1
            if it.is_sample_data:
                sample_count += 1

        summary.append(
            {
                "category": cat_code,
                "label": cat_label,
                "item_count": len(qs),
                "sub_category_counts": dict(sub_counts),
                "current_stock_by_uom": {k: float(v) for k, v in sorted(current_by_uom.items())},
                "estimated_current_weight_kg": float(est_weight_kg.quantize(Decimal("0.001"))),
                "flagged_count": flagged,
                "pending_verification_count": pending,
                "verified_count": verified,
                "sample_item_count": sample_count,
            }
        )

    return summary
