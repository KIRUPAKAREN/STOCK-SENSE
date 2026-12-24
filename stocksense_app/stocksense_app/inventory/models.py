"""
Shared Item Master and Stock Transaction models owned by Member 2 (Sahana).

Project data rules enforced at the model level:
- One centralized physical warehouse with four logical sections:
  Raw Materials, Trading Goods, Semi-Finished Goods, Finished Goods.
- Source 'Packaging' records stay distinguishable via `sub_category='Packaging'`
  under logical section `RAW_MATERIALS` (pending team sign-off).
- Legacy batch numbers and receipt dates are NEVER fabricated; they remain blank/null.
- Opening stock is flagged with `opening_stock_loaded` so it is never counted twice.
- Current stock cannot go negative (enforced by CheckConstraint + service validation).
- Sample/demo entries must be explicitly labeled with `is_sample_data=True`.
"""
from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class InventoryCategory(models.TextChoices):
    RAW_MATERIALS = "RAW_MATERIALS", "Raw Materials"
    TRADING_GOODS = "TRADING_GOODS", "Trading Goods"
    SEMI_FINISHED_GOODS = "SEMI_FINISHED_GOODS", "Semi-Finished Goods"
    FINISHED_GOODS = "FINISHED_GOODS", "Finished Goods"


class UOMChoice(models.TextChoices):
    NOS = "Nos", "Nos"
    M = "m", "m"
    KG = "kg", "kg"
    SET = "Set", "Set"
    ROLL = "Roll", "Roll"


class VerificationStatus(models.TextChoices):
    VERIFIED = "VERIFIED", "Verified"
    PENDING_VERIFICATION = "PENDING_VERIFICATION", "Pending Verification"
    FLAGGED = "FLAGGED", "Flagged for Review"


class SemiFinishedStage(models.TextChoices):
    WOUND_SLEEVE = "Wound Sleeve", "Wound Sleeve"
    BEARING_FITTED_SLEEVE = "Bearing-Fitted Sleeve", "Bearing-Fitted Sleeve"
    HANDLE_ASSEMBLY = "Handle Assembly", "Handle Assembly"


class Item(models.Model):
    """Common Item Master across all four StockSense inventory categories."""

    material_code = models.CharField(max_length=32, unique=True, db_index=True)
    name = models.CharField(max_length=255, db_index=True)
    raw_name = models.CharField(
        max_length=255,
        blank=True,
        help_text="Original material name from source file before whitespace/word cleanup.",
    )
    category = models.CharField(
        max_length=32,
        choices=InventoryCategory.choices,
        db_index=True,
    )
    sub_category = models.CharField(
        max_length=64,
        blank=True,
        db_index=True,
        help_text="Preserves source sub-classification such as 'Packaging' under Raw Materials.",
    )
    uom = models.CharField(max_length=16, choices=UOMChoice.choices, db_index=True)
    colour_theme = models.CharField(max_length=64, blank=True)
    size = models.CharField(max_length=64, blank=True)
    raw_size = models.CharField(
        max_length=64,
        blank=True,
        help_text="Original size value before format standardization (e.g. '2-inch' -> '2 inch').",
    )
    roller_family = models.CharField(max_length=64, blank=True, db_index=True)
    roller_sku = models.CharField(max_length=64, blank=True, db_index=True)
    semi_finished_stage = models.CharField(
        max_length=64,
        choices=SemiFinishedStage.choices,
        blank=True,
        db_index=True,
    )
    approx_unit_weight_kg = models.DecimalField(
        max_digits=10,
        decimal_places=4,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.0001"))],
        help_text="Planning estimate in kg per 1 UOM unit; not a verified specification.",
    )

    # Stock balances (modified ONLY through StockTransaction services)
    opening_stock_qty = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        default=Decimal("0"),
        validators=[MinValueValidator(Decimal("0"))],
    )
    current_stock_qty = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        default=Decimal("0"),
        validators=[MinValueValidator(Decimal("0"))],
    )
    reorder_level = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        default=Decimal("0"),
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Optional low-stock threshold for dashboard indicators (Member 1).",
    )
    opening_stock_loaded = models.BooleanField(
        default=False,
        db_index=True,
        help_text="Guards against double-counting opening stock on re-import.",
    )

    # Centralized physical warehouse location (known from source dataset)
    warehouse = models.CharField(max_length=128, default="Central Integrated Warehouse")
    rack = models.CharField(max_length=32, blank=True, db_index=True)
    shelf = models.CharField(max_length=32, blank=True, db_index=True)
    bin_location = models.CharField(max_length=64, blank=True, db_index=True)
    storage_note = models.TextField(blank=True)

    # Legacy batch & receipt metadata (NEVER fabricate when absent from source data)
    batch_number = models.CharField(
        max_length=64,
        blank=True,
        default="",
        help_text="Leave blank when unverified/not present in source data.",
    )
    receipt_date = models.DateField(
        null=True,
        blank=True,
        help_text="Leave null when unverified/not present in source data.",
    )

    # Data quality & POC labeling
    verification_status = models.CharField(
        max_length=32,
        choices=VerificationStatus.choices,
        default=VerificationStatus.PENDING_VERIFICATION,
        db_index=True,
    )
    verification_notes = models.TextField(blank=True)
    is_sample_data = models.BooleanField(
        default=False,
        db_index=True,
        help_text="True only for illustrative/demo records added manually for POC.",
    )
    is_active = models.BooleanField(default=True, db_index=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["material_code"]
        constraints = [
            models.CheckConstraint(
                condition=Q(opening_stock_qty__gte=0),
                name="item_opening_stock_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(current_stock_qty__gte=0),
                name="item_current_stock_non_negative",
            ),
        ]

    def __str__(self):
        return f"{self.material_code} — {self.name}"

    @property
    def estimated_current_weight_kg(self):
        if self.approx_unit_weight_kg is None:
            return None
        return round(self.current_stock_qty * self.approx_unit_weight_kg, 3)

    @property
    def batch_display(self):
        return self.batch_number if self.batch_number else "Pending Verification"

    @property
    def receipt_date_display(self):
        return self.receipt_date.isoformat() if self.receipt_date else "Pending Verification"

    @property
    def requires_verification(self):
        return self.verification_status in (
            VerificationStatus.PENDING_VERIFICATION,
            VerificationStatus.FLAGGED,
        )


class TransactionType(models.TextChoices):
    OPENING = "OPENING", "Opening Stock"
    STOCK_IN = "STOCK_IN", "Stock In"
    STOCK_OUT = "STOCK_OUT", "Stock Out"


class StockTransaction(models.Model):
    """Immutable stock movement ledger entry."""

    item = models.ForeignKey(
        Item,
        on_delete=models.PROTECT,
        related_name="transactions",
    )
    transaction_type = models.CharField(
        max_length=16,
        choices=TransactionType.choices,
        db_index=True,
    )
    quantity = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        validators=[MinValueValidator(Decimal("0.001"))],
    )
    balance_before = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        validators=[MinValueValidator(Decimal("0"))],
    )
    balance_after = models.DecimalField(
        max_digits=14,
        decimal_places=3,
        validators=[MinValueValidator(Decimal("0"))],
    )
    reference_no = models.CharField(max_length=64, blank=True, db_index=True)
    notes = models.TextField(blank=True)

    # Batch/receipt metadata remain optional and must never be fabricated
    batch_number = models.CharField(max_length=64, blank=True, default="")
    receipt_date = models.DateField(null=True, blank=True)

    source_import_batch_id = models.IntegerField(
        null=True,
        blank=True,
        db_index=True,
        help_text="Links OPENING transactions back to opening_stock.OpeningStockImportBatch.",
    )
    is_sample_data = models.BooleanField(default=False, db_index=True)
    created_by = models.CharField(max_length=64, blank=True, default="POC User")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(balance_after__gte=0),
                name="txn_balance_after_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(quantity__gt=0),
                name="txn_quantity_positive",
            ),
            # Guarantees OPENING stock can NEVER be posted twice for the same item!
            models.UniqueConstraint(
                fields=["item"],
                condition=Q(transaction_type="OPENING"),
                name="unique_opening_txn_per_item",
            ),
        ]

    def __str__(self):
        return f"{self.transaction_type} {self.quantity} {self.item.uom} — {self.item.material_code}"


class SemiFinishedSkuMatrix(models.Model):
    """Reference mapping from Sheet 3: 60 roller SKUs x 3 semi-finished stage codes."""

    roller_family = models.CharField(max_length=64, db_index=True)
    roller_sku = models.CharField(max_length=64, unique=True, db_index=True)
    size = models.CharField(max_length=32)
    wound_sleeve_code = models.CharField(max_length=32)
    bearing_fitted_sleeve_code = models.CharField(max_length=32)
    handle_assembly_code = models.CharField(max_length=32)

    class Meta:
        ordering = ["roller_family", "roller_sku"]
        verbose_name = "Semi-Finished SKU Matrix"
        verbose_name_plural = "Semi-Finished SKU Matrix"

    def __str__(self):
        return f"{self.roller_sku} ({self.size})"
