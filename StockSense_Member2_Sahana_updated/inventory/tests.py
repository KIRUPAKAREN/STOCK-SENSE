from decimal import Decimal

from django.db import IntegrityError
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (
    InventoryCategory,
    Item,
    StockTransaction,
    TransactionType,
    UOMChoice,
)
from .services import StockOperationError, record_stock_in, record_stock_out


class InventoryTransactionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.item = Item.objects.create(
            material_code="RM-TEST-001",
            name="Test Natural Roller Fabric",
            category=InventoryCategory.RAW_MATERIALS,
            sub_category="Raw Material",
            uom=UOMChoice.M,
            opening_stock_qty=Decimal("50.000"),
            current_stock_qty=Decimal("50.000"),
            opening_stock_loaded=True,
            rack="R01",
            shelf="S01",
            bin_location="R01-S01-B01",
            is_sample_data=True,
        )

    def test_stock_in_updates_balance_and_logs_history(self):
        txn = record_stock_in(
            item_id=self.item.id,
            quantity="15.5",
            reference_no="DEMO-IN-1",
            is_sample_data=True,
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.current_stock_qty, Decimal("65.500"))
        self.assertEqual(txn.transaction_type, TransactionType.STOCK_IN)
        self.assertEqual(txn.balance_before, Decimal("50.000"))
        self.assertEqual(txn.balance_after, Decimal("65.500"))
        # Batch & receipt date remain unfabricated when not supplied
        self.assertEqual(txn.batch_number, "")
        self.assertIsNone(txn.receipt_date)

    def test_stock_out_blocks_negative_balance(self):
        with self.assertRaises(StockOperationError):
            record_stock_out(item_id=self.item.id, quantity="50.001", is_sample_data=True)
        self.item.refresh_from_db()
        self.assertEqual(self.item.current_stock_qty, Decimal("50.000"))
        self.assertEqual(StockTransaction.objects.count(), 0)

    def test_stock_out_valid_reduces_balance(self):
        txn = record_stock_out(item_id=self.item.id, quantity="20", is_sample_data=True)
        self.item.refresh_from_db()
        self.assertEqual(self.item.current_stock_qty, Decimal("30.000"))
        self.assertEqual(txn.balance_after, Decimal("30.000"))

    def test_unique_opening_transaction_constraint(self):
        StockTransaction.objects.create(
            item=self.item,
            transaction_type=TransactionType.OPENING,
            quantity=Decimal("50.000"),
            balance_before=Decimal("0"),
            balance_after=Decimal("50.000"),
        )
        with self.assertRaises(IntegrityError):
            StockTransaction.objects.create(
                item=self.item,
                transaction_type=TransactionType.OPENING,
                quantity=Decimal("50.000"),
                balance_before=Decimal("50.000"),
                balance_after=Decimal("100.000"),
            )

    def test_category_summary_keeps_uoms_separate(self):
        Item.objects.create(
            material_code="RM-TEST-002",
            name="Test Handle Resin",
            category=InventoryCategory.RAW_MATERIALS,
            sub_category="Raw Material",
            uom=UOMChoice.KG,
            opening_stock_qty=Decimal("100.000"),
            current_stock_qty=Decimal("100.000"),
            opening_stock_loaded=True,
            is_sample_data=True,
        )
        res = self.client.get("/api/inventory/categories/")
        self.assertEqual(res.status_code, 200)
        raw = next(c for c in res.data["categories"] if c["category"] == "RAW_MATERIALS")
        self.assertEqual(raw["current_stock_by_uom"], {"kg": 100.0, "m": 50.0})

    def test_item_edit_cannot_overwrite_stock_balances(self):
        res = self.client.patch(
            f"/api/inventory/items/{self.item.id}/",
            {"name": "Renamed Fabric", "current_stock_qty": 9999, "opening_stock_qty": 9999},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.item.refresh_from_db()
        self.assertEqual(self.item.name, "Renamed Fabric")
        self.assertEqual(self.item.current_stock_qty, Decimal("50.000"))
        self.assertEqual(self.item.opening_stock_qty, Decimal("50.000"))

    def test_semi_finished_registration_requires_stage(self):
        res = self.client.post(
            "/api/inventory/items/",
            {
                "material_code": "SF-NEW-001",
                "name": "Missing Stage Item",
                "category": "SEMI_FINISHED_GOODS",
                "uom": "Nos",
                "is_sample_data": True,
            },
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("semi_finished_stage", res.data)

    def test_api_stock_out_negative_returns_400(self):
        res = self.client.post(
            "/api/inventory/transactions/stock-out/",
            {"item_id": self.item.id, "quantity": 999, "is_sample_data": True},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("Negative stock is not allowed", res.data["detail"])
