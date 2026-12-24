from django.urls import path
from production import api_views

app_name = 'production_api'

urlpatterns = [
    path('templates/', api_views.RoutingTemplateListAPIView.as_view(), name='template_list'),
    path('orders/', api_views.ProductionOrderListCreateAPIView.as_view(), name='order_list_create'),
    path('orders/<int:pk>/', api_views.ProductionOrderDetailAPIView.as_view(), name='order_detail'),
    path('orders/<int:pk>/cancel/', api_views.ProductionOrderCancelAPIView.as_view(), name='order_cancel'),
    path('orders/<int:pk>/stages/<int:stage_number>/runs/', api_views.StageRunCreateAPIView.as_view(), name='stage_run_create'),
]
