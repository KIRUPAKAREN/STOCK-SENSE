"""Transactional procurement business logic."""
from decimal import Decimal
from django.db import transaction
from django.db.models import Max

from core.models import Item, MovementTypeChoices, StorageLocation
from core.services.inventory import InventoryError, stock_in
from procurement.models import (
    GoodsReceipt,
    GoodsReceiptLine,
    POStatusChoices,
    PurchaseOrder,
    PurchaseOrderLine,
    Supplier,
)


class ProcurementError(ValueError):
    """Domain validation error for procurement & goods receipt."""


def _next_code(model, field: str, prefix: str) -> str:
    last_id = model.objects.aggregate(max_id=Max('id'))['max_id'] or 0
    num = last_id + 1
    while True:
        code = f'{prefix}{num:03d}'
        if not model.objects.filter(**{field: code}).exists():
            return code
        num += 1


def create_purchase_order(*, supplier: Supplier, lines: list[dict], expected_date=None, initial_status=POStatusChoices.ORDERED, notes='') -> PurchaseOrder:
    if not lines:
        raise ProcurementError('Add at least one purchase order line item.')
    if initial_status not in (POStatusChoices.DRAFT, POStatusChoices.ORDERED):
        raise ProcurementError('Initial status must be DRAFT or ORDERED.')

    with transaction.atomic():
        po = PurchaseOrder.objects.create(
            po_number=_next_code(PurchaseOrder, 'po_number', 'PO-2026-'),
            supplier=supplier,
            status=initial_status,
            expected_date=expected_date or None,
            notes=(notes or '').strip(),
        )
        for idx, line in enumerate(lines, start=1):
            item = Item.objects.get(pk=line['item'])
            ordered = Decimal(str(line['ordered_qty'])).quantize(Decimal('0.0001'))
            cost = Decimal(str(line.get('unit_cost', 0))).quantize(Decimal('0.01'))
            if ordered <= 0:
                raise ProcurementError(f'Line {idx}: ordered quantity must be greater than zero.')
            if cost < 0:
                raise ProcurementError(f'Line {idx}: unit cost cannot be negative.')
            PurchaseOrderLine.objects.create(
                purchase_order=po,
                item=item,
                ordered_qty=ordered,
                received_qty=Decimal('0.0000'),
                unit_cost=cost,
            )
    return po


def recalculate_po_status(po: PurchaseOrder) -> PurchaseOrder:
    if po.status in (POStatusChoices.CANCELLED, POStatusChoices.DRAFT):
        return po
    total_ordered = sum((l.ordered_qty for l in po.lines.all()), Decimal('0.0000'))
    total_received = sum((l.received_qty for l in po.lines.all()), Decimal('0.0000'))
    if total_received <= 0:
        po.status = POStatusChoices.ORDERED
    elif total_received < total_ordered:
        po.status = POStatusChoices.PARTIALLY_RECEIVED
    else:
        po.status = POStatusChoices.RECEIVED
    po.save(update_fields=['status', 'updated_at'])
    return po


def issue_purchase_order(po: PurchaseOrder) -> PurchaseOrder:
    with transaction.atomic():
        locked = PurchaseOrder.objects.select_for_update().get(pk=po.pk)
        if locked.status != POStatusChoices.DRAFT:
            raise ProcurementError('Only Draft purchase orders can be issued.')
        locked.status = POStatusChoices.ORDERED
        locked.save(update_fields=['status', 'updated_at'])
        return locked


def cancel_purchase_order(po: PurchaseOrder) -> PurchaseOrder:
    with transaction.atomic():
        locked = PurchaseOrder.objects.select_for_update().get(pk=po.pk)
        if locked.status == POStatusChoices.RECEIVED:
            raise ProcurementError('Fully received purchase orders cannot be cancelled.')
        if locked.status == POStatusChoices.CANCELLED:
            raise ProcurementError('Purchase order is already cancelled.')
        locked.status = POStatusChoices.CANCELLED
        locked.save(update_fields=['status', 'updated_at'])
        return locked


def receive_goods(*, po: PurchaseOrder, lines: list[dict], delivery_ref='', notes='') -> GoodsReceipt:
    """
    Create a Goods Receipt Note (GRN) atomically.
    - Tracks `accepted_qty` and `rejected_qty` separately (per StockSense_Architecture.pptx).
    - Only `accepted_qty` increments `StockBalance` via `core.services.inventory.stock_in`.
    - Nullable `batch_ref` — never fabricated when missing.
    - Strictly enforces over-receipt, section match, and destination capacity checks.
    """
    active = []
    for entry in lines or []:
        acc = Decimal(str(entry.get('accepted_qty', 0) or 0)).quantize(Decimal('0.0001'))
        rej = Decimal(str(entry.get('rejected_qty', 0) or 0)).quantize(Decimal('0.0001'))
        if acc < 0 or rej < 0:
            raise ProcurementError('Accepted and rejected quantities cannot be negative.')
        if acc > 0 or rej > 0:
            active.append({**entry, 'accepted_qty': acc, 'rejected_qty': rej})

    if not active:
        raise ProcurementError('Enter an accepted or rejected quantity greater than zero for at least one line.')

    with transaction.atomic():
        locked_po = PurchaseOrder.objects.select_for_update().get(pk=po.pk)
        if locked_po.status not in (POStatusChoices.ORDERED, POStatusChoices.PARTIALLY_RECEIVED):
            raise ProcurementError(f'Cannot receive goods against a PO with status {locked_po.status}.')

        grn = GoodsReceipt.objects.create(
            grn_number=_next_code(GoodsReceipt, 'grn_number', 'GRN-2026-'),
            purchase_order=locked_po,
            supplier=locked_po.supplier,
            delivery_ref=(delivery_ref or '').strip(),
            notes=(notes or '').strip(),
        )

        for entry in active:
            po_line = PurchaseOrderLine.objects.select_for_update().select_related('item').get(
                pk=entry['po_line'], purchase_order=locked_po
            )
            acc = entry['accepted_qty']
            rej = entry['rejected_qty']
            batch_ref = (entry.get('batch_ref') or '').strip() or None
            dest_loc = None

            if acc > po_line.pending_qty:
                raise ProcurementError(
                    f'Over-receipt blocked for {po_line.item.sku}: '
                    f'pending={po_line.pending_qty}, accepted={acc}.'
                )

            if acc > 0:
                loc_id = entry.get('destination_location')
                if not loc_id:
                    raise ProcurementError(f'Select a destination storage location for {po_line.item.sku}.')
                dest_loc = StorageLocation.objects.get(pk=loc_id)
                try:
                    stock_in(
                        item=po_line.item,
                        location=dest_loc,
                        qty=acc,
                        movement_type=MovementTypeChoices.GOODS_RECEIPT,
                        reference_type='PO / GRN',
                        reference_id=f'{grn.grn_number} ({locked_po.po_number})',
                        notes=(notes or '').strip() or f'Accepted goods from {locked_po.supplier.name}',
                        batch_ref=batch_ref,
                    )
                except InventoryError as exc:
                    raise ProcurementError(str(exc)) from exc

                po_line.received_qty = (po_line.received_qty + acc).quantize(Decimal('0.0001'))
                po_line.save(update_fields=['received_qty'])

            GoodsReceiptLine.objects.create(
                goods_receipt=grn,
                po_line=po_line,
                item=po_line.item,
                accepted_qty=acc,
                rejected_qty=rej,
                batch_ref=batch_ref,
                destination_location=dest_loc,
            )

        recalculate_po_status(locked_po)
        return grn
