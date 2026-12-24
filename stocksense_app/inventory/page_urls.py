from django.urls import path

from .views import item_master_page, stock_transactions_page, verification_queue_page

urlpatterns = [
    path("", item_master_page, name="item_master_page"),
    path("transactions/", stock_transactions_page, name="stock_transactions_page"),
    path("verification/", verification_queue_page, name="verification_queue_page"),
]
