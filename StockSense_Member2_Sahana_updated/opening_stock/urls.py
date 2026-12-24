from django.urls import path

from .views import (
    ImportBatchCancelAPIView,
    ImportBatchCommitAPIView,
    ImportBatchDetailAPIView,
    ImportBatchListAPIView,
    ImportPreviewAPIView,
    VerificationQueueAPIView,
)

urlpatterns = [
    path("batches/", ImportBatchListAPIView.as_view(), name="api_opening_stock_batches"),
    path("preview/", ImportPreviewAPIView.as_view(), name="api_opening_stock_preview"),
    path("batches/<int:pk>/", ImportBatchDetailAPIView.as_view(), name="api_opening_stock_detail"),
    path(
        "batches/<int:pk>/commit/",
        ImportBatchCommitAPIView.as_view(),
        name="api_opening_stock_commit",
    ),
    path(
        "batches/<int:pk>/cancel/",
        ImportBatchCancelAPIView.as_view(),
        name="api_opening_stock_cancel",
    ),
    path(
        "verification-queue/",
        VerificationQueueAPIView.as_view(),
        name="api_opening_stock_verification_queue",
    ),
]
