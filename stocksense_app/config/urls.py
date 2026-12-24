from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', RedirectView.as_view(url='/warehouse/', permanent=False)),

    # HTML module pages (separate per app)
    path('warehouse/', include('warehouse.urls')),
    path('production/', include('production.urls')),
    path('procurement/', include('procurement.urls')),
    path('ledger/', include('core.urls')),

    path('inventory/', include('inventory.page_urls')),
    path('opening-stock/', include('opening_stock.page_urls')),
    path('api/inventory/', include('inventory.urls')),
    path('api/opening-stock/', include('opening_stock.urls')),

    # REST APIs under /api/<app>/
    path('api/core/', include('core.api_urls')),
    path('api/warehouse/', include('warehouse.api_urls')),
    path('api/production/', include('production.api_urls')),
    path('api/procurement/', include('procurement.api_urls')),
]
