from rest_framework import serializers
from production.models import (
    ProductRoutingStage,
    ProductRoutingTemplate,
    ProductionOrder,
    ProductionStage,
    StageRun,
    StageRunConsumption,
)


class ProductRoutingStageSerializer(serializers.ModelSerializer):
    output_item_sku = serializers.CharField(source='output_item.sku', read_only=True)
    output_item_name = serializers.CharField(source='output_item.name', read_only=True)

    class Meta:
        model = ProductRoutingStage
        fields = ['stage_number', 'enabled', 'name', 'output_item', 'output_item_sku', 'output_item_name']


class ProductRoutingTemplateSerializer(serializers.ModelSerializer):
    finished_item_sku = serializers.CharField(source='finished_item.sku', read_only=True)
    finished_item_name = serializers.CharField(source='finished_item.name', read_only=True)
    stages = ProductRoutingStageSerializer(many=True, read_only=True)

    class Meta:
        model = ProductRoutingTemplate
        fields = ['id', 'finished_item', 'finished_item_sku', 'finished_item_name', 'note', 'stages']


class StageRunConsumptionSerializer(serializers.ModelSerializer):
    item_sku = serializers.CharField(source='item.sku', read_only=True)
    source_location_code = serializers.CharField(source='source_location.code', read_only=True, allow_null=True)

    class Meta:
        model = StageRunConsumption
        fields = ['source_type', 'item', 'item_sku', 'source_location', 'source_location_code', 'qty']


class StageRunSerializer(serializers.ModelSerializer):
    output_item_sku = serializers.CharField(source='output_item.sku', read_only=True)
    dest_location_code = serializers.CharField(source='dest_location.code', read_only=True, allow_null=True)
    consumptions = StageRunConsumptionSerializer(many=True, read_only=True)

    class Meta:
        model = StageRun
        fields = [
            'id', 'run_code', 'output_item', 'output_item_sku', 'output_qty', 'scrap_qty',
            'disposition', 'dest_location', 'dest_location_code', 'next_stage_number',
            'notes', 'consumptions', 'created_at',
        ]


class ProductionStageSerializer(serializers.ModelSerializer):
    output_item_sku = serializers.CharField(source='output_item.sku', read_only=True)
    output_item_name = serializers.CharField(source='output_item.name', read_only=True)
    output_item_category = serializers.CharField(source='output_item.category', read_only=True)
    runs = StageRunSerializer(many=True, read_only=True)

    class Meta:
        model = ProductionStage
        fields = [
            'id', 'stage_number', 'enabled', 'name', 'output_item', 'output_item_sku',
            'output_item_name', 'output_item_category',
            'produced_qty', 'stored_qty', 'direct_handoff_qty', 'pending_handoff_qty',
            'scrap_qty', 'status', 'runs',
        ]


class ProductionOrderSerializer(serializers.ModelSerializer):
    finished_item_sku = serializers.CharField(source='finished_item.sku', read_only=True)
    finished_item_name = serializers.CharField(source='finished_item.name', read_only=True)
    stages = ProductionStageSerializer(many=True, read_only=True)

    class Meta:
        model = ProductionOrder
        fields = [
            'id', 'order_number', 'finished_item', 'finished_item_sku', 'finished_item_name',
            'demand_type', 'demand_ref', 'planned_qty', 'completed_qty',
            'status', 'priority', 'due_date', 'notes', 'stages', 'created_at', 'updated_at',
        ]
