from django.db.models import Q, Sum
from django.shortcuts import get_object_or_404, render
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import (
    Item,
    MovementTypeChoices,
    SectionChoices,
    SemiFinishedSkuMatrix,
    StockMovement,
    StorageLocation,
    VerificationStatus,
)
from core.services.inventory import InventoryError, stock_in, stock_out

from .models import normalize_category
from .serializers import (
    ItemSerializer,
    SemiFinishedSkuMatrixSerializer,
    StockMovementLedgerSerializer,
    StockMovementRequestSerializer,
)
from .services import get_category_summary


class CategorySummaryAPIView(APIView):
    """Category-wise counts and UOM-separated stock totals from core.StockBalance."""

    def get(self, request):
        uoms = sorted(
            v for v in Item.objects.filter(is_active=True).values_list("uom", flat=True).distinct() if v
        )
        return Response(
            {
                "categories": get_category_summary(),
                "uom_choices": [{"code": u, "label": u} for u in uoms],
                "verification_statuses": [
                    {"code": c, "label": l} for c, l in VerificationStatus.choices
                ],
                "total_items": Item.objects.filter(is_active=True).count(),
            }
        )


class ItemListCreateAPIView(generics.ListCreateAPIView):
    """Search, filter, paginate, and register Item Master records in core.Item."""

    serializer_class = ItemSerializer

    def get_queryset(self):
        qs = Item.objects.filter(is_active=True).annotate(total_qty=Sum("balances__qty"))
        params = self.request.query_params

        search = (params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(sku__icontains=search)
                | Q(name__icontains=search)
                | Q(roller_sku__icontains=search)
                | Q(roller_family__icontains=search)
                | Q(balances__location__code__icontains=search)
            ).distinct()

        category = (params.get("category") or "").strip()
        if category:
            qs = qs.filter(category=normalize_category(category))

        for param, field in [
            ("sub_category", "sub_category"),
            ("uom", "uom"),
            ("verification_status", "verification_status"),
            ("roller_family", "roller_family"),
            ("semi_finished_stage", "semi_finished_stage"),
        ]:
            val = (params.get(param) or "").strip()
            if val:
                qs = qs.filter(**{field: val})

        requires_verification = params.get("requires_verification")
        if requires_verification in ("true", "1", "yes"):
            qs = qs.filter(
                verification_status__in=[
                    VerificationStatus.PENDING_VERIFICATION,
                    VerificationStatus.FLAGGED,
                ]
            )

        is_sample = params.get("is_sample_data")
        if is_sample in ("true", "1", "yes"):
            qs = qs.filter(is_sample_data=True)
        elif is_sample in ("false", "0", "no"):
            qs = qs.filter(is_sample_data=False)

        ordering = params.get("ordering", "sku")
        allowed_orders = {
            "sku",
            "-sku",
            "name",
            "-name",
            "updated_at",
            "-updated_at",
        }
        return qs.order_by(ordering if ordering in allowed_orders else "sku")


class ItemDetailAPIView(generics.RetrieveUpdateAPIView):
    """Retrieve or edit Item Master metadata (stock balances change only via core.services.inventory)."""

    queryset = Item.objects.filter(is_active=True).annotate(total_qty=Sum("balances__qty"))
    serializer_class = ItemSerializer


class ItemTransactionsAPIView(generics.ListAPIView):
    """Movement history for a single item from core.StockMovement."""

    serializer_class = StockMovementLedgerSerializer

    def get_queryset(self):
        return (
            StockMovement.objects.select_related("item", "from_location", "to_location")
            .filter(item_id=self.kwargs["pk"])
        )


class TransactionListAPIView(generics.ListAPIView):
    """Global stock movement history from core.StockMovement."""

    serializer_class = StockMovementLedgerSerializer

    def get_queryset(self):
        qs = StockMovement.objects.select_related("item", "from_location", "to_location").all()
        params = self.request.query_params

        txn_type = (params.get("movement_type") or params.get("transaction_type") or "").strip()
        if txn_type:
            qs = qs.filter(movement_type=txn_type)

        category = (params.get("category") or "").strip()
        if category:
            qs = qs.filter(item__category=normalize_category(category))

        item_id = (params.get("item_id") or "").strip()
        if item_id.isdigit():
            qs = qs.filter(item_id=int(item_id))

        search = (params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(movement_code__icontains=search)
                | Q(item__sku__icontains=search)
                | Q(item__name__icontains=search)
                | Q(reference_id__icontains=search)
                | Q(notes__icontains=search)
                | Q(from_location__code__icontains=search)
                | Q(to_location__code__icontains=search)
            )

        return qs


class StockInAPIView(APIView):
    """POST endpoint to record a validated STOCK_IN via core.services.inventory.stock_in."""

    def post(self, request):
        serializer = StockMovementRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        item = get_object_or_404(Item, pk=data["item_id"], is_active=True)
        location = get_object_or_404(StorageLocation, pk=data["location_id"])
        try:
            movement = stock_in(
                item=item,
                location=location,
                qty=data["quantity"],
                movement_type=MovementTypeChoices.STOCK_IN,
                reference_type="STOCK_IN",
                reference_id=data["reference_no"] or "MANUAL-STOCK-IN",
                notes=data["notes"],
                batch_ref=data["batch_ref"] or None,
                receipt_date=data["receipt_date"],
            )
        except InventoryError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StockMovementLedgerSerializer(movement).data, status=status.HTTP_201_CREATED)


class StockOutAPIView(APIView):
    """POST endpoint to record a validated STOCK_OUT via core.services.inventory.stock_out."""

    def post(self, request):
        serializer = StockMovementRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        item = get_object_or_404(Item, pk=data["item_id"], is_active=True)
        location = get_object_or_404(StorageLocation, pk=data["location_id"])
        try:
            movement = stock_out(
                item=item,
                location=location,
                qty=data["quantity"],
                movement_type=MovementTypeChoices.STOCK_OUT,
                reference_type="STOCK_OUT",
                reference_id=data["reference_no"] or "MANUAL-STOCK-OUT",
                notes=data["notes"],
                batch_ref=data["batch_ref"] or None,
                receipt_date=data["receipt_date"],
            )
        except InventoryError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StockMovementLedgerSerializer(movement).data, status=status.HTTP_201_CREATED)


class FilterOptionsAPIView(APIView):
    """Return distinct dropdown filter options derived from live database items."""

    def get(self, request):
        qs = Item.objects.filter(is_active=True)
        uoms = sorted(v for v in qs.values_list("uom", flat=True).distinct() if v)
        return Response(
            {
                "categories": [{"code": c, "label": l} for c, l in SectionChoices.choices],
                "sub_categories": sorted(
                    v for v in qs.values_list("sub_category", flat=True).distinct() if v
                ),
                "uoms": [{"code": u, "label": u} for u in uoms],
                "roller_families": sorted(
                    v for v in qs.values_list("roller_family", flat=True).distinct() if v
                ),
                "semi_finished_stages": sorted(
                    v for v in qs.values_list("semi_finished_stage", flat=True).distinct() if v
                ),
                "verification_statuses": [
                    {"code": c, "label": l} for c, l in VerificationStatus.choices
                ],
                "locations": [
                    {"id": loc.id, "code": loc.code, "section": loc.section, "capacity": float(loc.capacity)}
                    for loc in StorageLocation.objects.filter(is_active=True)
                ],
            }
        )


class SemiFinishedSkuMatrixAPIView(generics.ListAPIView):
    """60 roller SKUs mapped to their 3 semi-finished stage codes."""

    queryset = SemiFinishedSkuMatrix.objects.all()
    serializer_class = SemiFinishedSkuMatrixSerializer
    pagination_class = None


# ---------------------------------------------------------------------------
# Unified HTML Views (extending core/base.html sidebar layout)
# ---------------------------------------------------------------------------

def item_master_page(request):
    return render(request, "member2/item_master.html", {"active_nav": "item_master"})


def stock_transactions_page(request):
    return render(request, "member2/stock_transactions.html", {"active_nav": "transactions"})


def verification_queue_page(request):
    return render(request, "member2/verification_queue.html", {"active_nav": "verification"})
