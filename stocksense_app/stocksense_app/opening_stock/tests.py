import io
from decimal import Decimal

from django.db.models import Sum
from django.test import TestCase

from core.models import Item, MovementTypeChoices, SectionChoices, StockBalance, StockMovement

from .models import ImportBatchStatus, ImportRowAction
from .services import ImportValidationError, commit_import_batch, create_import_preview


SAMPLE_CSV = """Material Code,Material Name,Category,UOM,Colour / Theme,Size,Roller Family,Roller SKU,Semi-Finished Stage,Approx Unit Weight (kg),Opening Stock,Warehouse,Rack,Shelf,Bin,Storage Note
RM-001,Natural 2-inch Polished Steel Rod,Raw Material,Nos,Natural,2-inch,Multiple,Common,,0.1,35,Central Integrated Warehouse,R01,S01,R01-S01-B01,Note
PK-002,Ocean Blue 6-inch Roller Roller Carton,Packaging,Nos,Ocean Blue,6-inch,Roller packaging,Size specific,,0.12,73,Central Integrated Warehouse,R01,S04,R01-S04-B02,Note
SF-001,SpinCore 2-inch Ocean Blue Wound Sleeve,Semi-Finished,Nos,Ocean Blue,2 inch,SpinCore,SPINCORE-02,Wound Sleeve,0.091,31,Central Integrated Warehouse,R02,S02,R02-S02-B01,Note
SF-025,Velvex 7-inch Ruby Red Wound Sleeve,Semi-Finished,Nos,Ruby Red,7 inch,Velvex,VELVEX-07,Wound Sleeve,0.181,9,Central Integrated Warehouse,R02,S02,R02-S02-B01,Note
"""


class OpeningStockImportTests(TestCase):
    def test_preview_cleans_and_flags_without_mutating_stock(self):
        buf = io.BytesIO(SAMPLE_CSV.encode("utf-8"))
        batch = create_import_preview(buf, file_name="sample.csv")

        self.assertEqual(batch.status, ImportBatchStatus.PREVIEWED)
        self.assertEqual(batch.total_rows, 4)
        self.assertEqual(batch.create_count, 4)
        self.assertEqual(batch.error_count, 0)
        self.assertEqual(Item.objects.count(), 0)

        pk_row = batch.rows.get(material_code="PK-002")
        self.assertEqual(pk_row.material_name, "Ocean Blue 6-inch Roller Carton")
        self.assertEqual(pk_row.size, "6 inch")
        self.assertEqual(pk_row.category, SectionChoices.RAW)
        self.assertEqual(pk_row.sub_category, "Packaging")

        sf_row = batch.rows.get(material_code="SF-001")
        self.assertEqual(sf_row.verification_status, "FLAGGED")

    def test_commit_is_idempotent_and_never_double_counts(self):
        buf1 = io.BytesIO(SAMPLE_CSV.encode("utf-8"))
        batch1 = create_import_preview(buf1, file_name="sample.csv")
        result1 = commit_import_batch(batch1.id)

        self.assertEqual(result1["created_items"], 4)
        self.assertEqual(result1["opening_transactions_created"], 4)

        rm_item = Item.objects.get(sku="RM-001")
        rm_qty = StockBalance.objects.filter(item=rm_item).aggregate(t=Sum("qty"))["t"]
        self.assertEqual(rm_qty, Decimal("35.0000"))
        self.assertTrue(rm_item.opening_stock_loaded)

        # Legacy batch/receipt dates are never fabricated
        mov = StockMovement.objects.get(item=rm_item, movement_type=MovementTypeChoices.OPENING_STOCK)
        self.assertIsNone(mov.batch_ref)
        self.assertIsNone(mov.receipt_date)

        # Re-committing same batch fails loudly
        with self.assertRaises(ImportValidationError):
            commit_import_batch(batch1.id)

        # Re-uploading same file skips all 4 existing items
        buf2 = io.BytesIO(SAMPLE_CSV.encode("utf-8"))
        batch2 = create_import_preview(buf2, file_name="sample_reimport.csv")
        self.assertEqual(batch2.create_count, 0)
        self.assertEqual(batch2.skip_existing_count, 4)
        self.assertTrue(batch2.summary_json["file_previously_imported"])
        commit_import_batch(batch2.id)

        rm_qty_after = StockBalance.objects.filter(item=rm_item).aggregate(t=Sum("qty"))["t"]
        self.assertEqual(rm_qty_after, Decimal("35.0000"))
        self.assertEqual(
            StockMovement.objects.filter(movement_type=MovementTypeChoices.OPENING_STOCK).count(),
            4,
        )

    def test_duplicate_code_and_negative_qty_block_commit(self):
        bad_csv = """Material Code,Material Name,Category,UOM,Opening Stock
RM-900,Item A,Raw Material,Nos,10
RM-900,Item B,Raw Material,Nos,20
RM-901,Item C,Raw Material,Nos,-5
"""
        batch = create_import_preview(io.BytesIO(bad_csv.encode("utf-8")), file_name="bad.csv")
        self.assertEqual(batch.error_count, 3)
        self.assertTrue(all(r.action == ImportRowAction.ERROR for r in batch.rows.all()))
        with self.assertRaises(ImportValidationError):
            commit_import_batch(batch.id)
        self.assertEqual(Item.objects.count(), 0)
