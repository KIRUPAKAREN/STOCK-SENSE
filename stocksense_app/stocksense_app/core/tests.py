from decimal import Decimal
from django.core.management import call_command
from django.db import IntegrityError
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import (
    Item,
    MonthlyTransactionHistory,
    MovementTypeChoices,
    SectionChoices,
    StockBalance,
    StockMovement,
    StorageLocation,
)
from core.services.inventory import (
    InventoryError,
    record_opening_stock,
    record_stage_handoff,
    stock_in,
    stock_out,
    transfer_stock,
)


class CoreInventoryServiceTests(TestCase):
    def setUp(self):
        self.raw_item = Item.objects.create(sku='RM-TEST-01', name='Test Steel Rod', category=SectionChoices.RAW, uom='Nos')
        self.semi_item = Item.objects.create(sku='SF-TEST-01', name='Test Wound Sleeve', category=SectionChoices.SEMI, uom='Nos')
        self.raw_loc_1 = StorageLocation.objects.create(
            code='RM-R01-S01-B01', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B01', capacity=Decimal('100'),
        )
        self.raw_loc_2 = StorageLocation.objects.create(
            code='RM-R01-S01-B02', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B02', capacity=Decimal('50'),
        )
        self.semi_loc = StorageLocation.objects.create(
            code='SF-R02-S01-B01', section=SectionChoices.SEMI, rack='R02', shelf='S01', bin='B01', capacity=Decimal('80'),
        )

    def test_stock_in_and_opening_stock(self):
        m1 = record_opening_stock(item=self.raw_item, location=self.raw_loc_1, qty=40)
        self.assertEqual(m1.movement_type, MovementTypeChoices.OPENING_STOCK)
        self.assertTrue(m1.storage_event)
        bal = StockBalance.objects.get(item=self.raw_item, location=self.raw_loc_1)
        self.assertEqual(bal.qty, Decimal('40.0000'))

        stock_in(item=self.raw_item, location=self.raw_loc_1, qty=20, reference_type='TEST', reference_id='IN-1')
        bal.refresh_from_db()
        self.assertEqual(bal.qty, Decimal('60.0000'))

    def test_blocks_section_mismatch(self):
        with self.assertRaises(InventoryError):
            stock_in(item=self.raw_item, location=self.semi_loc, qty=10, reference_type='TEST', reference_id='BAD-SEC')
        self.assertEqual(StockBalance.objects.count(), 0)

    def test_blocks_capacity_overflow(self):
        stock_in(item=self.raw_item, location=self.raw_loc_2, qty=45, reference_type='TEST', reference_id='OK-1')
        with self.assertRaises(InventoryError):
            stock_in(item=self.raw_item, location=self.raw_loc_2, qty=10, reference_type='TEST', reference_id='OVER-1')
        self.assertEqual(StockBalance.objects.get(item=self.raw_item, location=self.raw_loc_2).qty, Decimal('45.0000'))

    def test_blocks_negative_stock(self):
        stock_in(item=self.raw_item, location=self.raw_loc_1, qty=10, reference_type='TEST', reference_id='IN-1')
        with self.assertRaises(InventoryError):
            stock_out(item=self.raw_item, location=self.raw_loc_1, qty=11, reference_type='TEST', reference_id='OUT-BAD')
        self.assertEqual(StockBalance.objects.get(item=self.raw_item, location=self.raw_loc_1).qty, Decimal('10.0000'))

    def test_db_check_constraint_prevents_negative_balance(self):
        with self.assertRaises(IntegrityError):
            StockBalance.objects.create(item=self.raw_item, location=self.raw_loc_1, qty=Decimal('-5.0000'))

    def test_transfer_validates_and_moves_atomically(self):
        stock_in(item=self.raw_item, location=self.raw_loc_1, qty=60, reference_type='TEST', reference_id='IN-1')

        # Same bin blocked
        with self.assertRaises(InventoryError):
            transfer_stock(item=self.raw_item, source_location=self.raw_loc_1, dest_location=self.raw_loc_1, qty=5)

        # Cross-section blocked
        with self.assertRaises(InventoryError):
            transfer_stock(item=self.raw_item, source_location=self.raw_loc_1, dest_location=self.semi_loc, qty=5)

        # Exceeds dest capacity (50) blocked
        with self.assertRaises(InventoryError):
            transfer_stock(item=self.raw_item, source_location=self.raw_loc_1, dest_location=self.raw_loc_2, qty=55)

        # Valid transfer
        mov = transfer_stock(item=self.raw_item, source_location=self.raw_loc_1, dest_location=self.raw_loc_2, qty=25)
        self.assertEqual(mov.movement_type, MovementTypeChoices.TRANSFER)
        self.assertTrue(mov.storage_event)
        self.assertEqual(StockBalance.objects.get(item=self.raw_item, location=self.raw_loc_1).qty, Decimal('35.0000'))
        self.assertEqual(StockBalance.objects.get(item=self.raw_item, location=self.raw_loc_2).qty, Decimal('25.0000'))

    def test_direct_stage_handoff_creates_no_storage_event(self):
        mov = record_stage_handoff(
            item=self.semi_item,
            qty=12,
            from_stage='Stage 1 (Wound Sleeve)',
            to_stage='Stage 2 (Bearing-Fitted Sleeve)',
            reference_id='PROD-TEST-001 / S1→S2',
        )
        self.assertEqual(mov.movement_type, MovementTypeChoices.STAGE_HANDOFF)
        self.assertFalse(mov.storage_event)
        self.assertIsNone(mov.from_location)
        self.assertIsNone(mov.to_location)
        self.assertEqual(StockBalance.objects.count(), 0)


class SeedCommandAndCoreAPITests(TestCase):
    def test_seed_command_loads_both_datasets_idempotently(self):
        call_command('seed_stocksense')
        self.assertEqual(Item.objects.filter(category=SectionChoices.RAW).count(), 140)  # 100 RM + 40 Packaging
        self.assertEqual(Item.objects.filter(category=SectionChoices.TRADING).count(), 30)
        self.assertEqual(Item.objects.filter(category=SectionChoices.SEMI).count(), 180)
        self.assertEqual(Item.objects.filter(category=SectionChoices.FINISHED).count(), 60)
        self.assertEqual(Item.objects.count(), 410)
        self.assertEqual(StockBalance.objects.filter(qty__lt=0).count(), 0)
        self.assertGreater(MonthlyTransactionHistory.objects.count(), 3000)
        # Re-running is idempotent
        bal_count_first = StockBalance.objects.count()
        mov_count_first = StockMovement.objects.count()
        hist_count_first = MonthlyTransactionHistory.objects.count()
        call_command('seed_stocksense')
        self.assertEqual(StockBalance.objects.count(), bal_count_first)
        self.assertEqual(StockMovement.objects.count(), mov_count_first)
        self.assertEqual(MonthlyTransactionHistory.objects.count(), hist_count_first)

        # Verify section-match invariant across EVERY seeded balance
        for bal in StockBalance.objects.select_related('item', 'location'):
            self.assertEqual(bal.item.category, bal.location.section)

        # Smoke test core REST APIs
        client = APIClient()
        self.assertEqual(client.get('/api/core/sections/').status_code, 200)
        self.assertEqual(len(client.get('/api/core/sections/').json()), 4)
        self.assertEqual(client.get('/api/core/items/?category=SEMI').status_code, 200)
        self.assertEqual(len(client.get('/api/core/items/?category=SEMI').json()), 180)
        self.assertEqual(client.get('/api/core/movements/export/').status_code, 200)
        self.assertIn('text/csv', client.get('/api/core/movements/export/')['Content-Type'])
