from collections import defaultdict
from decimal import Decimal
from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    Item,
    MovementTypeChoices,
    SectionChoices,
    StockBalance,
    StockMovement,
    StorageLocation,
)
from core.serializers import (
    StockBalanceSerializer,
    StockMovementSerializer,
    StorageLocationSerializer,
)
from core.services.inventory import InventoryError, transfer_stock
from warehouse.serializers import LocationCreateSerializer, TransferCreateSerializer


class LocationListCreateAPIView(APIView):
    """GET list of storage locations (with live occupancy); POST create new bin."""

    def get(self, request):
        qs = StorageLocation.objects.annotate(occupied_qty=Sum('balances__qty'))
        section = request.query_params.get('section', '').strip()
        if section and section != 'ALL':
            qs = qs.filter(section=section)
        active_only = request.query_params.get('active_only', '1')
        if active_only in ('1', 'true'):
            qs = qs.filter(is_active=True)
        search = request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(code__icontains=search)
                | Q(rack__icontains=search)
                | Q(shelf__icontains=search)
                | Q(bin__icontains=search)
                | Q(zone_label__icontains=search)
                | Q(balances__item__sku__icontains=search)
                | Q(balances__item__name__icontains=search)
            ).distinct()

        # Pre-load contents per location for table display
        locs = list(qs.order_by('section', 'rack', 'shelf', 'bin'))
        loc_ids = [loc.id for loc in locs]
        balances_by_loc = defaultdict(list)
        for bal in StockBalance.objects.filter(location_id__in=loc_ids, qty__gt=0).select_related('item'):
            balances_by_loc[bal.location_id].append({
                'item_id': bal.item_id,
                'sku': bal.item.sku,
                'name': bal.item.name,
                'uom': bal.item.uom,
                'category': bal.item.category,
                'qty': str(bal.qty),
            })

        data = []
        for loc in locs:
            occ = loc.occupied_qty if loc.occupied_qty is not None else Decimal('0.0000')
            util = float(min(100, round((occ / loc.capacity) * 100, 1))) if loc.capacity > 0 else 0.0
            row = StorageLocationSerializer(loc).data
            row['occupied_qty'] = str(occ)
            row['utilization_pct'] = util
            row['contents'] = balances_by_loc[loc.id]
            data.append(row)
        return Response(data)

    def post(self, request):
        serializer = LocationCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({'error': self._first_error(serializer.errors), 'details': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
        loc = serializer.save(warehouse_code=request.data.get('warehouse_code') or 'WH-MAIN')
        out = StorageLocationSerializer(loc).data
        out['occupied_qty'] = '0.0000'
        out['utilization_pct'] = 0.0
        out['contents'] = []
        return Response(out, status=status.HTTP_201_CREATED)

    @staticmethod
    def _first_error(errors):
        for field, msgs in errors.items():
            msg = msgs[0] if isinstance(msgs, list) and msgs else msgs
            return f'{field}: {msg}'
        return 'Validation failed.'


class LocationDetailAPIView(APIView):
    """Bin inspection details: metadata, balances, and recent bin movements."""

    def get(self, request, pk):
        loc = get_object_or_404(StorageLocation, pk=pk)
        balances = StockBalance.objects.filter(location=loc, qty__gt=0).select_related('item')
        occ = balances.aggregate(total=Sum('qty'))['total'] or Decimal('0.0000')
        util = float(min(100, round((occ / loc.capacity) * 100, 1))) if loc.capacity > 0 else 0.0
        recent_movs = StockMovement.objects.filter(
            Q(from_location=loc) | Q(to_location=loc)
        ).select_related('item', 'from_location', 'to_location')[:15]

        return Response({
            'location': {
                **StorageLocationSerializer(loc).data,
                'occupied_qty': str(occ),
                'utilization_pct': util,
            },
            'balances': StockBalanceSerializer(balances, many=True).data,
            'movements': StockMovementSerializer(recent_movs, many=True).data,
        })


class FloorMapAPIView(APIView):
    """Hierarchical view: Section -> Rack -> Shelf -> Bin with live balances."""

    def get(self, request):
        section_filter = request.query_params.get('section', 'ALL').strip()
        search = request.query_params.get('search', '').strip().lower()

        loc_qs = StorageLocation.objects.filter(is_active=True).order_by('section', 'rack', 'shelf', 'bin')
        if section_filter and section_filter != 'ALL':
            loc_qs = loc_qs.filter(section=section_filter)

        locs = list(loc_qs)
        loc_ids = [loc.id for loc in locs]
        bal_map = defaultdict(list)
        for bal in StockBalance.objects.filter(location_id__in=loc_ids, qty__gt=0).select_related('item'):
            bal_map[bal.location_id].append({
                'item_id': bal.item_id,
                'sku': bal.item.sku,
                'name': bal.item.name,
                'uom': bal.item.uom,
                'qty': str(bal.qty),
            })

        sections_tree = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
        for loc in locs:
            contents = bal_map[loc.id]
            if search:
                hay = ' '.join([
                    loc.code, loc.rack, loc.shelf, loc.bin, loc.zone_label,
                    *[f"{c['sku']} {c['name']}" for c in contents],
                ]).lower()
                if search not in hay:
                    continue
            total_qty = sum((Decimal(c['qty']) for c in contents), Decimal('0.0000'))
            util = float(min(100, round((total_qty / loc.capacity) * 100, 1))) if loc.capacity > 0 else 0.0
            sections_tree[loc.section][loc.rack][loc.shelf].append({
                'id': loc.id,
                'code': loc.code,
                'rack': loc.rack,
                'shelf': loc.shelf,
                'bin': loc.bin,
                'zone_label': loc.zone_label,
                'capacity': str(loc.capacity),
                'occupied_qty': str(total_qty),
                'utilization_pct': util,
                'contents': contents,
            })

        sec_labels = dict(SectionChoices.choices)
        sec_codes = {
            SectionChoices.RAW: 'SEC-RM',
            SectionChoices.TRADING: 'SEC-TG',
            SectionChoices.SEMI: 'SEC-SF',
            SectionChoices.FINISHED: 'SEC-FG',
        }
        output = []
        for sec_id, _ in SectionChoices.choices:
            if sec_id not in sections_tree:
                continue
            racks = []
            for rack_name in sorted(sections_tree[sec_id].keys()):
                shelves = []
                for shelf_name in sorted(sections_tree[sec_id][rack_name].keys()):
                    shelves.append({
                        'shelf': shelf_name,
                        'bins': sections_tree[sec_id][rack_name][shelf_name],
                    })
                racks.append({'rack': rack_name, 'shelves': shelves})
            output.append({
                'id': sec_id,
                'code': sec_codes[sec_id],
                'name': sec_labels[sec_id],
                'racks': racks,
            })
        return Response(output)


class BalanceListAPIView(APIView):
    """Item-wise stock balances across locations."""

    def get(self, request):
        qs = StockBalance.objects.filter(qty__gt=0).select_related('item', 'location')
        section = request.query_params.get('section', '').strip()
        if section and section != 'ALL':
            qs = qs.filter(item__category=section)
        item_id = request.query_params.get('item')
        if item_id:
            qs = qs.filter(item_id=item_id)
        search = request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(item__sku__icontains=search)
                | Q(item__name__icontains=search)
                | Q(location__code__icontains=search)
            )
        return Response(StockBalanceSerializer(qs.order_by('item__sku', 'location__code'), many=True).data)


class TransferListCreateAPIView(APIView):
    """GET transfer history; POST execute validated atomic transfer via core.services.inventory."""

    def get(self, request):
        qs = StockMovement.objects.filter(
            movement_type=MovementTypeChoices.TRANSFER
        ).select_related('item', 'from_location', 'to_location')[:150]
        return Response(StockMovementSerializer(qs, many=True).data)

    def post(self, request):
        serializer = TransferCreateSerializer(data=request.data)
        if not serializer.is_valid():
            msg = next(iter(serializer.errors.values()))[0]
            return Response({'error': str(msg), 'details': serializer.errors}, status=status.HTTP_400_BAD_REQUEST)

        v = serializer.validated_data
        item = get_object_or_404(Item, pk=v['item'])
        src = get_object_or_404(StorageLocation, pk=v['source_location'])
        dst = get_object_or_404(StorageLocation, pk=v['dest_location'])

        try:
            mov = transfer_stock(
                item=item,
                source_location=src,
                dest_location=dst,
                qty=v['qty'],
                batch_ref=v.get('batch_ref') or None,
                notes=v.get('notes', ''),
            )
        except InventoryError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(StockMovementSerializer(mov).data, status=status.HTTP_201_CREATED)
