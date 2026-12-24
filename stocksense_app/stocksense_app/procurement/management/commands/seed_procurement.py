"""Seed clearly labelled POC sample suppliers, POs, and one partial GRN."""
from datetime import date, timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand

from core.models import Item, SectionChoices, StorageLocation
from procurement.models import POStatusChoices, PurchaseOrder, Supplier
from procurement.services import create_purchase_order, receive_goods


class Command(BaseCommand):
    help = 'Seed clearly labelled POC sample suppliers, purchase orders, and a partial GRN.'

    def handle(self, *args, **options):
        samples = [
            ('SUP-SAMPLE-01', '[POC Sample] Supplier A — Raw Materials', 'Raw Materials', 'Sample Contact A', 'supplier-a@poc-sample.invalid', 'POC-000-0101', 5),
            ('SUP-SAMPLE-02', '[POC Sample] Supplier B — Packaging', 'Packaging', 'Sample Contact B', 'supplier-b@poc-sample.invalid', 'POC-000-0102', 4),
            ('SUP-SAMPLE-03', '[POC Sample] Supplier C — Trading Goods', 'Trading Goods', 'Sample Contact C', 'supplier-c@poc-sample.invalid', 'POC-000-0103', 7),
        ]
        sups = {}
        created_sups = 0
        for code, name, cat, contact, email, phone, lead in samples:
            obj, created = Supplier.objects.get_or_create(
                code=code,
                defaults={
                    'name': name, 'category': cat, 'contact_name': contact,
                    'email': email, 'phone': phone, 'lead_time_days': lead, 'is_sample_data': True,
                },
            )
            sups[code] = obj
            if created:
                created_sups += 1

        if PurchaseOrder.objects.exists():
            self.stdout.write(self.style.SUCCESS(f'Suppliers ensured ({created_sups} new). Sample POs already exist.'))
            return

        rm1 = Item.objects.filter(sku='RM-001').first()
        rm2 = Item.objects.filter(sku='RM-002').first()
        pk1 = Item.objects.filter(sku='PK-001').first()
        tr1 = Item.objects.filter(sku='TR-001').first()
        rm_bin = StorageLocation.objects.filter(section=SectionChoices.RAW).first()
        tg_bin = StorageLocation.objects.filter(section=SectionChoices.TRADING).first()

        if rm1 and rm2 and rm_bin:
            po1 = create_purchase_order(
                supplier=sups['SUP-SAMPLE-01'],
                expected_date=date.today() + timedelta(days=3),
                initial_status=POStatusChoices.ORDERED,
                notes='[POC Sample] Partially received raw material order.',
                lines=[
                    {'item': rm1.id, 'ordered_qty': 60, 'unit_cost': Decimal('12.50')},
                    {'item': rm2.id, 'ordered_qty': 40, 'unit_cost': Decimal('8.00')},
                ],
            )
            line1 = po1.lines.get(item=rm1)
            receive_goods(
                po=po1,
                delivery_ref='SAMPLE-DN-101',
                notes='[POC Sample] Partial receipt with 5 rejected units (not added to stock).',
                lines=[
                    {'po_line': line1.id, 'accepted_qty': 25, 'rejected_qty': 5, 'batch_ref': None, 'destination_location': rm_bin.id},
                ],
            )

        if pk1:
            create_purchase_order(
                supplier=sups['SUP-SAMPLE-02'],
                expected_date=date.today() + timedelta(days=5),
                initial_status=POStatusChoices.ORDERED,
                notes='[POC Sample] Open packaging order awaiting GRN.',
                lines=[{'item': pk1.id, 'ordered_qty': 80, 'unit_cost': Decimal('1.80')}],
            )

        if tr1 and tg_bin:
            create_purchase_order(
                supplier=sups['SUP-SAMPLE-03'],
                expected_date=date.today() + timedelta(days=6),
                initial_status=POStatusChoices.DRAFT,
                notes='[POC Sample] Draft trading goods PO ready to issue.',
                lines=[{'item': tr1.id, 'ordered_qty': 30, 'unit_cost': Decimal('14.00')}],
            )

        self.stdout.write(self.style.SUCCESS(f'Procurement seeded: {created_sups} sample suppliers, {PurchaseOrder.objects.count()} sample POs.'))
