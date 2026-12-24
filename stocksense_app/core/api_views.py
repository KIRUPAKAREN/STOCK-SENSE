import csv
from decimal import Decimal
from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    Item,
    MonthlyTransactionHistory,
    SectionChoices,
    StockBalance,
    StockMovement,
    StorageLocation,
)
from core.serializers import ItemSerializer, StockMovementSerializer


SECTION_META = {
    SectionChoices.RAW: {
        'code': 'SEC-RM',
        'name': 'Raw Materials',
        'description': 'Raw materials and packaging components consumed during production stages.',
    },
    SectionChoices.TRADING: {
        'code': 'SEC-TG',
        'name': 'Trading Goods',
        'description': 'Bought-out resale accessories stocked for direct dispatch.',
    },
    SectionChoices.SEMI: {
        'code': 'SEC-SF',
        'name': 'Semi-Finished Goods',
        'description': 'Tracked stage outputs (Wound Sleeve, Bearing-Fitted Sleeve, Handle Assembly).',
    },
    SectionChoices.FINISHED: {
        'code': 'SEC-FG',
        'name': 'Finished Goods',
        'description': 'Completed roller SKUs ready for dispatch.',
    },
}


class ItemListAPIView(APIView):
    """Read-only item lookup for dropdowns (Item Management UI is owned by teammate)."""

    def get(self, request):
        qs = Item.objects.filter(is_active=True).annotate(
            total_qty=Sum('balances__qty')
        )
        category = request.query_params.get('category')
        if category:
            qs = qs.filter(category=category)
        sub_category = request.query_params.get('sub_category')
        if sub_category:
            qs = qs.filter(sub_category__iexact=sub_category)
        search = request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(Q(sku__icontains=search) | Q(name__icontains=search) | Q(roller_sku__icontains=search))
        limit = request.query_params.get('limit')
        if limit and limit.isdigit():
            qs = qs[:int(limit)]
        data = ItemSerializer(qs, many=True).data
        for row in data:
            if row['total_qty'] is None:
                row['total_qty'] = '0.0000'
        return Response(data)


class SectionSummaryAPIView(APIView):
    """Summary of the 4 logical sections inside WH-MAIN."""

    def get(self, request):
        results = []
        for sec_id, label in SectionChoices.choices:
            meta = SECTION_META[sec_id]
            locs = StorageLocation.objects.filter(section=sec_id, is_active=True)
            loc_count = locs.count()
            total_cap = locs.aggregate(total=Sum('capacity'))['total'] or Decimal('0.0000')
            bal_qs = StockBalance.objects.filter(location__section=sec_id, qty__gt=0)
            total_units = bal_qs.aggregate(total=Sum('qty'))['total'] or Decimal('0.0000')
            occupied_bins = bal_qs.values('location_id').distinct().count()
            sku_count = bal_qs.values('item_id').distinct().count()
            util_pct = float(min(100, round((total_units / total_cap) * 100, 1))) if total_cap > 0 else 0.0
            results.append({
                'id': sec_id,
                'code': meta['code'],
                'name': label,
                'description': meta['description'],
                'location_count': loc_count,
                'occupied_bins': occupied_bins,
                'sku_count': sku_count,
                'total_units': str(total_units),
                'total_capacity': str(total_cap),
                'utilization_pct': util_pct,
            })
        return Response(results)


def _filtered_movements(request):
    qs = StockMovement.objects.select_related('item', 'from_location', 'to_location')
    mtype = request.query_params.get('type', '').strip()
    if mtype == 'STORAGE_ONLY':
        qs = qs.filter(storage_event=True)
    elif mtype and mtype != 'ALL':
        qs = qs.filter(movement_type=mtype)

    storage_event = request.query_params.get('storage_event')
    if storage_event in ('true', '1'):
        qs = qs.filter(storage_event=True)
    elif storage_event in ('false', '0'):
        qs = qs.filter(storage_event=False)

    item_id = request.query_params.get('item')
    if item_id:
        qs = qs.filter(item_id=item_id)

    loc_id = request.query_params.get('location')
    if loc_id:
        qs = qs.filter(Q(from_location_id=loc_id) | Q(to_location_id=loc_id))

    search = request.query_params.get('search', '').strip()
    if search:
        qs = qs.filter(
            Q(movement_code__icontains=search)
            | Q(item__sku__icontains=search)
            | Q(item__name__icontains=search)
            | Q(reference_id__icontains=search)
            | Q(notes__icontains=search)
            | Q(from_location__code__icontains=search)
            | Q(to_location__code__icontains=search)
            | Q(from_stage__icontains=search)
            | Q(to_stage__icontains=search)
        )
    return qs


class MovementListAPIView(APIView):
    def get(self, request):
        qs = _filtered_movements(request)
        limit = request.query_params.get('limit', '200')
        if limit.isdigit():
            qs = qs[:min(int(limit), 1000)]
        return Response(StockMovementSerializer(qs, many=True).data)


class MovementExportCSVAPIView(APIView):
    def get(self, request):
        qs = _filtered_movements(request)
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="stocksense-movement-ledger.csv"'
        writer = csv.writer(response)
        writer.writerow([
            'MovementCode', 'Type', 'StorageEvent', 'SKU', 'ItemName', 'Qty', 'UOM',
            'FromLocation', 'ToLocation', 'FromStage', 'ToStage', 'BatchRef',
            'ReferenceType', 'ReferenceID', 'Notes', 'CreatedAt',
        ])
        for m in qs.iterator():
            writer.writerow([
                m.movement_code,
                m.movement_type,
                m.storage_event,
                m.item.sku,
                m.item.name,
                m.qty,
                m.item.uom,
                m.from_location.code if m.from_location else '',
                m.to_location.code if m.to_location else '',
                m.from_stage,
                m.to_stage,
                m.batch_ref or '',
                m.reference_type,
                m.reference_id,
                m.notes,
                m.created_at.isoformat(),
            ])
        return response


class MonthlyHistoryAPIView(APIView):
    """Read-only endpoint exposing imported Jan-26..Nov-26 monthly snapshots and anomaly flags."""

    def get(self, request):
        qs = MonthlyTransactionHistory.objects.select_related('item')
        sku = request.query_params.get('sku', '').strip()
        if sku:
            qs = qs.filter(item__sku__iexact=sku)
        anomalies_only = request.query_params.get('anomalies') in ('1', 'true')
        if anomalies_only:
            qs = qs.filter(has_anomaly=True)
        qs = qs[:300]
        return Response([
            {
                'sku': h.item.sku,
                'name': h.item.name,
                'month': h.month_label,
                'opening_qty': str(h.opening_qty),
                'inward_qty': str(h.inward_qty),
                'outward_qty': str(h.outward_qty),
                'closing_qty': str(h.closing_qty),
                'has_anomaly': h.has_anomaly,
                'anomaly_note': h.anomaly_note,
            }
            for h in qs
        ], status=status.HTTP_200_OK)
