from decimal import Decimal

from django.db import IntegrityError
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import (
    Item,
    MovementTypeChoices,
    SectionChoices,
    StockBalance,
    StockMovement,
    StorageLocation,
)
from core.services.inventory import InventoryError, record_opening_stock, stock_in, stock_out
from procurement.models import POStatusChoices, PurchaseOrder, PurchaseOrderLine, Supplier
from procurement.services import receive_goods


class UnifiedInventoryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.loc_rm = StorageLocation.objects.create(
            code="RM-R01-S01-B01",
            section=SectionChoices.RAW,
            rack="R01",
            shelf="S01",
            bin="B01",
            capacity=Decimal("200.0000"),
        )
        self.loc_fg = StorageLocation.objects.create(
            code="FG-R01-S01-B01",
            section=SectionChoices.FINISHED,
            rack="R01",
            shelf="S01",
            bin="B01",
            capacity=Decimal("200.0000"),
        )
        self.item = Item.objects.create(
            sku="RM-TEST-001",
            name="Test Natural Roller Fabric",
            category=SectionChoices.RAW,
            sub_category="Raw Material",
            uom="m",
            is_sample_data=True,
        )
        record_opening_stock(
            item=self.item,
            location=self.loc_rm,
            qty=Decimal("50.0000"),
            reference_id="TEST-OPEN",
        )
        self.item.refresh_from_db()

    def test_stock_in_updates_balance_and_leaves_blank_batch_date(self):
        mov = stock_in(
            item=self.item,
            location=self.loc_rm,
            qty="15.5",
            reference_type="STOCK_IN",
            reference_id="DEMO-IN-1",
        )
        bal = StockBalance.objects.get(item=self.item, location=self.loc_rm)
        self.assertEqual(bal.qty, Decimal("65.5000"))
        self.assertEqual(mov.movement_type, MovementTypeChoices.STOCK_IN)
        self.assertIsNone(mov.batch_ref)
        self.assertIsNone(mov.receipt_date)

    def test_stock_in_enforces_section_and_capacity_rules(self):
        # Section mismatch
        with self.assertRaises(InventoryError):
            stock_in(
                item=self.item,
                location=self.loc_fg,
                qty="5",
                reference_type="STOCK_IN",
                reference_id="BAD-SEC",
            )
        # Capacity exceeded (current 50, cap 200 -> 160 exceeds)
        with self.assertRaises(InventoryError):
            stock_in(
                item=self.item,
                location=self.loc_rm,
                qty="160",
                reference_type="STOCK_IN",
                reference_id="BAD-CAP",
            )

    def test_stock_out_blocks_negative_balance(self):
        with self.assertRaises(InventoryError):
            stock_out(
                item=self.item,
                location=self.loc_rm,
                qty="50.001",
                reference_type="STOCK_OUT",
                reference_id="BAD-OUT",
            )
        bal = StockBalance.objects.get(item=self.item, location=self.loc_rm)
        self.assertEqual(bal.qty, Decimal("50.0000"))

    def test_api_stock_in_out_require_location_and_validate(self):
        res_in = self.client.post(
            "/api/inventory/transactions/stock-in/",
            {
                "item_id": self.item.id,
                "location_id": self.loc_rm.id,
                "quantity": 10,
                "reference_no": "API-IN-1",
            },
            format="json",
        )
        self.assertEqual(res_in.status_code, 201)
        self.assertEqual(res_in.data["to_location_code"], "RM-R01-S01-B01")

        res_bad = self.client.post(
            "/api/inventory/transactions/stock-out/",
            {
                "item_id": self.item.id,
                "location_id": self.loc_rm.id,
                "quantity": 999,
            },
            format="json",
        )
        self.assertEqual(res_bad.status_code, 400)
        self.assertIn("cannot go negative", res_bad.data["detail"].lower())

    def test_unique_opening_stock_constraint(self):
        with self.assertRaises(InventoryError):
            record_opening_stock(
                item=self.item,
                location=self.loc_rm,
                qty="10",
                reference_id="DUP-OPEN",
            )
        with self.assertRaises(IntegrityError):
            StockMovement.objects.create(
                movement_code="MOV-99999",
                movement_type=MovementTypeChoices.OPENING_STOCK,
                item=self.item,
                qty=Decimal("10.0000"),
                to_location=self.loc_rm,
                storage_event=True,
                reference_type="OPENING_STOCK",
                reference_id="DUP-DB",
            )

    def test_category_summary_keeps_uoms_separate_and_maps_codes(self):
        other = Item.objects.create(
            sku="RM-TEST-002",
            name="Test Handle Resin",
            category=SectionChoices.RAW,
            sub_category="Raw Material",
            uom="kg",
            is_sample_data=True,
        )
        record_opening_stock(item=other, location=self.loc_rm, qty="100")

        res = self.client.get("/api/inventory/categories/")
        self.assertEqual(res.status_code, 200)
        raw = next(c for c in res.data["categories"] if c["category"] == "RAW")
        self.assertEqual(raw["current_stock_by_uom"], {"kg": 100.0, "m": 50.0})

        # Category alias filter RAW_MATERIALS -> RAW
        res_items = self.client.get("/api/inventory/items/?category=RAW_MATERIALS")
        self.assertEqual(res_items.status_code, 200)
        self.assertEqual(res_items.data["count"], 2)

    def test_item_edit_cannot_overwrite_stock_balances(self):
        res = self.client.patch(
            f"/api/inventory/items/{self.item.id}/",
            {"name": "Renamed Fabric", "current_stock_qty": 9999},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.item.refresh_from_db()
        self.assertEqual(self.item.name, "Renamed Fabric")
        bal = StockBalance.objects.get(item=self.item, location=self.loc_rm)
        self.assertEqual(bal.qty, Decimal("50.0000"))

    def test_semi_finished_registration_requires_stage_and_maps_material_code(self):
        res_bad = self.client.post(
            "/api/inventory/items/",
            {
                "material_code": "SF-NEW-001",
                "name": "Missing Stage Item",
                "category": "SEMI_FINISHED_GOODS",
                "uom": "Nos",
            },
            format="json",
        )
        self.assertEqual(res_bad.status_code, 400)
        self.assertIn("semi_finished_stage", res_bad.data)

        res_ok = self.client.post(
            "/api/inventory/items/",
            {
                "material_code": "SF-NEW-002",
                "name": "Wound Sleeve Sample",
                "category": "SEMI_FINISHED_GOODS",
                "semi_finished_stage": "Wound Sleeve",
                "uom": "Nos",
            },
            format="json",
        )
        self.assertEqual(res_ok.status_code, 201)
        self.assertEqual(res_ok.data["sku"], "SF-NEW-002")
        self.assertEqual(res_ok.data["category"], "SEMI")

    def test_goods_receipt_updates_item_master_quantity(self):
        supplier = Supplier.objects.create(code="SUP-T1", name="Test Supplier")
        po = PurchaseOrder.objects.create(
            po_number="PO-TEST-001",
            supplier=supplier,
            status=POStatusChoices.ORDERED,
        )
        po_line = PurchaseOrderLine.objects.create(
            purchase_order=po,
            item=self.item,
            ordered_qty=Decimal("25.0000"),
            unit_cost=Decimal("10.00"),
        )
        # Before GRN: Item Master shows 50
        before = self.client.get(f"/api/inventory/items/{self.item.id}/")
        self.assertEqual(before.status_code, 200)
        self.assertEqual(before.data["current_stock_qty"], 50.0)

        # Post Goods Receipt for 25 accepted units
        receive_goods(
            po=po,
            delivery_ref="DC-TEST-01",
            lines=[
                {
                    "po_line": po_line.id,
                    "accepted_qty": Decimal("25.0000"),
                    "rejected_qty": Decimal("0"),
                    "destination_location": self.loc_rm.id,
                    "batch_ref": None,
                }
            ],
        )

        # After GRN: Item Master immediately shows 75
        after = self.client.get(f"/api/inventory/items/{self.item.id}/")
        self.assertEqual(after.status_code, 200)
        self.assertEqual(after.data["current_stock_qty"], 75.0)
