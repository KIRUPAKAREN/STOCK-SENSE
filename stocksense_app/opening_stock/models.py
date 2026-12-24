"""Staging and audit models for idempotent opening-stock imports."""
from decimal import Decimal

from django.db import models


class ImportBatchStatus(models.TextChoices):
    PREVIEWED = "PREVIEWED", "Previewed (Not Yet Imported)"
    IMPORTED = "IMPORTED", "Imported"
    CANCELLED = "CANCELLED", "Cancelled"


class ImportRowAction(models.TextChoices):
    CREATE = "CREATE", "Create Item & Load Opening Stock"
    SKIP_EXISTING = "SKIP_EXISTING", "Skip (Opening Stock Already Loaded)"
    ERROR = "ERROR", "Blocked by Validation Error"


class OpeningStockImportBatch(models.Model):
    """Represents one uploaded CSV/XLSX opening-stock file and its validation report."""

    file_name = models.CharField(max_length=255)
    file_hash = models.CharField(max_length=64, db_index=True)
    sheet_name = models.CharField(max_length=128, blank=True)
    status = models.CharField(
        max_length=20,
        choices=ImportBatchStatus.choices,
        default=ImportBatchStatus.PREVIEWED,
        db_index=True,
    )
    total_rows = models.PositiveIntegerField(default=0)
    create_count = models.PositiveIntegerField(default=0)
    skip_existing_count = models.PositiveIntegerField(default=0)
    error_count = models.PositiveIntegerField(default=0)
    warning_count = models.PositiveIntegerField(default=0)
    flagged_count = models.PositiveIntegerField(default=0)
    summary_json = models.JSONField(default=dict, blank=True)
    is_sample_data = models.BooleanField(default=False)
    created_by = models.CharField(max_length=64, default="POC User")
    created_at = models.DateTimeField(auto_now_add=True)
    committed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Import #{self.id} — {self.file_name} ({self.status})"


class OpeningStockImportRow(models.Model):
    """Staged preview row storing raw values, normalized values, errors, and warnings."""

    batch = models.ForeignKey(
        OpeningStockImportBatch,
        on_delete=models.CASCADE,
        related_name="rows",
    )
    row_number = models.PositiveIntegerField()
    action = models.CharField(
        max_length=20,
        choices=ImportRowAction.choices,
        db_index=True,
    )

    material_code = models.CharField(max_length=32, blank=True, db_index=True)
    material_name = models.CharField(max_length=255, blank=True)
    raw_material_name = models.CharField(max_length=255, blank=True)
    category = models.CharField(max_length=32, blank=True)
    sub_category = models.CharField(max_length=64, blank=True)
    uom = models.CharField(max_length=16, blank=True)
    colour_theme = models.CharField(max_length=64, blank=True)
    size = models.CharField(max_length=64, blank=True)
    raw_size = models.CharField(max_length=64, blank=True)
    roller_family = models.CharField(max_length=64, blank=True)
    roller_sku = models.CharField(max_length=64, blank=True)
    semi_finished_stage = models.CharField(max_length=64, blank=True)
    approx_unit_weight_kg = models.DecimalField(
        max_digits=10, decimal_places=4, null=True, blank=True
    )
    opening_stock_qty = models.DecimalField(
        max_digits=14, decimal_places=3, default=Decimal("0")
    )
    warehouse = models.CharField(max_length=128, blank=True)
    rack = models.CharField(max_length=32, blank=True)
    shelf = models.CharField(max_length=32, blank=True)
    bin_location = models.CharField(max_length=64, blank=True)
    storage_note = models.TextField(blank=True)

    verification_status = models.CharField(max_length=32, default="PENDING_VERIFICATION")
    verification_notes = models.TextField(blank=True)
    errors = models.JSONField(default=list, blank=True)
    warnings = models.JSONField(default=list, blank=True)
    raw_payload = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["row_number"]

    def __str__(self):
        return f"Batch #{self.batch_id} Row {self.row_number} ({self.material_code})"
