from django.contrib import admin

from .models import Item, SemiFinishedSkuMatrix, StockTransaction


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = (
        "material_code",
        "name",
        "category",
        "sub_category",
        "uom",
        "opening_stock_qty",
        "current_stock_qty",
        "bin_location",
        "verification_status",
        "opening_stock_loaded",
        "is_sample_data",
    )
    list_filter = ("category", "sub_category", "uom", "verification_status", "is_sample_data")
    search_fields = ("material_code", "name", "roller_sku", "bin_location")
    readonly_fields = ("opening_stock_qty", "current_stock_qty", "opening_stock_loaded")


@admin.register(StockTransaction)
class StockTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "created_at",
        "transaction_type",
        "item",
        "quantity",
        "balance_before",
        "balance_after",
        "reference_no",
        "is_sample_data",
    )
    list_filter = ("transaction_type", "is_sample_data", "item__category")
    search_fields = ("item__material_code", "item__name", "reference_no")
    readonly_fields = [f.name for f in StockTransaction._meta.fields]


@admin.register(SemiFinishedSkuMatrix)
class SemiFinishedSkuMatrixAdmin(admin.ModelAdmin):
    list_display = (
        "roller_sku",
        "roller_family",
        "size",
        "wound_sleeve_code",
        "bearing_fitted_sleeve_code",
        "handle_assembly_code",
    )
    search_fields = ("roller_sku", "roller_family")
