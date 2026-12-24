from django.urls import path
from warehouse import views

app_name = 'warehouse'

urlpatterns = [
    path('', views.warehouse_page, name='warehouse_page'),
    path('transfers/', views.transfer_page, name='transfer_page'),
]
