from decimal import Decimal
from django.db.models import Max
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from procurement.models import GoodsReceipt, POStatusChoices, PurchaseOrder, Supplier
from procurement.serializers import GoodsReceiptSerializer, PurchaseOrderSerializer, SupplierSerializer
from procurement.services import (
    ProcurementError,
    cancel_purchase_order,
    create_purchase_order,
    issue_purchase_order,
    receive_goods,
)


class SupplierListCreateAPIView(APIView):
    def get(self, request):
        suppliers = Supplier.objects.all().prefetch_related('purchase_orders__lines')
        data = []
        for s in suppliers:
            pos = [p for p in s.purchase_orders.all()]
            pend = sum(
                (line.pending_qty for p in pos if p.status != POStatusChoices.CANCELLED for line in p.lines.all()),
                Decimal('0.0000'),
            )
            row = SupplierSerializer(s).data
            row['po_count'] = len(pos)
            row['pending_qty'] = str(pend)
            data.append(row)
        return Response(data)

    def post(self, request):
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'error': 'Supplier name is required.'}, status=status.HTTP_400_BAD_REQUEST)
        last_id = Supplier.objects.aggregate(max_id=Max('id'))['max_id'] or 0
        code = f'SUP-SAMPLE-{last_id + 1:02d}'
        while Supplier.objects.filter(code=code).exists():
            last_id += 1
            code = f'SUP-SAMPLE-{last_id + 1:02d}'
        sup = Supplier.objects.create(
            code=code,
            name=name,
            category=(request.data.get('category') or 'Raw Materials').strip(),
            contact_name=(request.data.get('contact_name') or '').strip(),
            email=(request.data.get('email') or '').strip(),
            phone=(request.data.get('phone') or '').strip(),
            lead_time_days=max(0, int(request.data.get('lead_time_days') or 0)),
            is_sample_data=bool(request.data.get('is_sample_data', True)),
        )
        out = SupplierSerializer(sup).data
        out['po_count'] = 0
        out['pending_qty'] = '0.0000'
        return Response(out, status=status.HTTP_201_CREATED)


class PurchaseOrderListCreateAPIView(APIView):
    def get(self, request):
        qs = PurchaseOrder.objects.select_related('supplier').prefetch_related('lines__item')
        st = request.query_params.get('status')
        if st and st != 'ALL':
            qs = qs.filter(status=st)
        return Response(PurchaseOrderSerializer(qs, many=True).data)

    def post(self, request):
        supplier = get_object_or_404(Supplier, pk=request.data.get('supplier'))
        try:
            po = create_purchase_order(
                supplier=supplier,
                lines=request.data.get('lines') or [],
                expected_date=request.data.get('expected_date') or None,
                initial_status=request.data.get('initial_status') or POStatusChoices.ORDERED,
                notes=request.data.get('notes') or '',
            )
        except (ProcurementError, Exception) as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseOrderSerializer(po).data, status=status.HTTP_201_CREATED)


class PurchaseOrderDetailAPIView(APIView):
    def get(self, request, pk):
        po = get_object_or_404(PurchaseOrder.objects.select_related('supplier').prefetch_related('lines__item'), pk=pk)
        return Response(PurchaseOrderSerializer(po).data)


class PurchaseOrderIssueAPIView(APIView):
    def post(self, request, pk):
        po = get_object_or_404(PurchaseOrder, pk=pk)
        try:
            po = issue_purchase_order(po)
        except ProcurementError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseOrderSerializer(po).data)


class PurchaseOrderCancelAPIView(APIView):
    def post(self, request, pk):
        po = get_object_or_404(PurchaseOrder, pk=pk)
        try:
            po = cancel_purchase_order(po)
        except ProcurementError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(PurchaseOrderSerializer(po).data)


class GoodsReceiptListCreateAPIView(APIView):
    def get(self, request):
        qs = GoodsReceipt.objects.select_related('purchase_order', 'supplier').prefetch_related('lines__item', 'lines__destination_location')
        return Response(GoodsReceiptSerializer(qs, many=True).data)

    def post(self, request):
        po = get_object_or_404(PurchaseOrder, pk=request.data.get('purchase_order'))
        try:
            grn = receive_goods(
                po=po,
                lines=request.data.get('lines') or [],
                delivery_ref=request.data.get('delivery_ref') or '',
                notes=request.data.get('notes') or '',
            )
        except (ProcurementError, Exception) as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(GoodsReceiptSerializer(grn).data, status=status.HTTP_201_CREATED)
