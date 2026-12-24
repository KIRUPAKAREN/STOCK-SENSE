from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import Item, MovementTypeChoices, SectionChoices, StockBalance, StockMovement, StorageLocation
from procurement.models import GoodsReceiptLine, POStatusChoices, PurchaseOrder, Supplier


class ProcurementAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.supplier = Supplier.objects.create(code='SUP-T-01', name='[POC Sample] Test Supplier')
        self.rm_item = Item.objects.create(sku='RM-P-01', name='Test Raw', category=SectionChoices.RAW, uom='Nos')
        self.rm_bin = StorageLocation.objects.create(
            code='RM-R01-S01-B01', section=SectionChoices.RAW, rack='R01', shelf='S01', bin='B01', capacity=Decimal('100'),
        )
        self.semi_bin = StorageLocation.objects.create(
            code='SF-R02-S01-B01', section=SectionChoices.SEMI, rack='R02', shelf='S01', bin='B01', capacity=Decimal('100'),
        )

    def test_procurement_page_200(self):
        self.assertEqual(self.client.get('/procurement/').status_code, 200)

    def test_po_lifecycle_and_grn_accepted_vs_rejected(self):
        # Create DRAFT PO
        res = self.client.post('/api/procurement/purchase-orders/', {
            'supplier': self.supplier.id,
            'initial_status': 'DRAFT',
            'lines': [{'item': self.rm_item.id, 'ordered_qty': 50, 'unit_cost': 10}],
        }, format='json')
        self.assertEqual(res.status_code, 201)
        po_id = res.json()['id']
        line_id = res.json()['lines'][0]['id']

        # Receiving on DRAFT blocked
        bad = self.client.post('/api/procurement/goods-receipts/', {
            'purchase_order': po_id,
            'lines': [{'po_line': line_id, 'accepted_qty': 10, 'destination_location': self.rm_bin.id}],
        }, format='json')
        self.assertEqual(bad.status_code, 400)

        # Issue PO -> ORDERED
        self.assertEqual(self.client.post(f'/api/procurement/purchase-orders/{po_id}/issue/').status_code, 200)

        # Section mismatch blocked
        bad_sec = self.client.post('/api/procurement/goods-receipts/', {
            'purchase_order': po_id,
            'lines': [{'po_line': line_id, 'accepted_qty': 10, 'destination_location': self.semi_bin.id}],
        }, format='json')
        self.assertEqual(bad_sec.status_code, 400)

        # Over-receipt blocked
        bad_over = self.client.post('/api/procurement/goods-receipts/', {
            'purchase_order': po_id,
            'lines': [{'po_line': line_id, 'accepted_qty': 60, 'destination_location': self.rm_bin.id}],
        }, format='json')
        self.assertEqual(bad_over.status_code, 400)

        # Partial GRN: 20 accepted + 5 rejected, batch_ref omitted (must stay NULL)
        grn1 = self.client.post('/api/procurement/goods-receipts/', {
            'purchase_order': po_id,
            'delivery_ref': 'DN-1',
            'lines': [{'po_line': line_id, 'accepted_qty': 20, 'rejected_qty': 5, 'destination_location': self.rm_bin.id}],
        }, format='json')
        self.assertEqual(grn1.status_code, 201)
        self.assertIsNone(GoodsReceiptLine.objects.first().batch_ref)
        # Only ACCEPTED qty (20) enters inventory, NOT rejected (5)
        self.assertEqual(StockBalance.objects.get(item=self.rm_item, location=self.rm_bin).qty, Decimal('20.0000'))
        self.assertEqual(PurchaseOrder.objects.get(pk=po_id).status, POStatusChoices.PARTIALLY_RECEIVED)

        # Complete remaining 30 -> RECEIVED
        grn2 = self.client.post('/api/procurement/goods-receipts/', {
            'purchase_order': po_id,
            'delivery_ref': 'DN-2',
            'lines': [{'po_line': line_id, 'accepted_qty': 30, 'rejected_qty': 0, 'batch_ref': 'B-2026-1', 'destination_location': self.rm_bin.id}],
        }, format='json')
        self.assertEqual(grn2.status_code, 201)
        self.assertEqual(StockBalance.objects.get(item=self.rm_item, location=self.rm_bin).qty, Decimal('50.0000'))
        self.assertEqual(PurchaseOrder.objects.get(pk=po_id).status, POStatusChoices.RECEIVED)
        self.assertEqual(StockMovement.objects.filter(movement_type=MovementTypeChoices.GOODS_RECEIPT).count(), 2)
