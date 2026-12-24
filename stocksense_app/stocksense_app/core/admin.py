from django.contrib import admin
from core.models import (
    Item,
    MonthlyTransactionHistory,
    SemiFinishedSkuMatrix,
    StockBalance,
    StockMovement,
    StorageLocation,
)


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = (
        'sku',
        'name',
        'category',
        'sub_category',
        'uom',
        'roller_sku',
        'semi_finished_stage',
        'verification_status',
        'opening_stock_loaded',
        'is_active',
    )
    list_filter = ('category', 'sub_category', 'roller_family', 'verification_status', 'opening_stock_loaded', 'is_active')
    search_fields = ('sku', 'name', 'roller_sku')


@admin.register(SemiFinishedSkuMatrix)
class SemiFinishedSkuMatrixAdmin(admin.ModelAdmin):
    list_display = (
        'roller_sku',
        'roller_family',
        'size',
        'wound_sleeve_code',
        'bearing_fitted_sleeve_code',
        'handle_assembly_code',
    )
    search_fields = ('roller_sku', 'roller_family')


@admin.register(StorageLocation)
class StorageLocationAdmin(admin.ModelAdmin):
    list_display = ('code', 'warehouse_code', 'section', 'rack', 'shelf', 'bin', 'capacity', 'is_active')
    list_filter = ('section', 'rack', 'is_active')
    search_fields = ('code', 'rack', 'shelf', 'zone_label')


@admin.register(StockBalance)
class StockBalanceAdmin(admin.ModelAdmin):
    list_display = ('item', 'location', 'qty', 'updated_at')
    list_filter = ('location__section', 'item__category')
    search_fields = ('item__sku', 'location__code')


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ('movement_code', 'movement_type', 'item', 'qty', 'from_location', 'to_location', 'storage_event', 'reference_id', 'created_at')
    list_filter = ('movement_type', 'storage_event')
    search_fields = ('movement_code', 'item__sku', 'reference_id')
    readonly_fields = [f.name for f in StockMovement._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(MonthlyTransactionHistory)
class MonthlyTransactionHistoryAdmin(admin.ModelAdmin):
    list_display = ('item', 'month_label', 'opening_qty', 'inward_qty', 'outward_qty', 'closing_qty', 'has_anomaly')
    list_filter = ('month_label', 'has_anomaly', 'item__category')
    search_fields = ('item__sku', 'item__name', 'anomaly_note')

