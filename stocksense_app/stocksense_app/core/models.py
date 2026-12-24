"""
Shared StockSense Core Models
Owned by `core` app so all three teammates build on one source of truth.
"""
from decimal import Decimal
from django.db import models
from django.db.models import CheckConstraint, Q, UniqueConstraint


class SectionChoices(models.TextChoices):
    RAW = 'RAW', 'Raw Materials'
    TRADING = 'TRADING', 'Trading Goods'
    SEMI = 'SEMI', 'Semi-Finished Goods'
    FINISHED = 'FINISHED', 'Finished Goods'


class VerificationStatus(models.TextChoices):
    VERIFIED = 'VERIFIED', 'Verified'
    PENDING_VERIFICATION = 'PENDING_VERIFICATION', 'Pending Verification'
    FLAGGED = 'FLAGGED', 'Flagged for Review'


class MovementTypeChoices(models.TextChoices):
    OPENING_STOCK = 'OPENING_STOCK', 'Opening Stock'
    STOCK_IN = 'STOCK_IN', 'Stock In'
    STOCK_OUT = 'STOCK_OUT', 'Stock Out'
    GOODS_RECEIPT = 'GOODS_RECEIPT', 'Goods Receipt'
    TRANSFER = 'TRANSFER', 'Stock Transfer'
    PROD_CONSUME = 'PROD_CONSUME', 'Production Consumption'
    PROD_OUTPUT_STORED = 'PROD_OUTPUT_STORED', 'Stored Production Output'
    STAGE_HANDOFF = 'STAGE_HANDOFF', 'Direct Stage Handoff (No Storage)'


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Item(TimeStampedModel):
    """
    Master record for Raw Materials (including Packaging), Trading Goods,
    Semi-Finished Goods, and Finished Goods.
    """
    sku = models.CharField(max_length=64, unique=True, db_index=True)
    name = models.CharField(max_length=255)
    raw_name = models.CharField(
        max_length=255,
        blank=True,
        help_text='Original material name from source file before cleanup.',
    )
    category = models.CharField(max_length=16, choices=SectionChoices.choices, db_index=True)
    sub_category = models.CharField(
        max_length=64,
        blank=True,
        help_text='Original dataset classification (e.g., Raw Material, Packaging, Trading, Semi-Finished, Finished Roller).',
    )
    uom = models.CharField(max_length=32, default='Nos')

    # Product attributes from Material Master dataset (optional for non-roller items)
    colour_theme = models.CharField(max_length=64, blank=True)
    size = models.CharField(max_length=64, blank=True)
    raw_size = models.CharField(
        max_length=64,
        blank=True,
        help_text='Original size value before standardization.',
    )
    roller_family = models.CharField(max_length=64, blank=True, db_index=True)
    roller_sku = models.CharField(max_length=64, blank=True, db_index=True)
    semi_finished_stage = models.CharField(max_length=64, blank=True)
    approx_unit_weight_kg = models.DecimalField(
        max_digits=10,
        decimal_places=4,
        null=True,
        blank=True,
        help_text='Planning estimate only (kg per 1 UOM unit), not a verified spec.',
    )

    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))
    reorder_point = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    opening_stock_loaded = models.BooleanField(
        default=False,
        db_index=True,
        help_text='Guards against double-counting opening stock on re-import.',
    )
    storage_note = models.TextField(blank=True)
    verification_status = models.CharField(
        max_length=32,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING_VERIFICATION,
        db_index=True,
    )
    verification_notes = models.TextField(blank=True)
    is_sample_data = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['category', 'sku']
        constraints = [
            CheckConstraint(check=Q(unit_cost__gte=0), name='item_unit_cost_non_negative'),
            CheckConstraint(check=Q(reorder_point__gte=0), name='item_reorder_non_negative'),
        ]

    def __str__(self):
        return f'{self.sku} — {self.name} ({self.category})'

    @property
    def requires_verification(self):
        return self.verification_status in (
            VerificationStatus.PENDING_VERIFICATION,
            VerificationStatus.FLAGGED,
        )


class StorageLocation(TimeStampedModel):
    """
    Physical storage bin inside one centralized warehouse (`WH-MAIN`).
    Hierarchy: Warehouse -> Section -> Rack -> Shelf -> Bin.
    """
    code = models.CharField(max_length=64, unique=True, db_index=True)
    warehouse_code = models.CharField(max_length=32, default='WH-MAIN', db_index=True)
    warehouse_name = models.CharField(max_length=128, default='Central Integrated Warehouse')
    section = models.CharField(max_length=16, choices=SectionChoices.choices, db_index=True)
    rack = models.CharField(max_length=32, db_index=True)
    shelf = models.CharField(max_length=32, db_index=True)
    bin = models.CharField(max_length=32)
    capacity = models.DecimalField(max_digits=14, decimal_places=4)
    zone_label = models.CharField(max_length=128, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['section', 'rack', 'shelf', 'bin']
        constraints = [
            CheckConstraint(check=Q(capacity__gt=0), name='location_capacity_positive'),
        ]

    def __str__(self):
        return f'{self.code} ({self.section})'


class StockBalance(models.Model):
    """
    Current real on-hand inventory for an (item, location) pair.
    All mutations MUST go through `core.services.inventory`.
    """
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='balances')
    location = models.ForeignKey(StorageLocation, on_delete=models.PROTECT, related_name='balances')
    qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['location__code', 'item__sku']
        constraints = [
            UniqueConstraint(fields=['item', 'location'], name='uniq_item_location_balance'),
            CheckConstraint(check=Q(qty__gte=0), name='balance_qty_non_negative'),
        ]

    def __str__(self):
        return f'{self.item.sku} @ {self.location.code}: {self.qty}'


class StockMovement(models.Model):
    """
    Immutable audit ledger for all inventory movements and direct stage-to-stage handoffs.
    Direct handoffs MUST have `storage_event=False`, `from_location=None`, `to_location=None`.
    """
    movement_code = models.CharField(max_length=32, unique=True, db_index=True)
    movement_type = models.CharField(max_length=32, choices=MovementTypeChoices.choices, db_index=True)
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='movements')
    qty = models.DecimalField(max_digits=14, decimal_places=4)

    from_location = models.ForeignKey(
        StorageLocation,
        on_delete=models.PROTECT,
        related_name='outbound_movements',
        null=True,
        blank=True,
    )
    to_location = models.ForeignKey(
        StorageLocation,
        on_delete=models.PROTECT,
        related_name='inbound_movements',
        null=True,
        blank=True,
    )

    from_stage = models.CharField(max_length=128, blank=True)
    to_stage = models.CharField(max_length=128, blank=True)
    batch_ref = models.CharField(
        max_length=64,
        null=True,
        blank=True,
        help_text='Leave null when batch info is unavailable or pending verification; never fabricate.',
    )
    receipt_date = models.DateField(
        null=True,
        blank=True,
        help_text='Leave null when receipt date is unavailable or pending verification; never fabricate.',
    )

    storage_event = models.BooleanField(default=True, db_index=True)
    reference_type = models.CharField(max_length=64, db_index=True)
    reference_id = models.CharField(max_length=128, db_index=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            CheckConstraint(check=Q(qty__gt=0), name='movement_qty_positive'),
            CheckConstraint(
                check=(
                    Q(movement_type='STAGE_HANDOFF', storage_event=False, from_location__isnull=True, to_location__isnull=True)
                    | (~Q(movement_type='STAGE_HANDOFF') & Q(storage_event=True))
                ),
                name='movement_handoff_no_storage_rule',
            ),
            UniqueConstraint(
                fields=['item'],
                condition=Q(movement_type='OPENING_STOCK'),
                name='unique_opening_stock_movement_per_item',
            ),
        ]

    def __str__(self):
        return f'{self.movement_code} [{self.movement_type}] {self.item.sku} x {self.qty}'


class MonthlyTransactionHistory(models.Model):
    """
    Read-only monthly Opening / Inward / Outward / Closing summary imported from
    `Mock_transaction_data.xlsx` (Jan-26 to Nov-26). Preserved separately from
    live `StockBalance` so spreadsheet anomalies (e.g., negative closing values)
    are flagged cleanly without ever violating negative-stock invariants.
    """
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name='monthly_history')
    month_label = models.CharField(max_length=16, db_index=True)  # e.g., 'Jan-26'
    month_order = models.PositiveSmallIntegerField(default=1)
    opening_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    inward_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    outward_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    closing_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    has_anomaly = models.BooleanField(default=False, db_index=True)
    anomaly_note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ['item__sku', 'month_order']
        constraints = [
            UniqueConstraint(fields=['item', 'month_label'], name='uniq_item_month_history'),
        ]

    def __str__(self):
        return f'{self.item.sku} ({self.month_label}): Close={self.closing_qty}'


class SemiFinishedSkuMatrix(models.Model):
    """Reference mapping: 60 roller SKUs x 3 semi-finished stage codes."""

    roller_family = models.CharField(max_length=64, db_index=True)
    roller_sku = models.CharField(max_length=64, unique=True, db_index=True)
    size = models.CharField(max_length=32)
    wound_sleeve_code = models.CharField(max_length=32)
    bearing_fitted_sleeve_code = models.CharField(max_length=32)
    handle_assembly_code = models.CharField(max_length=32)

    class Meta:
        ordering = ['roller_family', 'roller_sku']
        verbose_name = 'Semi-Finished SKU Matrix'
        verbose_name_plural = 'Semi-Finished SKU Matrix'

    def __str__(self):
        return f'{self.roller_sku} ({self.size})'

