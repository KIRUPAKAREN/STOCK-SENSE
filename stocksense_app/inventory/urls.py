from django.urls import path

from .views import (
    CategorySummaryAPIView,
    FilterOptionsAPIView,
    ItemDetailAPIView,
    ItemListCreateAPIView,
    ItemTransactionsAPIView,
    SemiFinishedSkuMatrixAPIView,
    StockInAPIView,
    StockOutAPIView,
    TransactionListAPIView,
)

urlpatterns = [
    path("categories/", CategorySummaryAPIView.as_view(), name="api_inventory_categories"),
    path("filter-options/", FilterOptionsAPIView.as_view(), name="api_inventory_filter_options"),
    path("items/", ItemListCreateAPIView.as_view(), name="api_inventory_items"),
    path("items/<int:pk>/", ItemDetailAPIView.as_view(), name="api_inventory_item_detail"),
    path(
        "items/<int:pk>/transactions/",
        ItemTransactionsAPIView.as_view(),
        name="api_inventory_item_transactions",
    ),
    path("transactions/", TransactionListAPIView.as_view(), name="api_inventory_transactions"),
    path("transactions/stock-in/", StockInAPIView.as_view(), name="api_inventory_stock_in"),
    path("transactions/stock-out/", StockOutAPIView.as_view(), name="api_inventory_stock_out"),
    path("sku-matrix/", SemiFinishedSkuMatrixAPIView.as_view(), name="api_inventory_sku_matrix"),
]
