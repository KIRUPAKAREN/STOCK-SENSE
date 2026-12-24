"""Root URL configuration for Member 2 (Opening Stock & Inventory Management)."""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.shortcuts import redirect
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", lambda request: redirect("opening_stock_page"), name="home"),
    # Member 2 REST APIs
    path("api/inventory/", include("inventory.urls")),
    path("api/opening-stock/", include("opening_stock.urls")),
    # Member 2 Standalone UI Pages (for POC testing before Member 1 shell integration)
    path("inventory/", include("inventory.page_urls")),
    path("opening-stock/", include("opening_stock.page_urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
