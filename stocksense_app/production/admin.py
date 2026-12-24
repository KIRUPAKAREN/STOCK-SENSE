from django.contrib import admin
from production.models import (
    ProductRoutingStage,
    ProductRoutingTemplate,
    ProductionOrder,
    ProductionStage,
    StageRun,
    StageRunConsumption,
)


class RoutingStageInline(admin.TabularInline):
    model = ProductRoutingStage
    extra = 0


@admin.register(ProductRoutingTemplate)
class ProductRoutingTemplateAdmin(admin.ModelAdmin):
    list_display = ('finished_item', 'note')
    inlines = [RoutingStageInline]


class ProdStageInline(admin.TabularInline):
    model = ProductionStage
    extra = 0


@admin.register(ProductionOrder)
class ProductionOrderAdmin(admin.ModelAdmin):
    list_display = ('order_number', 'finished_item', 'demand_type', 'demand_ref', 'planned_qty', 'completed_qty', 'status')
    list_filter = ('status', 'demand_type')
    inlines = [ProdStageInline]


class ConsumptionInline(admin.TabularInline):
    model = StageRunConsumption
    extra = 0


@admin.register(StageRun)
class StageRunAdmin(admin.ModelAdmin):
    list_display = ('run_code', 'stage', 'output_qty', 'scrap_qty', 'disposition', 'created_at')
    inlines = [ConsumptionInline]
