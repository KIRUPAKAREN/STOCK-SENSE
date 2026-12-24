from django.db import models
class Item(models.Model):
    code=models.SlugField(unique=True)
    name=models.CharField(max_length=150)
    sec=models.CharField(max_length=2,choices=[('RM','Raw'),('TR','Trading'),('SF','Semi-finished'),('FG','Finished')])
    loc=models.CharField(max_length=40)
    open=models.PositiveIntegerField(default=0)
    min=models.PositiveIntegerField(default=0)
class Movement(models.Model):
    item=models.ForeignKey(Item,on_delete=models.PROTECT,related_name='moves')
    type=models.CharField(max_length=20)
    qty=models.IntegerField()  # signed change
    note=models.CharField(max_length=200,blank=True)
    date=models.DateField(auto_now_add=True)
    user=models.ForeignKey('auth.User',on_delete=models.PROTECT)
class Store(models.Model):  # temporary JSON storage until each module has its own tables
    data=models.JSONField(default=dict)
