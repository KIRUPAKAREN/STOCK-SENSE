from django.urls import path

from .views import opening_stock_page

urlpatterns = [
    path("", opening_stock_page, name="opening_stock_page"),
]
