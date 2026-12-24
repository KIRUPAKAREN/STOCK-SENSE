from django.urls import path
from core import api_views

app_name = 'core_api'

urlpatterns = [
    path('items/', api_views.ItemListAPIView.as_view(), name='item_list'),
    path('sections/', api_views.SectionSummaryAPIView.as_view(), name='section_summary'),
    path('movements/', api_views.MovementListAPIView.as_view(), name='movement_list'),
    path('movements/export/', api_views.MovementExportCSVAPIView.as_view(), name='movement_export'),
    path('monthly-history/', api_views.MonthlyHistoryAPIView.as_view(), name='monthly_history'),
]
