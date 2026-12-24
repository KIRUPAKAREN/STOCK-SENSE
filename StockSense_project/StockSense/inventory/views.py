import json
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Sum
from django.shortcuts import render
from rest_framework import generics,serializers
from rest_framework.permissions import BasePermission,IsAuthenticated,SAFE_METHODS
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import Item,Movement,Store
from .serializers import ItemSerializer,MovementSerializer

def role_of(u):
    if u.is_superuser: return 'Admin'
    g=u.groups.first()
    return g.name if g else 'Viewer'

@login_required
def home(request):
    return render(request,'inventory/app.html',{'role':role_of(request.user)})

class CanWrite(BasePermission):
    def has_permission(self,request,view):
        return request.method in SAFE_METHODS or role_of(request.user) in view.writers

class Items(generics.ListCreateAPIView):
    queryset=Item.objects.order_by('code'); serializer_class=ItemSerializer
    permission_classes=[IsAuthenticated,CanWrite]; writers=['Admin','Store keeper']

class Movements(generics.ListCreateAPIView):
    queryset=Movement.objects.select_related('item').order_by('-id'); serializer_class=MovementSerializer
    permission_classes=[IsAuthenticated,CanWrite]; writers=['Admin','Store keeper','Production lead']

    @transaction.atomic
    def perform_create(self,ser):
        d=ser.validated_data
        item=Item.objects.select_for_update().get(pk=d['item'].pk)
        qty,kind,note=d['qty'],d['type'],d.get('note','')
        balance=item.open+(item.moves.aggregate(t=Sum('qty'))['t'] or 0)
        if qty<=0: raise serializers.ValidationError({'qty':'Enter a quantity above 0.'})
        if kind=='Stock out' and qty>balance: raise serializers.ValidationError({'qty':'Not enough stock.'})
        if kind=='Transfer':
            to=note.split(' to ')[-1].strip()[:40]
            if not to or '<' in to: raise serializers.ValidationError({'note':'Enter a valid location.'})
            item.loc=to; item.save()
        ser.save(user=self.request.user,qty=-qty if kind=='Stock out' else 0 if kind=='Transfer' else qty)

class State(APIView):
    def get(self,request):
        row=Store.objects.filter(pk=1).first()
        return Response(row.data if row else {})
    def put(self,request):
        if role_of(request.user)=='Viewer': return Response({'detail':'Read-only account.'},status=403)
        if not isinstance(request.data,dict) or '<' in json.dumps(request.data):
            return Response({'detail':'Invalid data.'},status=400)
        Store.objects.update_or_create(pk=1,defaults={'data':request.data})
        return Response(request.data)
