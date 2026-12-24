from django.contrib import admin
from core.models import Item, MonthlyTransactionHistory, StockBalance, StockMovement, StorageLocation


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ('sku', 'name', 'category', 'sub_category', 'uom', 'roller_sku', 'semi_finished_stage', 'is_active')
    list_filter = ('category', 'sub_category', 'roller_family', 'is_active')
    search_fields = ('sku', 'name', 'roller_sku')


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

