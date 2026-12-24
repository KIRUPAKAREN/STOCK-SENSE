from django.core.management.base import BaseCommand
from django.contrib.auth.models import User,Group
from inventory.models import Item
class Command(BaseCommand):
    help='Sample items and demo users (development only)'
    def handle(self,*a,**k):
        for row in [('RM-001','Natural 2-inch Polished Steel Rod','RM','R01-S01-B01',35,40),('RM-002','Ocean Blue 6-inch Grip Blank','RM','R01-S02-B02',54,30),('TR-001','Black Small Paint Tray','TR','R04-S01-B01',10,15),('SF-001','SpinCore 2-inch Ocean Blue Wound Sleeve','SF','R02-S02-B01',31,20),('FG-DEMO','Sample finished roller (demo)','FG','Unassigned',0,10)]:
            Item.objects.get_or_create(code=row[0],defaults=dict(zip(['name','sec','loc','open','min'],row[1:])))
        for name,role in [('admin',None),('store','Store keeper'),('buyer','Purchase officer'),('maker','Production lead')]:
            u,new=User.objects.get_or_create(username=name,defaults={'is_superuser':role is None})
            if new: u.set_password('demo12345'); u.save()
            if role: u.groups.add(Group.objects.get_or_create(name=role)[0])
        self.stdout.write('Seeded. Password for all demo users: demo12345')
