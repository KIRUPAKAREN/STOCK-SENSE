"""
Single Shared Inventory Service Module (`core.services.inventory`)

ALL stock mutations across StockSense (including teammates' Opening Stock, Stock-In,
and Stock-Out modules) MUST call these functions so transactions, row locking,
negative-stock prevention, capacity limits, and section matching stay consistent.
"""
from decimal import Decimal
from django.db import transaction
from django.db.models import Max, Sum

from core.models import (
    Item,
    MovementTypeChoices,
    StockBalance,
    StockMovement,
    StorageLocation,
)


class InventoryError(ValueError):
    """Domain validation error for inventory operations (maps cleanly to HTTP 400)."""


def _to_positive_decimal(qty, label='Quantity') -> Decimal:
    try:
        dec = Decimal(str(qty))
    except Exception as exc:
        raise InventoryError(f'{label} must be a valid number.') from exc
    if dec <= 0:
        raise InventoryError(f'{label} must be greater than zero.')
    return dec.quantize(Decimal('0.0001'))


def _next_movement_code() -> str:
    """
    Generate sequential MOV-XXXXX code inside the caller's atomic transaction.
    Uses aggregate on id for simplicity and team-friendly PostgreSQL portability.
    """
    last_id = StockMovement.objects.aggregate(max_id=Max('id'))['max_id'] or 0
    candidate_num = last_id + 1
    while True:
        code = f'MOV-{candidate_num:05d}'
        if not StockMovement.objects.filter(movement_code=code).exists():
            return code
        candidate_num += 1


def _validate_section_match(item: Item, location: StorageLocation) -> None:
    if location.section != item.category:
        raise InventoryError(
            f'Section mismatch: item {item.sku} ({item.category}) cannot be stored in '
            f'{location.code} ({location.section}). Items may only go into the section matching their category.'
        )


def _lock_location(location: StorageLocation) -> StorageLocation:
    return StorageLocation.objects.select_for_update().get(pk=location.pk)


def _lock_locations_ordered(*locations: StorageLocation) -> dict[int, StorageLocation]:
    """Lock multiple locations in ascending PK order to eliminate deadlock risk."""
    ids = sorted({loc.pk for loc in locations})
    locked = StorageLocation.objects.select_for_update().filter(pk__in=ids).order_by('pk')
    return {loc.pk: loc for loc in locked}


def get_location_total_qty(location: StorageLocation) -> Decimal:
    total = StockBalance.objects.filter(location=location).aggregate(total=Sum('qty'))['total']
    return total if total is not None else Decimal('0.0000')


def _check_capacity(location: StorageLocation, incoming_qty: Decimal) -> None:
    current_total = get_location_total_qty(location)
    if current_total + incoming_qty > location.capacity:
        available_space = max(Decimal('0.0000'), location.capacity - current_total)
        raise InventoryError(
            f'Capacity exceeded at {location.code}: current={current_total}, '
            f'incoming={incoming_qty}, capacity={location.capacity} (available space={available_space}).'
        )


def _increment_balance(item: Item, location: StorageLocation, qty: Decimal) -> StockBalance:
    balance, created = StockBalance.objects.select_for_update().get_or_create(
        item=item,
        location=location,
        defaults={'qty': Decimal('0.0000')},
    )
    balance.qty = (balance.qty + qty).quantize(Decimal('0.0001'))
    balance.save(update_fields=['qty', 'updated_at'])
    return balance


def _decrement_balance(item: Item, location: StorageLocation, qty: Decimal) -> StockBalance | None:
    balance = StockBalance.objects.select_for_update().filter(item=item, location=location).first()
    available = balance.qty if balance else Decimal('0.0000')
    if qty > available:
        raise InventoryError(
            f'Insufficient stock for {item.sku} at {location.code}: '
            f'available={available}, requested={qty}. Stock cannot go negative.'
        )
    new_qty = (balance.qty - qty).quantize(Decimal('0.0001'))
    if new_qty == 0:
        balance.delete()
        return None
    balance.qty = new_qty
    balance.save(update_fields=['qty', 'updated_at'])
    return balance


def stock_in(
    *,
    item: Item,
    location: StorageLocation,
    qty,
    movement_type: str = MovementTypeChoices.STOCK_IN,
    reference_type: str,
    reference_id: str,
    notes: str = '',
    batch_ref: str | None = None,
    receipt_date=None,
) -> StockMovement:
    """
    Add stock into a warehouse storage location atomically.
    Enforces: positive qty, active location, section == item.category, capacity check.
    Never fabricates batch_ref or receipt_date when missing.
    """
    if movement_type == MovementTypeChoices.STAGE_HANDOFF:
        raise InventoryError('Use record_stage_handoff() for non-storage stage handoffs.')

    amount = _to_positive_decimal(qty)
    with transaction.atomic():
        locked_loc = _lock_location(location)
        if not locked_loc.is_active:
            raise InventoryError(f'Storage location {locked_loc.code} is inactive.')
        _validate_section_match(item, locked_loc)
        _check_capacity(locked_loc, amount)
        _increment_balance(item, locked_loc, amount)

        return StockMovement.objects.create(
            movement_code=_next_movement_code(),
            movement_type=movement_type,
            item=item,
            qty=amount,
            from_location=None,
            to_location=locked_loc,
            batch_ref=(batch_ref or '').strip() or None,
            receipt_date=receipt_date or None,
            storage_event=True,
            reference_type=reference_type,
            reference_id=reference_id,
            notes=(notes or '').strip(),
        )


def stock_out(
    *,
    item: Item,
    location: StorageLocation,
    qty,
    movement_type: str = MovementTypeChoices.STOCK_OUT,
    reference_type: str,
    reference_id: str,
    notes: str = '',
    batch_ref: str | None = None,
    receipt_date=None,
) -> StockMovement:
    """
    Remove stock from a warehouse storage location atomically.
    Enforces: positive qty, sufficient balance under row lock (never goes negative).
    """
    if movement_type == MovementTypeChoices.STAGE_HANDOFF:
        raise InventoryError('Use record_stage_handoff() for non-storage stage handoffs.')

    amount = _to_positive_decimal(qty)
    with transaction.atomic():
        locked_loc = _lock_location(location)
        _decrement_balance(item, locked_loc, amount)

        return StockMovement.objects.create(
            movement_code=_next_movement_code(),
            movement_type=movement_type,
            item=item,
            qty=amount,
            from_location=locked_loc,
            to_location=None,
            batch_ref=(batch_ref or '').strip() or None,
            receipt_date=receipt_date or None,
            storage_event=True,
            reference_type=reference_type,
            reference_id=reference_id,
            notes=(notes or '').strip(),
        )


def transfer_stock(
    *,
    item: Item,
    source_location: StorageLocation,
    dest_location: StorageLocation,
    qty,
    reference_id: str = '',
    notes: str = '',
    batch_ref: str | None = None,
) -> StockMovement:
    """
    Atomically move stock between two distinct storage locations.
    Enforces: distinct bins, section match on destination, sufficient source balance,
    destination capacity limit, row locking in deterministic PK order.
    """
    amount = _to_positive_decimal(qty)
    if source_location.pk == dest_location.pk:
        raise InventoryError('Source and destination locations must be different.')

    with transaction.atomic():
        locked_map = _lock_locations_ordered(source_location, dest_location)
        locked_src = locked_map[source_location.pk]
        locked_dst = locked_map[dest_location.pk]

        if not locked_dst.is_active:
            raise InventoryError(f'Destination location {locked_dst.code} is inactive.')

        _validate_section_match(item, locked_dst)
        _check_capacity(locked_dst, amount)
        _decrement_balance(item, locked_src, amount)
        _increment_balance(item, locked_dst, amount)

        ref = (reference_id or '').strip()
        if not ref:
            trf_num = StockMovement.objects.filter(movement_type=MovementTypeChoices.TRANSFER).count() + 1
            ref = f'TRF-{trf_num:05d}'

        return StockMovement.objects.create(
            movement_code=_next_movement_code(),
            movement_type=MovementTypeChoices.TRANSFER,
            item=item,
            qty=amount,
            from_location=locked_src,
            to_location=locked_dst,
            batch_ref=batch_ref or None,
            storage_event=True,
            reference_type='TRANSFER',
            reference_id=ref,
            notes=(notes or '').strip() or f'Transferred from {locked_src.code} to {locked_dst.code}',
        )


def record_opening_stock(
    *,
    item: Item,
    location: StorageLocation,
    qty,
    reference_id: str = 'OPENING-IMPORT',
    notes: str = '',
    batch_ref: str | None = None,
    receipt_date=None,
) -> StockMovement:
    """
    Post opening stock atomically and idempotently.
    Prevents double-loading opening stock for the same item.
    Never fabricates batch_ref or receipt_date when missing.
    """
    with transaction.atomic():
        locked_item = Item.objects.select_for_update().get(pk=item.pk)
        if locked_item.opening_stock_loaded or StockMovement.objects.filter(
            item=locked_item,
            movement_type=MovementTypeChoices.OPENING_STOCK,
        ).exists():
            raise InventoryError(
                f'Opening stock has already been loaded for {locked_item.sku}. Double import is not allowed.'
            )
        movement = stock_in(
            item=locked_item,
            location=location,
            qty=qty,
            movement_type=MovementTypeChoices.OPENING_STOCK,
            reference_type='OPENING_STOCK',
            reference_id=reference_id,
            notes=notes or 'Opening stock posted',
            batch_ref=batch_ref,
            receipt_date=receipt_date,
        )
        locked_item.opening_stock_loaded = True
        locked_item.save(update_fields=['opening_stock_loaded', 'updated_at'])
        return movement


def record_stage_handoff(
    *,
    item: Item,
    qty,
    from_stage: str,
    to_stage: str,
    reference_id: str,
    notes: str = '',
) -> StockMovement:
    """
    Record a direct production stage-to-stage movement WITHOUT inventing a storage event.
    Does NOT modify any StockBalance row.
    """
    amount = _to_positive_decimal(qty)
    with transaction.atomic():
        return StockMovement.objects.create(
            movement_code=_next_movement_code(),
            movement_type=MovementTypeChoices.STAGE_HANDOFF,
            item=item,
            qty=amount,
            from_location=None,
            to_location=None,
            from_stage=from_stage,
            to_stage=to_stage,
            batch_ref=None,
            storage_event=False,
            reference_type='STAGE_HANDOFF',
            reference_id=reference_id,
            notes=(notes or '').strip() or f'Direct handoff from {from_stage} to {to_stage} (no storage event).',
        )
