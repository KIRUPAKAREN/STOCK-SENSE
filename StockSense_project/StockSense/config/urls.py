from django.urls import path
from django.contrib.auth import views as auth
from inventory import views as v
urlpatterns=[path('',v.home,name='home'),
 path('login/',auth.LoginView.as_view(template_name='inventory/login.html'),name='login'),
 path('logout/',auth.LogoutView.as_view(),name='logout'),
 path('api/items/',v.Items.as_view()),path('api/movements/',v.Movements.as_view()),path('api/state/',v.State.as_view())]
