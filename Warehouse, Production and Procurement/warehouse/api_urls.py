from django.urls import path
from warehouse import api_views

app_name = 'warehouse_api'

urlpatterns = [
    path('locations/', api_views.LocationListCreateAPIView.as_view(), name='location_list_create'),
    path('locations/<int:pk>/', api_views.LocationDetailAPIView.as_view(), name='location_detail'),
    path('floor-map/', api_views.FloorMapAPIView.as_view(), name='floor_map'),
    path('balances/', api_views.BalanceListAPIView.as_view(), name='balance_list'),
    path('transfers/', api_views.TransferListCreateAPIView.as_view(), name='transfer_list_create'),
]
