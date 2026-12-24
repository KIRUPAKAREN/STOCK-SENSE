from django.contrib import admin

from .models import OpeningStockImportBatch, OpeningStockImportRow


@admin.register(OpeningStockImportBatch)
class OpeningStockImportBatchAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "file_name",
        "status",
        "total_rows",
        "create_count",
        "skip_existing_count",
        "error_count",
        "warning_count",
        "created_at",
        "committed_at",
    )
    list_filter = ("status", "is_sample_data")
    search_fields = ("file_name", "file_hash")


@admin.register(OpeningStockImportRow)
class OpeningStockImportRowAdmin(admin.ModelAdmin):
    list_display = (
        "batch",
        "row_number",
        "action",
        "material_code",
        "material_name",
        "opening_stock_qty",
        "uom",
        "verification_status",
    )
    list_filter = ("action", "verification_status", "category")
    search_fields = ("material_code", "material_name")
