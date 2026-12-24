from decimal import Decimal

from rest_framework import serializers

from .models import (
    InventoryCategory,
    Item,
    SemiFinishedSkuMatrix,
    StockTransaction,
    UOMChoice,
    VerificationStatus,
)


class ItemSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    verification_status_label = serializers.CharField(
        source="get_verification_status_display", read_only=True
    )
    batch_display = serializers.CharField(read_only=True)
    receipt_date_display = serializers.CharField(read_only=True)
    requires_verification = serializers.BooleanField(read_only=True)
    estimated_current_weight_kg = serializers.DecimalField(
        max_digits=14, decimal_places=3, read_only=True, allow_null=True
    )

    class Meta:
        model = Item
        fields = [
            "id",
            "material_code",
            "name",
            "raw_name",
            "category",
            "category_label",
            "sub_category",
            "uom",
            "colour_theme",
            "size",
            "raw_size",
            "roller_family",
            "roller_sku",
            "semi_finished_stage",
            "approx_unit_weight_kg",
            "opening_stock_qty",
            "current_stock_qty",
            "reorder_level",
            "opening_stock_loaded",
            "warehouse",
            "rack",
            "shelf",
            "bin_location",
            "storage_note",
            "batch_number",
            "batch_display",
            "receipt_date",
            "receipt_date_display",
            "verification_status",
            "verification_status_label",
            "verification_notes",
            "requires_verification",
            "is_sample_data",
            "is_active",
            "estimated_current_weight_kg",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "opening_stock_qty",
            "current_stock_qty",
            "opening_stock_loaded",
            "created_at",
            "updated_at",
        ]

    def validate_material_code(self, value):
        cleaned = (value or "").strip().upper()
        if not cleaned:
            raise serializers.ValidationError("Material code is required.")
        return cleaned

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Material name is required.")
        return cleaned

    def validate(self, attrs):
        category = attrs.get("category", getattr(self.instance, "category", None))
        stage = attrs.get("semi_finished_stage", getattr(self.instance, "semi_finished_stage", ""))
        if category == InventoryCategory.SEMI_FINISHED_GOODS and not stage:
            raise serializers.ValidationError(
                {"semi_finished_stage": "Semi-Finished items must specify one of the three stages."}
            )
        return attrs

    def create(self, validated_data):
        # New manually registered items start at 0 stock; balances change only via transactions!
        if not validated_data.get("raw_name"):
            validated_data["raw_name"] = validated_data["name"]
        if not validated_data.get("raw_size"):
            validated_data["raw_size"] = validated_data.get("size", "")
        if not validated_data.get("sub_category"):
            validated_data["sub_category"] = dict(InventoryCategory.choices).get(
                validated_data["category"], ""
            )
        if not validated_data.get("batch_number") and not validated_data.get("verification_notes"):
            validated_data["verification_notes"] = (
                "Batch number & receipt date not provided (left blank — pending verification)."
            )
        return super().create(validated_data)


class StockTransactionSerializer(serializers.ModelSerializer):
    material_code = serializers.CharField(source="item.material_code", read_only=True)
    item_name = serializers.CharField(source="item.name", read_only=True)
    category = serializers.CharField(source="item.category", read_only=True)
    category_label = serializers.CharField(source="item.get_category_display", read_only=True)
    uom = serializers.CharField(source="item.uom", read_only=True)
    transaction_type_label = serializers.CharField(
        source="get_transaction_type_display", read_only=True
    )
    batch_display = serializers.SerializerMethodField()
    receipt_date_display = serializers.SerializerMethodField()

    class Meta:
        model = StockTransaction
        fields = [
            "id",
            "item",
            "material_code",
            "item_name",
            "category",
            "category_label",
            "uom",
            "transaction_type",
            "transaction_type_label",
            "quantity",
            "balance_before",
            "balance_after",
            "reference_no",
            "notes",
            "batch_number",
            "batch_display",
            "receipt_date",
            "receipt_date_display",
            "source_import_batch_id",
            "is_sample_data",
            "created_by",
            "created_at",
        ]

    def get_batch_display(self, obj):
        return obj.batch_number if obj.batch_number else "Pending Verification"

    def get_receipt_date_display(self, obj):
        return obj.receipt_date.isoformat() if obj.receipt_date else "Pending Verification"


class StockMovementRequestSerializer(serializers.Serializer):
    item_id = serializers.IntegerField()
    quantity = serializers.DecimalField(
        max_digits=14, decimal_places=3, min_value=Decimal("0.001")
    )
    reference_no = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    batch_number = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    receipt_date = serializers.DateField(required=False, allow_null=True, default=None)
    is_sample_data = serializers.BooleanField(required=False, default=False)
    created_by = serializers.CharField(max_length=64, required=False, allow_blank=True, default="POC User")


class SemiFinishedSkuMatrixSerializer(serializers.ModelSerializer):
    class Meta:
        model = SemiFinishedSkuMatrix
        fields = [
            "id",
            "roller_family",
            "roller_sku",
            "size",
            "wound_sleeve_code",
            "bearing_fitted_sleeve_code",
            "handle_assembly_code",
        ]
