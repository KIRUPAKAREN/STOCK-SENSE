from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import Item, MovementTypeChoices, SectionChoices, StockBalance, StockMovement, StorageLocation
from core.services.inventory import record_opening_stock


class ProductionRulesAndAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.rm = Item.objects.create(sku='RM-PR-01', name='Test Fabric', category=SectionChoices.RAW, uom='m')
        self.sf1 = Item.objects.create(sku='SF-PR-01', name='Test Wound Sleeve', category=SectionChoices.SEMI, uom='Nos')
        self.sf2 = Item.objects.create(sku='SF-PR-02', name='Test Bearing Sleeve', category=SectionChoices.SEMI, uom='Nos')
        self.fg = Item.objects.create(sku='FG-PR-01', name='Test Roller', category=SectionChoices.FINISHED, uom='Nos')

        self.rm_bin = StorageLocation.objects.create(code='RM-P1', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B01', capacity=Decimal('100'))
        self.sf_bin = StorageLocation.objects.create(code='SF-P1', section=SectionChoices.SEMI, rack='R02', shelf='S01', bin='B01', capacity=Decimal('8'))
        self.fg_bin = StorageLocation.objects.create(code='FG-P1', section=SectionChoices.FINISHED, rack='R13', shelf='S01', bin='B01', capacity=Decimal('50'))

        record_opening_stock(item=self.rm, location=self.rm_bin, qty=50)

    def _create_3stage_order(self, planned_qty=10):
        res = self.client.post('/api/production/orders/', {
            'finished_item': self.fg.id,
            'demand_type': 'CUSTOMER',
            'demand_ref': 'CD-TEST-1',
            'planned_qty': planned_qty,
            'stages': [
                {'stage_number': 1, 'enabled': True, 'name': 'Wound Sleeve', 'output_item': self.sf1.id},
                {'stage_number': 2, 'enabled': True, 'name': 'Bearing Sleeve', 'output_item': self.sf2.id},
                {'stage_number': 3, 'enabled': True, 'name': 'Final Pack', 'output_item': self.fg.id},
            ],
        }, format='json')
        self.assertEqual(res.status_code, 201)
        return res.json()['id']

    def test_production_page_200(self):
        self.assertEqual(self.client.get('/production/').status_code, 200)

    def test_all_six_migration_fixes_enforced(self):
        order_id = self._create_3stage_order(planned_qty=10)

        # FIX #1: No stage output without material consumption
        r1 = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [], 'output_qty': 4, 'disposition': 'STORE_INVENTORY', 'dest_location': self.sf_bin.id,
        }, format='json')
        self.assertEqual(r1.status_code, 400)

        # FIX #2: Output cannot exceed planned qty (10)
        r2 = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.rm.id, 'source_location': self.rm_bin.id, 'qty': 11}],
            'output_qty': 11, 'disposition': 'DIRECT_HANDOFF',
        }, format='json')
        self.assertEqual(r2.status_code, 400)

        # FIX #3: Exceeding destination bin capacity (sf_bin cap = 8) blocked
        r3 = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.rm.id, 'source_location': self.rm_bin.id, 'qty': 9}],
            'output_qty': 9, 'disposition': 'STORE_INVENTORY', 'dest_location': self.sf_bin.id,
        }, format='json')
        self.assertEqual(r3.status_code, 400)

        # FIX #4: Section mismatch (SEMI item into RAW bin) blocked
        r4 = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.rm.id, 'source_location': self.rm_bin.id, 'qty': 4}],
            'output_qty': 4, 'disposition': 'STORE_INVENTORY', 'dest_location': self.rm_bin.id,
        }, format='json')
        self.assertEqual(r4.status_code, 400)

        # FIX #6: Stock can never go negative (only 50 RM available, ask for 60)
        r6 = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.rm.id, 'source_location': self.rm_bin.id, 'qty': 60}],
            'output_qty': 4, 'disposition': 'DIRECT_HANDOFF',
        }, format='json')
        self.assertEqual(r6.status_code, 400)

        # Direct handoff: succeeds with NO storage event & ZERO sf1 bin balance
        ok_dh = self.client.post(f'/api/production/orders/{order_id}/stages/1/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.rm.id, 'source_location': self.rm_bin.id, 'qty': 5}],
            'output_qty': 5, 'disposition': 'DIRECT_HANDOFF',
        }, format='json')
        self.assertEqual(ok_dh.status_code, 201)
        self.assertFalse(StockBalance.objects.filter(item=self.sf1).exists())
        handoff_mov = StockMovement.objects.filter(movement_type=MovementTypeChoices.STAGE_HANDOFF).first()
        self.assertIsNotNone(handoff_mov)
        self.assertFalse(handoff_mov.storage_event)

        # Stage 2 consumes from Direct WIP pool and stores output into sf_bin (real inventory!)
        ok_s2 = self.client.post(f'/api/production/orders/{order_id}/stages/2/runs/', {
            'consumptions': [{'source_type': 'WIP_HANDOFF', 'item': self.sf1.id, 'qty': 5}],
            'output_qty': 5, 'disposition': 'STORE_INVENTORY', 'dest_location': self.sf_bin.id,
        }, format='json')
        self.assertEqual(ok_s2.status_code, 201)
        self.assertEqual(StockBalance.objects.get(item=self.sf2, location=self.sf_bin).qty, Decimal('5.0000'))

        # Final stage (Stage 3) blocks DIRECT_HANDOFF
        bad_final = self.client.post(f'/api/production/orders/{order_id}/stages/3/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.sf2.id, 'source_location': self.sf_bin.id, 'qty': 2}],
            'output_qty': 2, 'disposition': 'DIRECT_HANDOFF',
        }, format='json')
        self.assertEqual(bad_final.status_code, 400)

        # Cancel order -> FIX #5: no stage runs allowed on cancelled order
        self.assertEqual(self.client.post(f'/api/production/orders/{order_id}/cancel/').status_code, 200)
        r5 = self.client.post(f'/api/production/orders/{order_id}/stages/3/runs/', {
            'consumptions': [{'source_type': 'LOCATION', 'item': self.sf2.id, 'source_location': self.sf_bin.id, 'qty': 2}],
            'output_qty': 2, 'disposition': 'STORE_INVENTORY', 'dest_location': self.fg_bin.id,
        }, format='json')
        self.assertEqual(r5.status_code, 400)

    def test_single_stage_routing_skips_unused_stages(self):
        res = self.client.post('/api/production/orders/', {
            'finished_item': self.fg.id,
            'demand_type': 'INTERNAL',
            'demand_ref': 'IR-1',
            'planned_qty': 5,
            'stages': [
                {'stage_number': 1, 'enabled': True, 'name': 'Direct Build', 'output_item': self.fg.id},
                {'stage_number': 2, 'enabled': False, 'name': 'Unused', 'output_item': self.fg.id},
                {'stage_number': 3, 'enabled': False, 'name': 'Unused', 'output_item': self.fg.id},
            ],
        }, format='json')
        self.assertEqual(res.status_code, 201)
        enabled = [s for s in res.json()['stages'] if s['enabled']]
        self.assertEqual(len(enabled), 1)
