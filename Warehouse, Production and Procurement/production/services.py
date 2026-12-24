"""
Production Tracking Services — Enforces ALL 6 Migration Fixes:
  1. No stage output without material consumption.
  2. Stage output cannot exceed planned quantity.
  3. Block exceeding location capacity (via `core.services.inventory.stock_in`).
  4. Items only stored in matching section (via `core.services.inventory.stock_in`).
  5. No stage runs on cancelled orders.
  6. Stock can never go negative (via `core.services.inventory.stock_out`).
"""
from decimal import Decimal
from django.db import transaction
from django.db.models import Max

from core.models import Item, MovementTypeChoices, SectionChoices, StorageLocation
from core.services.inventory import (
    InventoryError,
    record_stage_handoff,
    stock_in,
    stock_out,
)
from production.models import (
    ConsumptionSourceChoices,
    DispositionChoices,
    ProductionOrder,
    ProductionStage,
    ProductionStatusChoices,
    StageRun,
    StageRunConsumption,
    StageStatusChoices,
)


class ProductionError(ValueError):
    """Domain validation error for production orders and stage runs."""


def _next_code(model, field: str, prefix: str) -> str:
    last_id = model.objects.aggregate(max_id=Max('id'))['max_id'] or 0
    num = last_id + 1
    while True:
        code = f'{prefix}{num:03d}'
        if not model.objects.filter(**{field: code}).exists():
            return code
        num += 1


def create_production_order(
    *,
    finished_item: Item,
    demand_type: str,
    demand_ref: str,
    planned_qty,
    stages: list[dict],
    priority: str = 'NORMAL',
    due_date=None,
    notes: str = '',
) -> ProductionOrder:
    if finished_item.category != SectionChoices.FINISHED:
        raise ProductionError('Production orders must target a FINISHED good item.')
    qty = Decimal(str(planned_qty)).quantize(Decimal('0.0001'))
    if qty <= 0:
        raise ProductionError('Planned quantity must be greater than zero.')
    clean_ref = (demand_ref or '').strip()
    if not clean_ref:
        raise ProductionError('Demand reference (Customer Demand or Internal Requirement) is required.')

    enabled_stages = [s for s in (stages or []) if s.get('enabled')]
    if not enabled_stages:
        raise ProductionError('At least one production stage (1–3) must be enabled.')
    enabled_stages.sort(key=lambda s: int(s['stage_number']))
    last_enabled_num = int(enabled_stages[-1]['stage_number'])

    with transaction.atomic():
        order = ProductionOrder.objects.create(
            order_number=_next_code(ProductionOrder, 'order_number', 'PROD-2026-'),
            finished_item=finished_item,
            demand_type=demand_type,
            demand_ref=clean_ref,
            planned_qty=qty,
            status=ProductionStatusChoices.PLANNED,
            priority=priority or 'NORMAL',
            due_date=due_date or None,
            notes=(notes or '').strip(),
        )
        for st in sorted(stages, key=lambda s: int(s['stage_number'])):
            num = int(st['stage_number'])
            enabled = bool(st.get('enabled'))
            if num == last_enabled_num and enabled:
                out_item = finished_item
            else:
                out_id = st.get('output_item')
                out_item = Item.objects.get(pk=out_id) if out_id else finished_item
            ProductionStage.objects.create(
                production_order=order,
                stage_number=num,
                enabled=enabled,
                name=(st.get('name') or f'Stage {num}').strip(),
                output_item=out_item,
                status=StageStatusChoices.PLANNED if enabled else StageStatusChoices.SKIPPED,
            )
    return order


def _recalculate_order(order: ProductionOrder) -> None:
    enabled = list(order.stages.filter(enabled=True).order_by('stage_number'))
    if not enabled:
        return
    last_stage = enabled[-1]
    order.completed_qty = last_stage.produced_qty

    if order.status != ProductionStatusChoices.CANCELLED:
        if last_stage.produced_qty >= order.planned_qty:
            order.status = ProductionStatusChoices.COMPLETED
        elif any(s.produced_qty > 0 for s in enabled):
            order.status = ProductionStatusChoices.IN_PROGRESS
        else:
            order.status = ProductionStatusChoices.PLANNED
    order.save(update_fields=['completed_qty', 'status', 'updated_at'])

    for idx, stage in enumerate(enabled):
        if stage.produced_qty >= order.planned_qty:
            stage.status = StageStatusChoices.COMPLETED
        elif stage.produced_qty > 0:
            stage.status = StageStatusChoices.IN_PROGRESS
        elif idx > 0 and enabled[idx - 1].pending_handoff_qty > 0:
            stage.status = StageStatusChoices.READY
        else:
            stage.status = StageStatusChoices.PLANNED
        stage.save(update_fields=['status'])


def cancel_production_order(order: ProductionOrder) -> ProductionOrder:
    with transaction.atomic():
        locked = ProductionOrder.objects.select_for_update().get(pk=order.pk)
        if locked.status == ProductionStatusChoices.COMPLETED:
            raise ProductionError('Completed production orders cannot be cancelled.')
        if locked.status == ProductionStatusChoices.CANCELLED:
            raise ProductionError('Production order is already cancelled.')
        locked.status = ProductionStatusChoices.CANCELLED
        locked.save(update_fields=['status', 'updated_at'])
        return locked


def record_stage_run(
    *,
    order: ProductionOrder,
    stage_number: int,
    consumptions: list[dict],
    output_qty,
    scrap_qty=0,
    disposition: str = DispositionChoices.STORE_INVENTORY,
    dest_location_id=None,
    notes: str = '',
) -> StageRun:
    out_amount = Decimal(str(output_qty)).quantize(Decimal('0.0001'))
    bad_amount = Decimal(str(scrap_qty or 0)).quantize(Decimal('0.0001'))
    if out_amount <= 0:
        raise ProductionError('Good output quantity must be greater than zero.')
    if bad_amount < 0:
        raise ProductionError('Scrap quantity cannot be negative.')

    # FIX #1: No stage output without material consumption
    valid_consumptions = []
    for c in consumptions or []:
        c_qty = Decimal(str(c.get('qty') or 0)).quantize(Decimal('0.0001'))
        if c_qty > 0:
            valid_consumptions.append({**c, 'qty': c_qty})
    if not valid_consumptions:
        raise ProductionError('Material consumption is required: stage output cannot be recorded without consuming at least one input material.')

    with transaction.atomic():
        locked_order = ProductionOrder.objects.select_for_update().get(pk=order.pk)
        # FIX #5: No stage runs on cancelled orders
        if locked_order.status == ProductionStatusChoices.CANCELLED:
            raise ProductionError('Cannot record a stage run on a cancelled production order.')

        enabled = list(locked_order.stages.select_for_update().filter(enabled=True).order_by('stage_number'))
        idx = next((i for i, s in enumerate(enabled) if s.stage_number == int(stage_number)), None)
        if idx is None:
            raise ProductionError(f'Stage {stage_number} is not enabled on {locked_order.order_number}.')

        stage = enabled[idx]
        prev_stage = enabled[idx - 1] if idx > 0 else None
        next_stage = enabled[idx + 1] if idx < len(enabled) - 1 else None

        # FIX #2: Stage output cannot exceed planned quantity
        if stage.produced_qty + out_amount > locked_order.planned_qty:
            remaining = max(Decimal('0.0000'), locked_order.planned_qty - stage.produced_qty)
            raise ProductionError(
                f'Output exceeds planned quantity for Stage {stage.stage_number}: '
                f'remaining allowed={remaining}, requested={out_amount} (planned={locked_order.planned_qty}).'
            )

        if disposition == DispositionChoices.DIRECT_HANDOFF:
            if not next_stage:
                raise ProductionError('Direct handoff is not allowed on the final enabled stage. Store finished goods in the warehouse.')
            dest_loc = None
        elif disposition == DispositionChoices.STORE_INVENTORY:
            if not dest_location_id:
                raise ProductionError('Destination storage location is required when storing output.')
            dest_loc = StorageLocation.objects.get(pk=dest_location_id)
        else:
            raise ProductionError('Invalid output disposition.')

        run = StageRun.objects.create(
            run_code=_next_code(StageRun, 'run_code', 'RUN-'),
            stage=stage,
            output_item=stage.output_item,
            output_qty=out_amount,
            scrap_qty=bad_amount,
            disposition=disposition,
            dest_location=dest_loc,
            next_stage_number=next_stage.stage_number if disposition == DispositionChoices.DIRECT_HANDOFF else None,
            notes=(notes or '').strip(),
        )

        # Deduct consumptions (either from warehouse bin via core service OR prior-stage direct WIP pool)
        for c in valid_consumptions:
            src_type = c.get('source_type') or ConsumptionSourceChoices.LOCATION
            c_qty = c['qty']
            if src_type == ConsumptionSourceChoices.WIP_HANDOFF:
                if not prev_stage:
                    raise ProductionError('No previous stage exists for direct WIP consumption.')
                if int(c.get('item') or prev_stage.output_item_id) != prev_stage.output_item_id:
                    raise ProductionError('Direct WIP consumption must match the previous stage output item.')
                if c_qty > prev_stage.pending_handoff_qty:
                    raise ProductionError(
                        f'Insufficient direct WIP from Stage {prev_stage.stage_number}: '
                        f'available={prev_stage.pending_handoff_qty}, requested={c_qty}.'
                    )
                prev_stage.pending_handoff_qty = (prev_stage.pending_handoff_qty - c_qty).quantize(Decimal('0.0001'))
                prev_stage.save(update_fields=['pending_handoff_qty'])
                StageRunConsumption.objects.create(
                    stage_run=run,
                    source_type=ConsumptionSourceChoices.WIP_HANDOFF,
                    item=prev_stage.output_item,
                    source_location=None,
                    qty=c_qty,
                )
            else:
                item = Item.objects.get(pk=c['item'])
                loc_id = c.get('source_location')
                if not loc_id:
                    raise ProductionError(f'Select a source warehouse location for {item.sku}.')
                src_loc = StorageLocation.objects.get(pk=loc_id)
                try:
                    # FIX #6: Stock can never go negative
                    stock_out(
                        item=item,
                        location=src_loc,
                        qty=c_qty,
                        movement_type=MovementTypeChoices.PROD_CONSUME,
                        reference_type='PRODUCTION',
                        reference_id=f'{locked_order.order_number} / Stage {stage.stage_number}',
                        notes=(notes or '').strip() or f'Material consumed for {run.run_code}',
                    )
                except InventoryError as exc:
                    raise ProductionError(str(exc)) from exc

                StageRunConsumption.objects.create(
                    stage_run=run,
                    source_type=ConsumptionSourceChoices.LOCATION,
                    item=item,
                    source_location=src_loc,
                    qty=c_qty,
                )

        # Record output disposition
        stage.produced_qty = (stage.produced_qty + out_amount).quantize(Decimal('0.0001'))
        stage.scrap_qty = (stage.scrap_qty + bad_amount).quantize(Decimal('0.0001'))

        if disposition == DispositionChoices.STORE_INVENTORY:
            try:
                # FIX #3 & #4: Capacity & section match strictly enforced via stock_in
                stock_in(
                    item=stage.output_item,
                    location=dest_loc,
                    qty=out_amount,
                    movement_type=MovementTypeChoices.PROD_OUTPUT_STORED,
                    reference_type='PRODUCTION',
                    reference_id=f'{locked_order.order_number} / Stage {stage.stage_number}',
                    notes=(notes or '').strip() or f'Stored production output ({run.run_code})',
                )
            except InventoryError as exc:
                raise ProductionError(str(exc)) from exc
            stage.stored_qty = (stage.stored_qty + out_amount).quantize(Decimal('0.0001'))
            stage.save(update_fields=['produced_qty', 'scrap_qty', 'stored_qty'])
        else:
            # Direct handoff: NO warehouse storage event, NO StockBalance update
            stage.direct_handoff_qty = (stage.direct_handoff_qty + out_amount).quantize(Decimal('0.0001'))
            stage.pending_handoff_qty = (stage.pending_handoff_qty + out_amount).quantize(Decimal('0.0001'))
            stage.save(update_fields=['produced_qty', 'scrap_qty', 'direct_handoff_qty', 'pending_handoff_qty'])
            record_stage_handoff(
                item=stage.output_item,
                qty=out_amount,
                from_stage=f'Stage {stage.stage_number} ({stage.name})',
                to_stage=f'Stage {next_stage.stage_number} ({next_stage.name})',
                reference_id=f'{locked_order.order_number} / S{stage.stage_number}→S{next_stage.stage_number}',
                notes=(notes or '').strip() or f'Direct handoff ({run.run_code}) — no storage event.',
            )

        _recalculate_order(locked_order)
        return run
