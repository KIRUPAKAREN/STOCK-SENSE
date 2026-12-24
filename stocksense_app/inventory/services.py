"""
Transactional inventory services owned by Member 2 (Sahana).

All stock balance mutations MUST go through these functions so that:
- Negative stock is strictly impossible.
- Every stock movement is logged immutably in StockTransaction.
- Unlike UOMs are never totaled together in summaries.
"""
from collections import defaultdict
from decimal import Decimal, InvalidOperation

from django.db import transaction

from .models import (
    InventoryCategory,
    Item,
    StockTransaction,
    TransactionType,
    VerificationStatus,
)


class StockOperationError(ValueError):
    """Raised when a stock transaction violates business or validation rules."""


def _parse_positive_qty(value) -> Decimal:
    try:
        qty = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise StockOperationError("Quantity must be a valid number.") from exc
    if qty <= 0:
        raise StockOperationError("Quantity must be greater than zero.")
    return qty.quantize(Decimal("0.001"))


@transaction.atomic
def record_stock_in(
    *,
    item_id: int,
    quantity,
    reference_no: str = "",
    notes: str = "",
    batch_number: str = "",
    receipt_date=None,
    is_sample_data: bool = False,
    created_by: str = "POC User",
) -> StockTransaction:
    """Increase an item's stock balance atomically and record a STOCK_IN transaction."""
    qty = _parse_positive_qty(quantity)
    try:
        item = Item.objects.select_for_update().get(pk=item_id, is_active=True)
    except Item.DoesNotExist as exc:
        raise StockOperationError("Selected item was not found or is inactive.") from exc

    before = item.current_stock_qty
    after = before + qty

    item.current_stock_qty = after
    item.save(update_fields=["current_stock_qty", "updated_at"])

    return StockTransaction.objects.create(
        item=item,
        transaction_type=TransactionType.STOCK_IN,
        quantity=qty,
        balance_before=before,
        balance_after=after,
        reference_no=(reference_no or "").strip(),
        notes=(notes or "").strip(),
        batch_number=(batch_number or "").strip(),
        receipt_date=receipt_date,
        is_sample_data=bool(is_sample_data),
        created_by=(created_by or "POC User").strip(),
    )


@transaction.atomic
def record_stock_out(
    *,
    item_id: int,
    quantity,
    reference_no: str = "",
    notes: str = "",
    batch_number: str = "",
    is_sample_data: bool = False,
    created_by: str = "POC User",
) -> StockTransaction:
    """Decrease an item's stock balance atomically, blocking negative stock."""
    qty = _parse_positive_qty(quantity)
    try:
        item = Item.objects.select_for_update().get(pk=item_id, is_active=True)
    except Item.DoesNotExist as exc:
        raise StockOperationError("Selected item was not found or is inactive.") from exc

    before = item.current_stock_qty
    if qty > before:
        raise StockOperationError(
            f"Insufficient stock for {item.material_code}. "
            f"Available: {before} {item.uom}, requested stock-out: {qty} {item.uom}. "
            f"Negative stock is not allowed."
        )

    after = before - qty
    item.current_stock_qty = after
    item.save(update_fields=["current_stock_qty", "updated_at"])

    return StockTransaction.objects.create(
        item=item,
        transaction_type=TransactionType.STOCK_OUT,
        quantity=qty,
        balance_before=before,
        balance_after=after,
        reference_no=(reference_no or "").strip(),
        notes=(notes or "").strip(),
        batch_number=(batch_number or "").strip(),
        receipt_date=None,
        is_sample_data=bool(is_sample_data),
        created_by=(created_by or "POC User").strip(),
    )


def get_category_summary():
    """
    Return category-wise inventory summary strictly separating UOM totals.
    Per Dataset Notes Rule 12: never sum unlike UOMs together.
    """
    items = Item.objects.filter(is_active=True)
    summary = []

    for cat_code, cat_label in InventoryCategory.choices:
        qs = items.filter(category=cat_code)
        opening_by_uom = defaultdict(Decimal)
        current_by_uom = defaultdict(Decimal)
        sub_counts = defaultdict(int)
        est_weight_kg = Decimal("0")
        flagged = 0
        pending = 0
        verified = 0
        sample_count = 0

        for it in qs:
            opening_by_uom[it.uom] += it.opening_stock_qty
            current_by_uom[it.uom] += it.current_stock_qty
            if it.sub_category:
                sub_counts[it.sub_category] += 1
            if it.approx_unit_weight_kg is not None:
                est_weight_kg += it.current_stock_qty * it.approx_unit_weight_kg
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
                "item_count": qs.count(),
                "sub_category_counts": dict(sub_counts),
                "opening_stock_by_uom": {k: float(v) for k, v in sorted(opening_by_uom.items())},
                "current_stock_by_uom": {k: float(v) for k, v in sorted(current_by_uom.items())},
                "estimated_current_weight_kg": float(est_weight_kg.quantize(Decimal("0.001"))),
                "flagged_count": flagged,
                "pending_verification_count": pending,
                "verified_count": verified,
                "sample_item_count": sample_count,
            }
        )

    return summary
