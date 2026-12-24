from django.urls import path
from procurement import api_views

app_name = 'procurement_api'

urlpatterns = [
    path('suppliers/', api_views.SupplierListCreateAPIView.as_view(), name='supplier_list_create'),
    path('purchase-orders/', api_views.PurchaseOrderListCreateAPIView.as_view(), name='po_list_create'),
    path('purchase-orders/<int:pk>/', api_views.PurchaseOrderDetailAPIView.as_view(), name='po_detail'),
    path('purchase-orders/<int:pk>/issue/', api_views.PurchaseOrderIssueAPIView.as_view(), name='po_issue'),
    path('purchase-orders/<int:pk>/cancel/', api_views.PurchaseOrderCancelAPIView.as_view(), name='po_cancel'),
    path('goods-receipts/', api_views.GoodsReceiptListCreateAPIView.as_view(), name='grn_list_create'),
]
