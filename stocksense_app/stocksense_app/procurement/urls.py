from django.urls import path
from procurement import views

app_name = 'procurement'

urlpatterns = [
    path('', views.procurement_page, name='procurement_page'),
]
