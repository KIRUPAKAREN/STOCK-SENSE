from rest_framework import serializers as s
from .models import Item,Movement
class ItemSerializer(s.ModelSerializer):
    class Meta:
        model=Item; fields=['code','name','sec','loc','open','min']; read_only_fields=['open']
class MovementSerializer(s.ModelSerializer):
    code=s.SlugRelatedField(source='item',slug_field='code',queryset=Item.objects.all())
    type=s.ChoiceField(['Stock in','Stock out','Goods receipt','Transfer'])
    qty=s.IntegerField()
    class Meta:
        model=Movement; fields=['code','type','qty','note','date']
