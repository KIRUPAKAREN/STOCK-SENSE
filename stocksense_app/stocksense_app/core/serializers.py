from decimal import Decimal
from rest_framework import serializers
from core.models import Item, StockBalance, StockMovement, StorageLocation


class ItemSerializer(serializers.ModelSerializer):
    total_qty = serializers.DecimalField(max_digits=14, decimal_places=4, read_only=True, default=Decimal('0.0000'))

    class Meta:
        model = Item
        fields = [
            'id', 'sku', 'name', 'category', 'sub_category', 'uom',
            'colour_theme', 'size', 'roller_family', 'roller_sku',
            'semi_finished_stage', 'approx_unit_weight_kg',
            'unit_cost', 'reorder_point', 'storage_note', 'is_sample_data', 'is_active',
            'total_qty',
        ]


class StorageLocationSerializer(serializers.ModelSerializer):
    occupied_qty = serializers.DecimalField(max_digits=14, decimal_places=4, read_only=True, default=Decimal('0.0000'))
    utilization_pct = serializers.FloatField(read_only=True, default=0.0)

    class Meta:
        model = StorageLocation
        fields = [
            'id', 'code', 'warehouse_code', 'warehouse_name', 'section',
            'rack', 'shelf', 'bin', 'capacity', 'zone_label', 'is_active',
            'occupied_qty', 'utilization_pct',
        ]


class StockBalanceSerializer(serializers.ModelSerializer):
    item_sku = serializers.CharField(source='item.sku', read_only=True)
    item_name = serializers.CharField(source='item.name', read_only=True)
    item_category = serializers.CharField(source='item.category', read_only=True)
    item_sub_category = serializers.CharField(source='item.sub_category', read_only=True)
    uom = serializers.CharField(source='item.uom', read_only=True)
    location_code = serializers.CharField(source='location.code', read_only=True)
    section = serializers.CharField(source='location.section', read_only=True)
    rack = serializers.CharField(source='location.rack', read_only=True)
    shelf = serializers.CharField(source='location.shelf', read_only=True)

    class Meta:
        model = StockBalance
        fields = [
            'id', 'item', 'item_sku', 'item_name', 'item_category', 'item_sub_category',
            'uom', 'location', 'location_code', 'section', 'rack', 'shelf', 'qty', 'updated_at',
        ]


class StockMovementSerializer(serializers.ModelSerializer):
    item_sku = serializers.CharField(source='item.sku', read_only=True)
    item_name = serializers.CharField(source='item.name', read_only=True)
    uom = serializers.CharField(source='item.uom', read_only=True)
    from_location_code = serializers.CharField(source='from_location.code', read_only=True, allow_null=True)
    to_location_code = serializers.CharField(source='to_location.code', read_only=True, allow_null=True)

    class Meta:
        model = StockMovement
        fields = [
            'id', 'movement_code', 'movement_type', 'item', 'item_sku', 'item_name', 'uom',
            'qty', 'from_location', 'from_location_code', 'to_location', 'to_location_code',
            'from_stage', 'to_stage', 'batch_ref', 'storage_event',
            'reference_type', 'reference_id', 'notes', 'created_at',
        ]
