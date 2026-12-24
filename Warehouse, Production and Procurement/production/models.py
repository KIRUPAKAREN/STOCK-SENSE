"""Production tracking models: configurable 1–3 stage routing, orders, stage runs & consumptions."""
from decimal import Decimal
from django.db import models
from django.db.models import CheckConstraint, Q, UniqueConstraint

from core.models import Item, StorageLocation, TimeStampedModel


class DemandTypeChoices(models.TextChoices):
    CUSTOMER = 'CUSTOMER', 'Customer Demand'
    INTERNAL = 'INTERNAL', 'Internal Requirement'


class ProductionStatusChoices(models.TextChoices):
    PLANNED = 'PLANNED', 'Planned'
    IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
    COMPLETED = 'COMPLETED', 'Completed'
    CANCELLED = 'CANCELLED', 'Cancelled'


class StageStatusChoices(models.TextChoices):
    PLANNED = 'PLANNED', 'Planned'
    READY = 'READY', 'Ready (WIP In)'
    IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
    COMPLETED = 'COMPLETED', 'Completed'
    SKIPPED = 'SKIPPED', 'Skipped'


class DispositionChoices(models.TextChoices):
    STORE_INVENTORY = 'STORE_INVENTORY', 'Store in Warehouse'
    DIRECT_HANDOFF = 'DIRECT_HANDOFF', 'Direct Stage Handoff'


class ConsumptionSourceChoices(models.TextChoices):
    LOCATION = 'LOCATION', 'Warehouse Location'
    WIP_HANDOFF = 'WIP_HANDOFF', 'Direct WIP Handoff'


class ProductRoutingTemplate(TimeStampedModel):
    finished_item = models.OneToOneField(Item, on_delete=models.CASCADE, related_name='routing_template')
    note = models.CharField(max_length=255, blank=True)

    def __str__(self):
        return f'Routing: {self.finished_item.sku}'


class ProductRoutingStage(models.Model):
    template = models.ForeignKey(ProductRoutingTemplate, on_delete=models.CASCADE, related_name='stages')
    stage_number = models.PositiveSmallIntegerField()
    enabled = models.BooleanField(default=True)
    name = models.CharField(max_length=128)
    output_item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='routing_outputs')

    class Meta:
        ordering = ['stage_number']
        constraints = [
            UniqueConstraint(fields=['template', 'stage_number'], name='uniq_template_stage_num'),
            CheckConstraint(check=Q(stage_number__gte=1, stage_number__lte=3), name='routing_stage_num_1_3'),
        ]

    def __str__(self):
        return f'{self.template.finished_item.sku} — Stage {self.stage_number} ({self.name})'


class ProductionOrder(TimeStampedModel):
    order_number = models.CharField(max_length=32, unique=True, db_index=True)
    finished_item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='production_orders')
    demand_type = models.CharField(max_length=16, choices=DemandTypeChoices.choices, default=DemandTypeChoices.CUSTOMER)
    demand_ref = models.CharField(max_length=64)
    planned_qty = models.DecimalField(max_digits=14, decimal_places=4)
    completed_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    status = models.CharField(max_length=16, choices=ProductionStatusChoices.choices, default=ProductionStatusChoices.PLANNED, db_index=True)
    priority = models.CharField(max_length=16, default='NORMAL')
    due_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            CheckConstraint(check=Q(planned_qty__gt=0), name='prod_order_planned_positive'),
            CheckConstraint(check=Q(completed_qty__gte=0), name='prod_order_completed_non_negative'),
        ]

    def __str__(self):
        return f'{self.order_number} — {self.finished_item.sku} ({self.status})'


class ProductionStage(models.Model):
    production_order = models.ForeignKey(ProductionOrder, on_delete=models.CASCADE, related_name='stages')
    stage_number = models.PositiveSmallIntegerField()
    enabled = models.BooleanField(default=True)
    name = models.CharField(max_length=128)
    output_item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='stage_outputs')

    produced_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    stored_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    direct_handoff_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    pending_handoff_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    scrap_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    status = models.CharField(max_length=16, choices=StageStatusChoices.choices, default=StageStatusChoices.PLANNED)

    class Meta:
        ordering = ['stage_number']
        constraints = [
            UniqueConstraint(fields=['production_order', 'stage_number'], name='uniq_order_stage_num'),
            CheckConstraint(check=Q(stage_number__gte=1, stage_number__lte=3), name='prod_stage_num_1_3'),
            CheckConstraint(check=Q(pending_handoff_qty__gte=0), name='prod_stage_pending_wip_non_negative'),
        ]

    def __str__(self):
        return f'{self.production_order.order_number} / Stage {self.stage_number} ({self.status})'


class StageRun(models.Model):
    run_code = models.CharField(max_length=32, unique=True, db_index=True)
    stage = models.ForeignKey(ProductionStage, on_delete=models.CASCADE, related_name='runs')
    output_item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='stage_runs')
    output_qty = models.DecimalField(max_digits=14, decimal_places=4)
    scrap_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    disposition = models.CharField(max_length=24, choices=DispositionChoices.choices)
    dest_location = models.ForeignKey(StorageLocation, on_delete=models.PROTECT, null=True, blank=True, related_name='stage_run_outputs')
    next_stage_number = models.PositiveSmallIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.run_code} ({self.stage}) x {self.output_qty}'


class StageRunConsumption(models.Model):
    stage_run = models.ForeignKey(StageRun, on_delete=models.CASCADE, related_name='consumptions')
    source_type = models.CharField(max_length=16, choices=ConsumptionSourceChoices.choices)
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='stage_consumptions')
    source_location = models.ForeignKey(StorageLocation, on_delete=models.PROTECT, null=True, blank=True, related_name='stage_run_consumptions')
    qty = models.DecimalField(max_digits=14, decimal_places=4)

    class Meta:
        constraints = [
            CheckConstraint(check=Q(qty__gt=0), name='stage_consumption_qty_positive'),
        ]
