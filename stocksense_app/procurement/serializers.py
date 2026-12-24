from rest_framework import serializers
from procurement.models import GoodsReceipt, GoodsReceiptLine, PurchaseOrder, PurchaseOrderLine, Supplier


class SupplierSerializer(serializers.ModelSerializer):
    po_count = serializers.IntegerField(read_only=True, default=0)
    pending_qty = serializers.DecimalField(max_digits=14, decimal_places=4, read_only=True, default=0)

    class Meta:
        model = Supplier
        fields = [
            'id', 'code', 'name', 'category', 'contact_name', 'email', 'phone',
            'lead_time_days', 'status', 'is_sample_data', 'po_count', 'pending_qty', 'created_at',
        ]
        read_only_fields = ['id', 'code', 'created_at']


class PurchaseOrderLineSerializer(serializers.ModelSerializer):
    item_sku = serializers.CharField(source='item.sku', read_only=True)
    item_name = serializers.CharField(source='item.name', read_only=True)
    item_category = serializers.CharField(source='item.category', read_only=True)
    uom = serializers.CharField(source='item.uom', read_only=True)
    pending_qty = serializers.DecimalField(max_digits=14, decimal_places=4, read_only=True)

    class Meta:
        model = PurchaseOrderLine
        fields = [
            'id', 'item', 'item_sku', 'item_name', 'item_category', 'uom',
            'ordered_qty', 'received_qty', 'pending_qty', 'unit_cost',
        ]


class PurchaseOrderSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    supplier_code = serializers.CharField(source='supplier.code', read_only=True)
    lines = PurchaseOrderLineSerializer(many=True, read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = [
            'id', 'po_number', 'supplier', 'supplier_name', 'supplier_code',
            'status', 'expected_date', 'notes', 'lines', 'created_at', 'updated_at',
        ]


class GoodsReceiptLineSerializer(serializers.ModelSerializer):
    item_sku = serializers.CharField(source='item.sku', read_only=True)
    item_name = serializers.CharField(source='item.name', read_only=True)
    uom = serializers.CharField(source='item.uom', read_only=True)
    destination_location_code = serializers.CharField(source='destination_location.code', read_only=True, allow_null=True)

    class Meta:
        model = GoodsReceiptLine
        fields = [
            'id', 'po_line', 'item', 'item_sku', 'item_name', 'uom',
            'accepted_qty', 'rejected_qty', 'batch_ref',
            'destination_location', 'destination_location_code',
        ]


class GoodsReceiptSerializer(serializers.ModelSerializer):
    po_number = serializers.CharField(source='purchase_order.po_number', read_only=True)
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    lines = GoodsReceiptLineSerializer(many=True, read_only=True)

    class Meta:
        model = GoodsReceipt
        fields = [
            'id', 'grn_number', 'purchase_order', 'po_number',
            'supplier', 'supplier_name', 'delivery_ref', 'notes', 'lines', 'received_at',
        ]
