"""
Management command to preview/import opening stock and the 60-SKU matrix idempotently.

Examples:
    python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --preview-only
    python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --commit
    python manage.py import_opening_stock data/ROLLCRAFT_Material_Master_cleaned.xlsx --commit --sku-matrix data/ROLLCRAFT_Material_Master_cleaned.xlsx
"""
import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from opening_stock.services import (
    ImportValidationError,
    commit_import_batch,
    create_import_preview,
    load_sku_matrix_from_csv,
    load_sku_matrix_from_excel,
)


class Command(BaseCommand):
    help = "Preview and optionally commit an opening-stock CSV/XLSX file without double-counting."

    def add_arguments(self, parser):
        parser.add_argument(
            "file_path",
            nargs="?",
            default=str(Path(settings.DATA_DIR) / "ROLLCRAFT_Material_Master_cleaned.xlsx"),
            help="Path to the opening-stock .xlsx or .csv file.",
        )
        parser.add_argument(
            "--commit",
            action="store_true",
            help="Commit the validated batch into Item Master and Opening Stock transactions.",
        )
        parser.add_argument(
            "--preview-only",
            action="store_true",
            help="Only stage & print the validation summary without modifying stock.",
        )
        parser.add_argument(
            "--allow-partial",
            action="store_true",
            help="Allow committing valid rows even if some rows have blocking errors.",
        )
        parser.add_argument(
            "--sku-matrix",
            default=str(Path(settings.DATA_DIR) / "ROLLCRAFT_Material_Master_cleaned.xlsx"),
            help="Optional path to .xlsx (with 'Semi-Finished SKU Matrix' sheet) or .csv to load/sync.",
        )
        parser.add_argument(
            "--sample-data",
            action="store_true",
            help="Mark imported records as illustrative/sample data.",
        )

    def handle(self, *args, **options):
        file_path = Path(options["file_path"])
        if not file_path.exists():
            raise CommandError(f"File not found: {file_path}")

        with file_path.open("rb") as fh:
            try:
                batch = create_import_preview(
                    fh,
                    file_name=file_path.name,
                    is_sample_data=options["sample_data"],
                    created_by="CLI import_opening_stock",
                )
            except ImportValidationError as exc:
                raise CommandError(str(exc)) from exc

        self.stdout.write(self.style.NOTICE(f"Created preview batch #{batch.id} for {file_path.name}"))
        self.stdout.write(json.dumps(batch.summary_json, indent=2))

        if options["commit"] and not options["preview_only"]:
            try:
                result = commit_import_batch(batch.id, allow_partial=options["allow_partial"])
            except ImportValidationError as exc:
                raise CommandError(str(exc)) from exc
            self.stdout.write(self.style.SUCCESS(f"Committed batch #{batch.id}: {result}"))

            sku_path = Path(options["sku_matrix"])
            if sku_path.exists():
                if sku_path.suffix.lower() in (".xlsx", ".xlsm"):
                    loaded = load_sku_matrix_from_excel(sku_path)
                else:
                    loaded = load_sku_matrix_from_csv(sku_path)
                self.stdout.write(self.style.SUCCESS(f"Synced SKU matrix ({loaded} new SKU rows)."))
        else:
            self.stdout.write(
                self.style.WARNING("Preview only — no stock balances were modified. Re-run with --commit to import.")
            )
