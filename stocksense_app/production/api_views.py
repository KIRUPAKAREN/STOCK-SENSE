from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Item, StockMovement
from core.serializers import StockMovementSerializer
from production.models import ProductRoutingTemplate, ProductionOrder
from production.serializers import (
    ProductRoutingTemplateSerializer,
    ProductionOrderSerializer,
    StageRunSerializer,
)
from production.services import (
    ProductionError,
    cancel_production_order,
    create_production_order,
    record_stage_run,
)


class RoutingTemplateListAPIView(APIView):
    def get(self, request):
        qs = ProductRoutingTemplate.objects.select_related('finished_item').prefetch_related('stages__output_item')
        item_id = request.query_params.get('finished_item')
        if item_id:
            qs = qs.filter(finished_item_id=item_id)
        return Response(ProductRoutingTemplateSerializer(qs, many=True).data)


class ProductionOrderListCreateAPIView(APIView):
    def get(self, request):
        qs = ProductionOrder.objects.select_related('finished_item').prefetch_related(
            'stages__output_item', 'stages__runs__consumptions__item',
            'stages__runs__consumptions__source_location', 'stages__runs__dest_location',
        )
        st = request.query_params.get('status')
        if st and st != 'ALL':
            qs = qs.filter(status=st)
        return Response(ProductionOrderSerializer(qs, many=True).data)

    def post(self, request):
        fg = get_object_or_404(Item, pk=request.data.get('finished_item'))
        try:
            order = create_production_order(
                finished_item=fg,
                demand_type=request.data.get('demand_type') or 'CUSTOMER',
                demand_ref=request.data.get('demand_ref') or '',
                planned_qty=request.data.get('planned_qty'),
                stages=request.data.get('stages') or [],
                priority=request.data.get('priority') or 'NORMAL',
                due_date=request.data.get('due_date') or None,
                notes=request.data.get('notes') or '',
            )
        except (ProductionError, Exception) as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ProductionOrderSerializer(order).data, status=status.HTTP_201_CREATED)


class ProductionOrderDetailAPIView(APIView):
    def get(self, request, pk):
        order = get_object_or_404(
            ProductionOrder.objects.select_related('finished_item').prefetch_related(
                'stages__output_item', 'stages__runs__consumptions__item',
                'stages__runs__consumptions__source_location', 'stages__runs__dest_location',
            ),
            pk=pk,
        )
        movs = StockMovement.objects.filter(reference_id__startswith=order.order_number).select_related('item', 'from_location', 'to_location')
        return Response({
            'order': ProductionOrderSerializer(order).data,
            'movements': StockMovementSerializer(movs, many=True).data,
        })


class ProductionOrderCancelAPIView(APIView):
    def post(self, request, pk):
        order = get_object_or_404(ProductionOrder, pk=pk)
        try:
            order = cancel_production_order(order)
        except ProductionError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ProductionOrderSerializer(order).data)


class StageRunCreateAPIView(APIView):
    def post(self, request, pk, stage_number):
        order = get_object_or_404(ProductionOrder, pk=pk)
        try:
            run = record_stage_run(
                order=order,
                stage_number=stage_number,
                consumptions=request.data.get('consumptions') or [],
                output_qty=request.data.get('output_qty'),
                scrap_qty=request.data.get('scrap_qty') or 0,
                disposition=request.data.get('disposition') or 'STORE_INVENTORY',
                dest_location_id=request.data.get('dest_location') or None,
                notes=request.data.get('notes') or '',
            )
        except (ProductionError, Exception) as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StageRunSerializer(run).data, status=status.HTTP_201_CREATED)
