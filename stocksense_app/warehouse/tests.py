from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import Item, MovementTypeChoices, SectionChoices, StockBalance, StockMovement, StorageLocation
from core.services.inventory import record_opening_stock


class WarehouseAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.rm_item = Item.objects.create(sku='RM-W-01', name='Test Rod', category=SectionChoices.RAW, uom='Nos')
        self.sf_item = Item.objects.create(sku='SF-W-01', name='Test Sleeve', category=SectionChoices.SEMI, uom='Nos')

        self.rm_bin_1 = StorageLocation.objects.create(
            code='RM-R01-S01-B01', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B01', capacity=Decimal('100'),
        )
        self.rm_bin_2 = StorageLocation.objects.create(
            code='RM-R01-S01-B02', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B02', capacity=Decimal('30'),
        )
        self.sf_bin_1 = StorageLocation.objects.create(
            code='SF-R02-S01-B01', section=SectionChoices.SEMI, rack='R02', shelf='S01', bin='B01', capacity=Decimal('60'),
        )

        record_opening_stock(item=self.rm_item, location=self.rm_bin_1, qty=50)
        record_opening_stock(item=self.sf_item, location=self.sf_bin_1, qty=20)

    def test_html_pages_render_200(self):
        self.assertEqual(self.client.get('/warehouse/').status_code, 200)
        self.assertEqual(self.client.get('/warehouse/transfers/').status_code, 200)

    def test_floor_map_groups_by_section_rack_shelf_bin(self):
        res = self.client.get('/api/warehouse/floor-map/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(len(data), 2)
        rm_sec = next(s for s in data if s['id'] == 'RAW')
        self.assertEqual(rm_sec['racks'][0]['rack'], 'R01')
        self.assertEqual(rm_sec['racks'][0]['shelves'][0]['shelf'], 'S01')
        self.assertEqual(len(rm_sec['racks'][0]['shelves'][0]['bins']), 2)

    def test_add_storage_location_and_duplicate_block(self):
        payload = {
            'section': 'RAW', 'code': 'rm-r09-s01-b01', 'rack': 'r09',
            'shelf': 's01', 'bin': 'b01', 'capacity': 120, 'zone_label': 'Reserve',
        }
        res = self.client.post('/api/warehouse/locations/', payload, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()['code'], 'RM-R09-S01-B01')

        # Duplicate blocked
        dup = self.client.post('/api/warehouse/locations/', payload, format='json')
        self.assertEqual(dup.status_code, 400)

    def test_location_detail_drawer_endpoint(self):
        res = self.client.get(f'/api/warehouse/locations/{self.rm_bin_1.id}/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()['balances']), 1)
        self.assertEqual(len(res.json()['movements']), 1)

    def test_transfer_api_validations_and_success(self):
        # Same bin blocked
        res = self.client.post('/api/warehouse/transfers/', {
            'item': self.rm_item.id, 'source_location': self.rm_bin_1.id, 'dest_location': self.rm_bin_1.id, 'qty': 5,
        }, format='json')
        self.assertEqual(res.status_code, 400)

        # Cross-section blocked
        res = self.client.post('/api/warehouse/transfers/', {
            'item': self.rm_item.id, 'source_location': self.rm_bin_1.id, 'dest_location': self.sf_bin_1.id, 'qty': 5,
        }, format='json')
        self.assertEqual(res.status_code, 400)

        # Exceeds source balance blocked
        res = self.client.post('/api/warehouse/transfers/', {
            'item': self.rm_item.id, 'source_location': self.rm_bin_1.id, 'dest_location': self.rm_bin_2.id, 'qty': 99,
        }, format='json')
        self.assertEqual(res.status_code, 400)

        # Exceeds destination capacity (30) blocked
        res = self.client.post('/api/warehouse/transfers/', {
            'item': self.rm_item.id, 'source_location': self.rm_bin_1.id, 'dest_location': self.rm_bin_2.id, 'qty': 35,
        }, format='json')
        self.assertEqual(res.status_code, 400)

        # Valid transfer succeeds
        res = self.client.post('/api/warehouse/transfers/', {
            'item': self.rm_item.id, 'source_location': self.rm_bin_1.id, 'dest_location': self.rm_bin_2.id, 'qty': 15, 'notes': 'API move',
        }, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()['movement_type'], MovementTypeChoices.TRANSFER)
        self.assertEqual(StockBalance.objects.get(item=self.rm_item, location=self.rm_bin_1).qty, Decimal('35.0000'))
        self.assertEqual(StockBalance.objects.get(item=self.rm_item, location=self.rm_bin_2).qty, Decimal('15.0000'))
        self.assertEqual(StockMovement.objects.filter(movement_type=MovementTypeChoices.TRANSFER).count(), 1)
