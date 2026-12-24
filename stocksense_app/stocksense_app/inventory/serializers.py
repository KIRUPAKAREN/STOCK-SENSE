from decimal import Decimal

from django.db.models import Sum
from rest_framework import serializers

from core.models import (
    Item,
    MovementTypeChoices,
    SectionChoices,
    SemiFinishedSkuMatrix,
    StockBalance,
    StockMovement,
    StorageLocation,
    VerificationStatus,
)
from .models import normalize_category


class ItemSerializer(serializers.ModelSerializer):
    """
    Item Master serializer backed by `core.models.Item`.
    Current stock quantity is always derived from `core.models.StockBalance`.
    """
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    verification_status_label = serializers.CharField(
        source="get_verification_status_display", read_only=True
    )
    current_stock_qty = serializers.SerializerMethodField()
    opening_stock_qty = serializers.SerializerMethodField()
    locations = serializers.SerializerMethodField()
    requires_verification = serializers.BooleanField(read_only=True)
    estimated_current_weight_kg = serializers.SerializerMethodField()
    batch_display = serializers.SerializerMethodField()
    receipt_date_display = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = [
            "id",
            "sku",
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
            "unit_cost",
            "reorder_point",
            "opening_stock_qty",
            "current_stock_qty",
            "opening_stock_loaded",
            "locations",
            "storage_note",
            "batch_display",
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
            "locations",
            "created_at",
            "updated_at",
        ]

    def to_internal_value(self, data):
        mutable = data.copy() if hasattr(data, "copy") else dict(data)
        if "material_code" in mutable and "sku" not in mutable:
            mutable["sku"] = mutable["material_code"]
        if "category" in mutable:
            mutable["category"] = normalize_category(str(mutable["category"]))
        if "reorder_level" in mutable and "reorder_point" not in mutable:
            mutable["reorder_point"] = mutable["reorder_level"]
        return super().to_internal_value(mutable)

    def _get_total_qty(self, obj) -> Decimal:
        annotated = getattr(obj, "total_qty", None)
        if annotated is not None:
            return Decimal(str(annotated))
        return obj.balances.aggregate(total=Sum("qty"))["total"] or Decimal("0")

    def get_current_stock_qty(self, obj):
        return float(self._get_total_qty(obj))

    def get_opening_stock_qty(self, obj):
        total = obj.movements.filter(
            movement_type=MovementTypeChoices.OPENING_STOCK
        ).aggregate(total=Sum("qty"))["total"]
        return float(total or Decimal("0"))

    def get_locations(self, obj):
        return [
            {
                "location_id": bal.location_id,
                "code": bal.location.code,
                "section": bal.location.section,
                "rack": bal.location.rack,
                "shelf": bal.location.shelf,
                "bin": bal.location.bin,
                "qty": float(bal.qty),
            }
            for bal in obj.balances.select_related("location").filter(qty__gt=0)
        ]

    def get_estimated_current_weight_kg(self, obj):
        if obj.approx_unit_weight_kg is None:
            return None
        return float((self._get_total_qty(obj) * obj.approx_unit_weight_kg).quantize(Decimal("0.001")))

    def get_batch_display(self, obj):
        latest = obj.movements.exclude(batch_ref__isnull=True).exclude(batch_ref="").first()
        return latest.batch_ref if latest else "Pending Verification"

    def get_receipt_date_display(self, obj):
        latest = obj.movements.exclude(receipt_date__isnull=True).first()
        return latest.receipt_date.isoformat() if latest else "Pending Verification"

    def validate_sku(self, value):
        cleaned = (value or "").strip().upper()
        if not cleaned:
            raise serializers.ValidationError("SKU is required.")
        return cleaned

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Item name is required.")
        return cleaned

    def validate(self, attrs):
        category = attrs.get("category", getattr(self.instance, "category", None))
        stage = attrs.get("semi_finished_stage", getattr(self.instance, "semi_finished_stage", ""))
        if category == SectionChoices.SEMI and not stage:
            raise serializers.ValidationError(
                {"semi_finished_stage": "Semi-Finished items must specify a production stage."}
            )
        return attrs

    def create(self, validated_data):
        if not validated_data.get("raw_name"):
            validated_data["raw_name"] = validated_data["name"]
        if not validated_data.get("raw_size"):
            validated_data["raw_size"] = validated_data.get("size", "")
        if not validated_data.get("sub_category"):
            validated_data["sub_category"] = dict(SectionChoices.choices).get(
                validated_data["category"], ""
            )
        if not validated_data.get("verification_notes"):
            validated_data["verification_notes"] = (
                "Batch reference & receipt date not provided (left blank — pending verification)."
            )
        return super().create(validated_data)


class StockMovementLedgerSerializer(serializers.ModelSerializer):
    """Unified ledger serializer backed by `core.models.StockMovement`."""
    sku = serializers.CharField(source="item.sku", read_only=True)
    item_name = serializers.CharField(source="item.name", read_only=True)
    category = serializers.CharField(source="item.category", read_only=True)
    category_label = serializers.CharField(source="item.get_category_display", read_only=True)
    uom = serializers.CharField(source="item.uom", read_only=True)
    movement_type_label = serializers.CharField(
        source="get_movement_type_display", read_only=True
    )
    from_location_code = serializers.CharField(
        source="from_location.code", read_only=True, allow_null=True
    )
    to_location_code = serializers.CharField(
        source="to_location.code", read_only=True, allow_null=True
    )
    batch_display = serializers.SerializerMethodField()
    receipt_date_display = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = [
            "id",
            "movement_code",
            "movement_type",
            "movement_type_label",
            "item",
            "sku",
            "item_name",
            "category",
            "category_label",
            "uom",
            "qty",
            "from_location",
            "from_location_code",
            "to_location",
            "to_location_code",
            "from_stage",
            "to_stage",
            "batch_ref",
            "batch_display",
            "receipt_date",
            "receipt_date_display",
            "storage_event",
            "reference_type",
            "reference_id",
            "notes",
            "created_at",
        ]

    def get_batch_display(self, obj):
        return obj.batch_ref if obj.batch_ref else "Pending Verification"

    def get_receipt_date_display(self, obj):
        return obj.receipt_date.isoformat() if obj.receipt_date else "Pending Verification"


class StockMovementRequestSerializer(serializers.Serializer):
    """Validates Stock-In and Stock-Out requests with required storage location."""
    item_id = serializers.IntegerField()
    location_id = serializers.IntegerField()
    quantity = serializers.DecimalField(
        max_digits=14, decimal_places=4, min_value=Decimal("0.0001")
    )
    reference_no = serializers.CharField(max_length=128, required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    batch_ref = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    receipt_date = serializers.DateField(required=False, allow_null=True, default=None)

    def to_internal_value(self, data):
        mutable = data.copy() if hasattr(data, "copy") else dict(data)
        if "batch_number" in mutable and "batch_ref" not in mutable:
            mutable["batch_ref"] = mutable["batch_number"]
        if "qty" in mutable and "quantity" not in mutable:
            mutable["quantity"] = mutable["qty"]
        if "location" in mutable and "location_id" not in mutable:
            mutable["location_id"] = mutable["location"]
        if "item" in mutable and "item_id" not in mutable:
            mutable["item_id"] = mutable["item"]
        return super().to_internal_value(mutable)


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
