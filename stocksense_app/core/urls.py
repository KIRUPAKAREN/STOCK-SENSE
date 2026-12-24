from django.urls import path
from core import views

app_name = 'core'

urlpatterns = [
    path('', views.ledger_page, name='ledger_page'),
]
