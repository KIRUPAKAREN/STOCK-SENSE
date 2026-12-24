from rest_framework import serializers

from .models import OpeningStockImportBatch, OpeningStockImportRow


class OpeningStockImportRowSerializer(serializers.ModelSerializer):
    class Meta:
        model = OpeningStockImportRow
        fields = [
            "id",
            "row_number",
            "action",
            "material_code",
            "material_name",
            "raw_material_name",
            "category",
            "sub_category",
            "uom",
            "size",
            "raw_size",
            "roller_family",
            "roller_sku",
            "semi_finished_stage",
            "approx_unit_weight_kg",
            "opening_stock_qty",
            "warehouse",
            "rack",
            "shelf",
            "bin_location",
            "verification_status",
            "verification_notes",
            "errors",
            "warnings",
        ]


class OpeningStockImportBatchSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = OpeningStockImportBatch
        fields = [
            "id",
            "file_name",
            "file_hash",
            "sheet_name",
            "status",
            "status_label",
            "total_rows",
            "create_count",
            "skip_existing_count",
            "error_count",
            "warning_count",
            "flagged_count",
            "summary_json",
            "is_sample_data",
            "created_by",
            "created_at",
            "committed_at",
        ]
