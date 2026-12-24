from django.db.models import Sum
from django.shortcuts import get_object_or_404, render
from rest_framework import generics, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Item, VerificationStatus
from inventory.serializers import ItemSerializer

from .models import ImportBatchStatus, ImportRowAction, OpeningStockImportBatch
from .serializers import OpeningStockImportBatchSerializer, OpeningStockImportRowSerializer
from .services import ImportValidationError, commit_import_batch, create_import_preview


class ImportBatchListAPIView(generics.ListAPIView):
    """List opening-stock import preview & commit history."""

    queryset = OpeningStockImportBatch.objects.all()
    serializer_class = OpeningStockImportBatchSerializer


class ImportPreviewAPIView(APIView):
    """Upload a CSV/XLSX dataset and return a preview & validation summary without mutating stock."""

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get("file")
        if not upload:
            return Response(
                {"detail": "Please upload a .csv or .xlsx file using field name 'file'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        is_sample = str(request.data.get("is_sample_data", "false")).lower() in ("true", "1", "yes")
        created_by = (request.data.get("created_by") or "POC User").strip()

        try:
            batch = create_import_preview(
                upload,
                file_name=upload.name,
                is_sample_data=is_sample,
                created_by=created_by,
            )
        except ImportValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"detail": f"Could not parse file: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            OpeningStockImportBatchSerializer(batch).data,
            status=status.HTTP_201_CREATED,
        )


class ImportBatchDetailAPIView(APIView):
    """Inspect a staged import batch and its filtered preview rows."""

    def get(self, request, pk):
        batch = get_object_or_404(OpeningStockImportBatch, pk=pk)
        rows = batch.rows.all()

        action_filter = (request.query_params.get("action") or "").strip()
        if action_filter in dict(ImportRowAction.choices):
            rows = rows.filter(action=action_filter)

        warnings_only = request.query_params.get("warnings_only")
        if warnings_only in ("true", "1", "yes"):
            rows = [r for r in rows if r.warnings]
            return Response(
                {
                    "batch": OpeningStockImportBatchSerializer(batch).data,
                    "rows": OpeningStockImportRowSerializer(rows[:200], many=True).data,
                    "total_filtered_rows": len(rows),
                }
            )

        search = (request.query_params.get("search") or "").strip()
        if search:
            rows = rows.filter(material_code__icontains=search) | rows.filter(
                material_name__icontains=search
            )

        total_filtered = rows.count()
        return Response(
            {
                "batch": OpeningStockImportBatchSerializer(batch).data,
                "rows": OpeningStockImportRowSerializer(rows[:200], many=True).data,
                "total_filtered_rows": total_filtered,
            }
        )


class ImportBatchCommitAPIView(APIView):
    """Commit a PREVIEWED opening-stock batch idempotently (no double-counting)."""

    def post(self, request, pk):
        allow_partial = bool(request.data.get("allow_partial", False))
        try:
            result = commit_import_batch(pk, allow_partial=allow_partial)
        except OpeningStockImportBatch.DoesNotExist:
            return Response({"detail": "Import batch not found."}, status=status.HTTP_404_NOT_FOUND)
        except ImportValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        batch = OpeningStockImportBatch.objects.get(pk=pk)
        return Response(
            {
                "batch": OpeningStockImportBatchSerializer(batch).data,
                "result": result,
            }
        )


class ImportBatchCancelAPIView(APIView):
    """Cancel a PREVIEWED batch without modifying inventory."""

    def post(self, request, pk):
        batch = get_object_or_404(OpeningStockImportBatch, pk=pk)
        if batch.status == ImportBatchStatus.IMPORTED:
            return Response(
                {"detail": "Cannot cancel a batch that has already been imported."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        batch.status = ImportBatchStatus.CANCELLED
        batch.save(update_fields=["status"])
        return Response(OpeningStockImportBatchSerializer(batch).data)


class VerificationQueueAPIView(APIView):
    """List items requiring verification (FLAGGED or PENDING_VERIFICATION)."""

    def get(self, request):
        status_filter = (request.query_params.get("status") or "").strip()
        qs = Item.objects.filter(is_active=True).annotate(total_qty=Sum("balances__qty"))
        if status_filter in (
            VerificationStatus.FLAGGED,
            VerificationStatus.PENDING_VERIFICATION,
        ):
            qs = qs.filter(verification_status=status_filter)
        else:
            qs = qs.filter(
                verification_status__in=[
                    VerificationStatus.FLAGGED,
                    VerificationStatus.PENDING_VERIFICATION,
                ]
            )

        counts = {
            "flagged": Item.objects.filter(
                is_active=True, verification_status=VerificationStatus.FLAGGED
            ).count(),
            "pending_verification": Item.objects.filter(
                is_active=True, verification_status=VerificationStatus.PENDING_VERIFICATION
            ).count(),
            "verified": Item.objects.filter(
                is_active=True, verification_status=VerificationStatus.VERIFIED
            ).count(),
        }

        return Response(
            {
                "counts": counts,
                "items": ItemSerializer(qs[:400], many=True).data,
                "total_matching": qs.count(),
            }
        )


# ---------------------------------------------------------------------------
# Standalone Member 2 HTML View (Bootstrap 5)
# ---------------------------------------------------------------------------

def opening_stock_page(request):
    return render(request, "member2/opening_stock.html", {"active_nav": "opening_stock"})
