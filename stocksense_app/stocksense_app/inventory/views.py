from django.db.models import Q
from django.shortcuts import render
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    InventoryCategory,
    Item,
    SemiFinishedSkuMatrix,
    StockTransaction,
    UOMChoice,
    VerificationStatus,
)
from .serializers import (
    ItemSerializer,
    SemiFinishedSkuMatrixSerializer,
    StockMovementRequestSerializer,
    StockTransactionSerializer,
)
from .services import (
    StockOperationError,
    get_category_summary,
    record_stock_in,
    record_stock_out,
)


# ---------------------------------------------------------------------------
# DRF API Views (shared data contract for Member 1 & Member 3 integration)
# ---------------------------------------------------------------------------

class CategorySummaryAPIView(APIView):
    """Category-wise counts and UOM-separated stock totals."""

    def get(self, request):
        return Response(
            {
                "categories": get_category_summary(),
                "uom_choices": [{"code": c, "label": l} for c, l in UOMChoice.choices],
                "verification_statuses": [
                    {"code": c, "label": l} for c, l in VerificationStatus.choices
                ],
                "total_items": Item.objects.filter(is_active=True).count(),
            }
        )


class ItemListCreateAPIView(generics.ListCreateAPIView):
    """Search, filter, paginate, and register Item Master records."""

    serializer_class = ItemSerializer

    def get_queryset(self):
        qs = Item.objects.filter(is_active=True)
        params = self.request.query_params

        search = (params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(material_code__icontains=search)
                | Q(name__icontains=search)
                | Q(roller_sku__icontains=search)
                | Q(roller_family__icontains=search)
                | Q(bin_location__icontains=search)
            )

        for param, field in [
            ("category", "category"),
            ("sub_category", "sub_category"),
            ("uom", "uom"),
            ("verification_status", "verification_status"),
            ("roller_family", "roller_family"),
            ("semi_finished_stage", "semi_finished_stage"),
            ("rack", "rack"),
            ("shelf", "shelf"),
            ("bin_location", "bin_location"),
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

        ordering = params.get("ordering", "material_code")
        allowed_orders = {
            "material_code",
            "-material_code",
            "name",
            "-name",
            "current_stock_qty",
            "-current_stock_qty",
            "opening_stock_qty",
            "-opening_stock_qty",
            "updated_at",
            "-updated_at",
        }
        return qs.order_by(ordering if ordering in allowed_orders else "material_code")


class ItemDetailAPIView(generics.RetrieveUpdateAPIView):
    """Retrieve or edit Item Master metadata (stock balances change only via transactions)."""

    queryset = Item.objects.filter(is_active=True)
    serializer_class = ItemSerializer


class ItemTransactionsAPIView(generics.ListAPIView):
    """Movement history for a single item."""

    serializer_class = StockTransactionSerializer

    def get_queryset(self):
        return StockTransaction.objects.select_related("item").filter(item_id=self.kwargs["pk"])


class TransactionListAPIView(generics.ListAPIView):
    """Global stock movement history with filtering."""

    serializer_class = StockTransactionSerializer

    def get_queryset(self):
        qs = StockTransaction.objects.select_related("item").all()
        params = self.request.query_params

        txn_type = (params.get("transaction_type") or "").strip()
        if txn_type:
            qs = qs.filter(transaction_type=txn_type)

        category = (params.get("category") or "").strip()
        if category:
            qs = qs.filter(item__category=category)

        item_id = (params.get("item_id") or "").strip()
        if item_id.isdigit():
            qs = qs.filter(item_id=int(item_id))

        search = (params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(item__material_code__icontains=search)
                | Q(item__name__icontains=search)
                | Q(reference_no__icontains=search)
                | Q(notes__icontains=search)
            )

        return qs


class StockInAPIView(APIView):
    """POST endpoint to record a validated STOCK_IN movement."""

    def post(self, request):
        serializer = StockMovementRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            txn = record_stock_in(**serializer.validated_data)
        except StockOperationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StockTransactionSerializer(txn).data, status=status.HTTP_201_CREATED)


class StockOutAPIView(APIView):
    """POST endpoint to record a validated STOCK_OUT movement (prevents negative stock)."""

    def post(self, request):
        serializer = StockMovementRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            txn = record_stock_out(
                item_id=serializer.validated_data["item_id"],
                quantity=serializer.validated_data["quantity"],
                reference_no=serializer.validated_data["reference_no"],
                notes=serializer.validated_data["notes"],
                batch_number=serializer.validated_data["batch_number"],
                is_sample_data=serializer.validated_data["is_sample_data"],
                created_by=serializer.validated_data["created_by"],
            )
        except StockOperationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(StockTransactionSerializer(txn).data, status=status.HTTP_201_CREATED)


class FilterOptionsAPIView(APIView):
    """Return distinct dropdown filter options derived from live database items."""

    def get(self, request):
        qs = Item.objects.filter(is_active=True)
        return Response(
            {
                "categories": [{"code": c, "label": l} for c, l in InventoryCategory.choices],
                "sub_categories": sorted(
                    v for v in qs.values_list("sub_category", flat=True).distinct() if v
                ),
                "uoms": [{"code": c, "label": l} for c, l in UOMChoice.choices],
                "roller_families": sorted(
                    v for v in qs.values_list("roller_family", flat=True).distinct() if v
                ),
                "semi_finished_stages": sorted(
                    v for v in qs.values_list("semi_finished_stage", flat=True).distinct() if v
                ),
                "racks": sorted(v for v in qs.values_list("rack", flat=True).distinct() if v),
                "shelves": sorted(v for v in qs.values_list("shelf", flat=True).distinct() if v),
                "verification_statuses": [
                    {"code": c, "label": l} for c, l in VerificationStatus.choices
                ],
            }
        )


class SemiFinishedSkuMatrixAPIView(generics.ListAPIView):
    """60 roller SKUs mapped to their 3 semi-finished stage material codes."""

    queryset = SemiFinishedSkuMatrix.objects.all()
    serializer_class = SemiFinishedSkuMatrixSerializer
    pagination_class = None


# ---------------------------------------------------------------------------
# Standalone Member 2 HTML Views (Bootstrap 5)
# ---------------------------------------------------------------------------

def item_master_page(request):
    return render(request, "member2/item_master.html", {"active_nav": "item_master"})


def stock_transactions_page(request):
    return render(request, "member2/stock_transactions.html", {"active_nav": "transactions"})


def verification_queue_page(request):
    return render(request, "member2/verification_queue.html", {"active_nav": "verification"})
