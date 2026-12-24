"""
Opening-stock dataset parsing, cleaning, validation, preview, and idempotent import service.

Uses Pandas & OpenPyXL (matching the Phase 2 Architecture Design stack).
Enforces all StockSense Member 2 rules:
1. Accepts both the raw Excel 'Material Master' workbook and cleaned CSV files.
2. Validates missing values, duplicates, inconsistent codes, names, categories, UOMs, and sizes.
3. Detects mixed-category racks and multi-size shared bins.
4. Produces a full preview & validation summary BEFORE mutating inventory balances.
5. Commits opening stock atomically & idempotently — NEVER double-counts on re-import.
6. NEVER fabricates legacy batch numbers or receipt dates.
7. NEVER sums unlike UOMs together.
"""
import hashlib
import re
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

import pandas as pd
from django.db import transaction
from django.utils import timezone

from core.models import (
    Item,
    SectionChoices,
    SemiFinishedSkuMatrix,
    StorageLocation,
    VerificationStatus,
)
from core.services.inventory import (
    InventoryError,
    record_opening_stock,
)

from .models import (
    ImportBatchStatus,
    ImportRowAction,
    OpeningStockImportBatch,
    OpeningStockImportRow,
)


class ImportValidationError(ValueError):
    """Raised when an uploaded file cannot be parsed or committed."""


# Flexible column header mapping supporting both raw Excel & cleaned CSV schemas
COLUMN_ALIASES = {
    "material_code": ["material code", "material_code", "item code", "code", "sku code"],
    "material_name": ["material name", "material_name", "name", "product name", "description"],
    "category": ["category", "logical_category", "logical_category_code", "source_category"],
    "sub_category": ["sub_category", "sub category", "subcategory"],
    "uom": ["uom", "unit", "unit of measure"],
    "colour_theme": ["colour / theme", "color / theme", "colour_theme", "colour", "color"],
    "size": ["size"],
    "roller_family": ["roller family", "roller_family", "family"],
    "roller_sku": ["roller sku", "roller_sku"],
    "semi_finished_stage": ["semi-finished stage", "semi_finished_stage", "stage"],
    "approx_unit_weight_kg": ["approx unit weight (kg)", "approx_unit_weight_kg", "unit weight"],
    "opening_stock": ["opening stock", "opening_stock", "opening_stock_qty", "opening qty"],
    "warehouse": ["warehouse"],
    "rack": ["rack"],
    "shelf": ["shelf"],
    "bin_location": ["bin", "bin_location", "bin location"],
    "storage_note": ["storage note", "storage_note"],
}

CATEGORY_NORMALIZATION = {
    "raw material": (SectionChoices.RAW, "Raw Material"),
    "raw materials": (SectionChoices.RAW, "Raw Material"),
    "raw_materials": (SectionChoices.RAW, "Raw Material"),
    "raw": (SectionChoices.RAW, "Raw Material"),
    "packaging": (SectionChoices.RAW, "Packaging"),
    "trading": (SectionChoices.TRADING, "Trading"),
    "trading goods": (SectionChoices.TRADING, "Trading"),
    "trading_goods": (SectionChoices.TRADING, "Trading"),
    "semi-finished": (SectionChoices.SEMI, "Semi-Finished"),
    "semi-finished goods": (SectionChoices.SEMI, "Semi-Finished"),
    "semi_finished_goods": (SectionChoices.SEMI, "Semi-Finished"),
    "semi finished": (SectionChoices.SEMI, "Semi-Finished"),
    "semi": (SectionChoices.SEMI, "Semi-Finished"),
    "finished": (SectionChoices.FINISHED, "Finished Goods"),
    "finished goods": (SectionChoices.FINISHED, "Finished Goods"),
    "finished_goods": (SectionChoices.FINISHED, "Finished Goods"),
}

UOM_NORMALIZATION = {
    "nos": "Nos",
    "no": "Nos",
    "pcs": "Nos",
    "piece": "Nos",
    "pieces": "Nos",
    "m": "m",
    "meter": "m",
    "metre": "m",
    "kg": "kg",
    "kgs": "kg",
    "set": "Set",
    "sets": "Set",
    "roll": "Roll",
    "rolls": "Roll",
}

VALID_STAGES = {
    "wound sleeve": "Wound Sleeve",
    "bearing-fitted sleeve": "Bearing-Fitted Sleeve",
    "handle assembly": "Handle Assembly",
}

SECTION_PREFIX = {
    SectionChoices.RAW: "RM",
    SectionChoices.TRADING: "TG",
    SectionChoices.SEMI: "SF",
    SectionChoices.FINISHED: "FG",
}


def _clean_str(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = str(value).strip()
    return "" if text.lower() in ("nan", "none") else text


def _normalize_size(raw_size: str):
    cleaned = _clean_str(raw_size)
    if re.fullmatch(r"\d+\s*-\s*inch", cleaned, flags=re.IGNORECASE):
        normalized = re.sub(r"\s*-\s*", " ", cleaned).lower()
        return normalized, f"Size format standardized ('{cleaned}' -> '{normalized}')"
    return cleaned, None


def _clean_material_name(raw_name: str):
    cleaned = re.sub(r"\s+", " ", _clean_str(raw_name)).strip()
    # Fix exact consecutive duplicate words (e.g., "Roller Roller Carton")
    deduped = re.sub(r"\b(\w+)\s+\1\b", r"\1", cleaned, flags=re.IGNORECASE)
    # Fix specific Packaging pattern "Roller Protective Roller Sleeve" / "Roller Printed Roller Label"
    deduped = re.sub(
        r"\bRoller\s+(Protective|Printed)\s+Roller\s+",
        r"\1 Roller ",
        deduped,
        flags=re.IGNORECASE,
    )
    if deduped != cleaned:
        return deduped, f"Repeated word cleaned in name ('{cleaned}' -> '{deduped}')"
    return cleaned, None


def _resolve_columns(df: pd.DataFrame):
    lower_map = {str(col).strip().lower(): col for col in df.columns}
    resolved = {}
    for canonical, aliases in COLUMN_ALIASES.items():
        for alias in aliases:
            if alias in lower_map:
                resolved[canonical] = lower_map[alias]
                break
    required_cols = ["material_code", "material_name", "category", "uom", "opening_stock"]
    missing = [c for c in required_cols if c not in resolved]
    if missing:
        raise ImportValidationError(
            f"Missing required column(s): {', '.join(missing)}. "
            f"Detected columns: {', '.join(str(c) for c in df.columns)}"
        )
    return resolved


def _read_dataframe(file_obj, file_name: str):
    ext = Path(file_name).suffix.lower()
    if ext == ".csv":
        return pd.read_csv(file_obj, dtype=str, keep_default_na=False), ""
    if ext in (".xlsx", ".xlsm"):
        xl = pd.ExcelFile(file_obj, engine="openpyxl")
        sheet_name = "Material Master" if "Material Master" in xl.sheet_names else xl.sheet_names[0]
        df = pd.read_excel(xl, sheet_name=sheet_name, dtype=str, keep_default_na=False)
        # Also return SKU matrix sheet if present so we can sync reference data cleanly
        return df, sheet_name
    raise ImportValidationError("Unsupported file type. Please upload a .csv or .xlsx file.")


def create_import_preview(
    file_obj,
    *,
    file_name: str,
    is_sample_data: bool = False,
    created_by: str = "POC User",
) -> OpeningStockImportBatch:
    """
    Parse, clean, and validate an opening-stock file into staging tables.
    Does NOT modify Item Master or stock balances.
    """
    raw_bytes = file_obj.read()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    file_obj.seek(0)

    df, sheet_name = _read_dataframe(file_obj, file_name)
    col_map = _resolve_columns(df)

    existing_loaded_codes = set(
        Item.objects.filter(opening_stock_loaded=True).values_list("sku", flat=True)
    )
    existing_any_codes = set(Item.objects.values_list("sku", flat=True))

    seen_codes = Counter()
    seen_names = Counter()
    parsed_rows = []
    rack_categories = defaultdict(set)
    bin_sizes = defaultdict(set)
    bin_codes = defaultdict(list)

    # Pass 1: parse, normalize, per-row validation
    for idx, row in df.iterrows():
        row_num = int(idx) + 2  # Excel 1-indexed header row = 1
        errors = []
        warnings = []

        raw_code = _clean_str(row.get(col_map["material_code"]))
        code = raw_code.upper()
        if not code:
            errors.append("Missing Material Code.")
        elif raw_code != code:
            warnings.append(f"Material Code normalized to uppercase ('{raw_code}' -> '{code}').")

        raw_name = _clean_str(row.get(col_map["material_name"]))
        name, name_warning = _clean_material_name(raw_name)
        if not name:
            errors.append("Missing Material Name.")
        elif name_warning:
            warnings.append(name_warning)

        raw_cat = _clean_str(row.get(col_map["category"]))
        raw_sub = _clean_str(row.get(col_map["sub_category"])) if "sub_category" in col_map else ""
        cat_lookup = CATEGORY_NORMALIZATION.get(raw_cat.lower())
        if not raw_cat:
            errors.append("Missing Category.")
            category = ""
            sub_category = ""
        elif not cat_lookup:
            errors.append(f"Unrecognized Category '{raw_cat}'.")
            category = ""
            sub_category = raw_sub or raw_cat
        else:
            category, default_sub = cat_lookup
            sub_category = raw_sub or default_sub
            if sub_category.lower() == "packaging":
                warnings.append(
                    "Packaging mapped under Raw Materials logical section (confirm with team)."
                )

        raw_uom = _clean_str(row.get(col_map["uom"]))
        uom = UOM_NORMALIZATION.get(raw_uom.lower(), "")
        if not raw_uom:
            errors.append("Missing UOM.")
        elif not uom:
            errors.append(f"Unrecognized UOM '{raw_uom}'. Allowed: Nos, m, kg, Set, Roll.")
        elif raw_uom != uom:
            warnings.append(f"UOM standardized ('{raw_uom}' -> '{uom}').")

        raw_size = _clean_str(row.get(col_map["size"])) if "size" in col_map else ""
        size, size_warning = _normalize_size(raw_size)
        if size_warning:
            warnings.append(size_warning)

        colour_theme = _clean_str(row.get(col_map["colour_theme"])) if "colour_theme" in col_map else ""
        roller_family = _clean_str(row.get(col_map["roller_family"])) if "roller_family" in col_map else ""
        roller_sku = _clean_str(row.get(col_map["roller_sku"])) if "roller_sku" in col_map else ""

        raw_stage = _clean_str(row.get(col_map["semi_finished_stage"])) if "semi_finished_stage" in col_map else ""
        if raw_stage.lower() in ("not applicable", "n/a", "na", "-"):
            semi_finished_stage = ""
        else:
            semi_finished_stage = VALID_STAGES.get(raw_stage.lower(), raw_stage)
        if category == SectionChoices.SEMI:
            if not semi_finished_stage:
                errors.append("Missing Semi-Finished Stage for Semi-Finished item.")
            elif semi_finished_stage.lower() not in VALID_STAGES:
                errors.append(f"Invalid Semi-Finished Stage '{raw_stage}'.")

        raw_weight = _clean_str(row.get(col_map["approx_unit_weight_kg"])) if "approx_unit_weight_kg" in col_map else ""
        weight_dec = None
        if raw_weight:
            try:
                weight_dec = Decimal(raw_weight).quantize(Decimal("0.0001"))
                if weight_dec <= 0:
                    errors.append(f"Approx Unit Weight must be > 0 (got '{raw_weight}').")
                    weight_dec = None
            except InvalidOperation:
                errors.append(f"Invalid numeric Approx Unit Weight '{raw_weight}'.")
        else:
            warnings.append("Approx Unit Weight is missing.")

        raw_qty = _clean_str(row.get(col_map["opening_stock"]))
        qty_dec = Decimal("0")
        if not raw_qty:
            errors.append("Missing Opening Stock quantity.")
        else:
            try:
                qty_dec = Decimal(raw_qty.replace(",", "")).quantize(Decimal("0.001"))
                if qty_dec < 0:
                    errors.append(f"Negative Opening Stock is not allowed (got '{raw_qty}').")
            except InvalidOperation:
                errors.append(f"Invalid numeric Opening Stock '{raw_qty}'.")

        warehouse = (
            _clean_str(row.get(col_map["warehouse"])) if "warehouse" in col_map else ""
        ) or "Central Integrated Warehouse"
        rack = _clean_str(row.get(col_map["rack"])) if "rack" in col_map else ""
        shelf = _clean_str(row.get(col_map["shelf"])) if "shelf" in col_map else ""
        bin_location = _clean_str(row.get(col_map["bin_location"])) if "bin_location" in col_map else ""
        storage_note = _clean_str(row.get(col_map["storage_note"])) if "storage_note" in col_map else ""

        if not rack or not shelf or not bin_location:
            warnings.append("Warehouse location (Rack/Shelf/Bin) is incomplete.")

        if code:
            seen_codes[code] += 1
        if name:
            seen_names[name.lower()] += 1
        if rack and sub_category:
            rack_categories[rack].add(sub_category)
        if bin_location:
            bin_codes[bin_location].append(code or f"Row {row_num}")
            if size:
                bin_sizes[bin_location].add(size)

        parsed_rows.append(
            {
                "row_number": row_num,
                "material_code": code,
                "material_name": name,
                "raw_material_name": raw_name,
                "category": category,
                "sub_category": sub_category,
                "uom": uom,
                "colour_theme": colour_theme,
                "size": size,
                "raw_size": raw_size,
                "roller_family": roller_family,
                "roller_sku": roller_sku,
                "semi_finished_stage": semi_finished_stage,
                "approx_unit_weight_kg": weight_dec,
                "opening_stock_qty": qty_dec,
                "warehouse": warehouse,
                "rack": rack,
                "shelf": shelf,
                "bin_location": bin_location,
                "storage_note": storage_note,
                "errors": errors,
                "warnings": warnings,
                "raw_payload": {str(k): _clean_str(v) for k, v in row.items()},
            }
        )

    # Pass 2: cross-row duplicate, bin-mixing, and idempotency checks
    duplicate_codes = {k for k, v in seen_codes.items() if v > 1}
    duplicate_names = {k for k, v in seen_names.items() if v > 1}
    mixed_racks = {r for r, cats in rack_categories.items() if len(cats) > 1}
    multi_size_bins = {b for b, sizes in bin_sizes.items() if len(sizes) > 1}
    shared_bins = {b for b, codes in bin_codes.items() if len(codes) > 1}

    create_count = 0
    skip_count = 0
    error_count = 0
    warning_count = 0
    flagged_count = 0

    category_counts = defaultdict(int)
    uom_totals = defaultdict(Decimal)
    stage_counts = defaultdict(int)
    est_total_weight_kg = Decimal("0")

    for pr in parsed_rows:
        code = pr["material_code"]
        if code in duplicate_codes:
            pr["errors"].append(f"Duplicate Material Code '{code}' inside upload file.")
        if pr["material_name"] and pr["material_name"].lower() in duplicate_names:
            pr["warnings"].append(f"Duplicate Material Name '{pr['material_name']}' inside upload file.")

        if pr["bin_location"] in multi_size_bins:
            pr["warnings"].append(
                f"Multi-size shared bin '{pr['bin_location']}' conflicts with storage separation rule."
            )
        elif pr["rack"] in mixed_racks:
            pr["warnings"].append(
                f"Mixed-category rack '{pr['rack']}' (verify shelf/bin put-away label)."
            )

        ver_notes = [
            "Legacy batch number & receipt date not present in source file (left blank).",
            "Approx unit weight is a planning estimate, not a verified specification.",
        ]
        if pr["sub_category"].lower() == "packaging":
            ver_notes.append("Confirm whether Packaging stays under Raw Materials section.")
        if pr["raw_material_name"] != pr["material_name"]:
            ver_notes.append("Original Material Name contained repeated word; cleaned for display.")
        if pr["bin_location"] in multi_size_bins:
            ver_notes.append("Shared bin contains multiple sizes (conflicts with storage rule).")

        if pr["errors"]:
            pr["action"] = ImportRowAction.ERROR
            pr["verification_status"] = VerificationStatus.FLAGGED
            error_count += 1
            flagged_count += 1
        elif code in existing_loaded_codes or code in existing_any_codes:
            pr["action"] = ImportRowAction.SKIP_EXISTING
            pr["verification_status"] = (
                VerificationStatus.FLAGGED
                if pr["bin_location"] in multi_size_bins
                else VerificationStatus.PENDING_VERIFICATION
            )
            pr["warnings"].append(
                f"Item '{code}' already exists in Item Master — will be SKIPPED so opening stock is not counted twice."
            )
            skip_count += 1
        else:
            pr["action"] = ImportRowAction.CREATE
            if pr["bin_location"] in multi_size_bins:
                pr["verification_status"] = VerificationStatus.FLAGGED
                flagged_count += 1
            else:
                pr["verification_status"] = VerificationStatus.PENDING_VERIFICATION
            create_count += 1

        if pr["warnings"]:
            warning_count += 1
        pr["verification_notes"] = " ".join(ver_notes)

        if pr["category"]:
            category_counts[pr["category"]] += 1
        if pr["uom"] and not pr["errors"]:
            uom_totals[pr["uom"]] += pr["opening_stock_qty"]
        if pr["semi_finished_stage"]:
            stage_counts[pr["semi_finished_stage"]] += 1
        if pr["approx_unit_weight_kg"] is not None and not pr["errors"]:
            est_total_weight_kg += pr["opening_stock_qty"] * pr["approx_unit_weight_kg"]

    duplicate_file_previously_imported = OpeningStockImportBatch.objects.filter(
        file_hash=file_hash, status=ImportBatchStatus.IMPORTED
    ).exists()

    summary = {
        "total_rows": len(parsed_rows),
        "create_count": create_count,
        "skip_existing_count": skip_count,
        "error_count": error_count,
        "warning_row_count": warning_count,
        "flagged_count": flagged_count,
        "duplicate_codes_in_file": sorted(duplicate_codes),
        "duplicate_names_in_file": sorted(duplicate_names),
        "mixed_category_racks": sorted(mixed_racks),
        "shared_bins_count": len(shared_bins),
        "multi_size_shared_bins_count": len(multi_size_bins),
        "category_counts": dict(category_counts),
        "opening_stock_by_uom": {k: float(v) for k, v in sorted(uom_totals.items())},
        "semi_finished_stage_counts": dict(stage_counts),
        "estimated_opening_weight_kg": float(est_total_weight_kg.quantize(Decimal("0.001"))),
        "finished_goods_in_file": category_counts.get(SectionChoices.FINISHED, 0),
        "file_previously_imported": duplicate_file_previously_imported,
        "legacy_batch_and_receipt_note": (
            "No legacy batch numbers or receipt dates exist in this file; "
            "records are imported with blank batch/date fields labeled Pending Verification."
        ),
    }

    with transaction.atomic():
        batch = OpeningStockImportBatch.objects.create(
            file_name=file_name,
            file_hash=file_hash,
            sheet_name=sheet_name,
            status=ImportBatchStatus.PREVIEWED,
            total_rows=len(parsed_rows),
            create_count=create_count,
            skip_existing_count=skip_count,
            error_count=error_count,
            warning_count=warning_count,
            flagged_count=flagged_count,
            summary_json=summary,
            is_sample_data=bool(is_sample_data),
            created_by=(created_by or "POC User").strip(),
        )
        OpeningStockImportRow.objects.bulk_create(
            [OpeningStockImportRow(batch=batch, **pr) for pr in parsed_rows],
            batch_size=200,
        )

    return batch


def _get_or_create_location_for_row(row: OpeningStockImportRow) -> StorageLocation:
    """Resolve or create a WH-MAIN StorageLocation matching the row's section."""
    section = row.category
    prefix = SECTION_PREFIX.get(section, "GEN")
    raw_rack = (row.rack or f"{prefix}-R1").strip().upper()
    raw_shelf = (row.shelf or "S1").strip().upper()
    raw_bin = (row.bin_location or f"{prefix}-DEFAULT-B01").strip().upper()

    if raw_bin.startswith(f"{prefix}-"):
        code = raw_bin
    else:
        code = f"{prefix}-{raw_rack}-{raw_shelf}-{raw_bin}".replace("--", "-")

    existing = StorageLocation.objects.filter(code=code).first()
    if existing:
        return existing

    # Ensure new bins have enough initial capacity for the opening stock row
    default_cap = max(Decimal("5000.0000"), (row.opening_stock_qty or Decimal("0")) * Decimal("2"))
    return StorageLocation.objects.create(
        code=code,
        warehouse_code="WH-MAIN",
        warehouse_name=row.warehouse or "Central Integrated Warehouse",
        section=section,
        rack=raw_rack,
        shelf=raw_shelf,
        bin=raw_bin,
        capacity=default_cap,
        zone_label=row.sub_category or "",
        is_active=True,
    )


@transaction.atomic
def commit_import_batch(batch_id: int, *, allow_partial: bool = False) -> dict:
    """
    Commit a PREVIEWED opening-stock batch atomically and idempotently into `core.models`.

    Guarantees:
    - Never creates duplicate Items or double-counts opening stock.
    - Routes all stock mutations through `core.services.inventory.record_opening_stock()`.
    - Enforces section match, capacity, and non-negative stock rules.
    - Leaves batch_ref=None and receipt_date=None (never fabricated).
    """
    batch = OpeningStockImportBatch.objects.select_for_update().get(pk=batch_id)
    if batch.status == ImportBatchStatus.IMPORTED:
        raise ImportValidationError(
            f"Import batch #{batch.id} was already imported on {batch.committed_at.isoformat()}. "
            f"Re-importing is blocked to prevent double-counting opening stock."
        )
    if batch.status == ImportBatchStatus.CANCELLED:
        raise ImportValidationError(f"Import batch #{batch.id} is cancelled.")
    if batch.error_count > 0 and not allow_partial:
        raise ImportValidationError(
            f"Batch #{batch.id} has {batch.error_count} row error(s). "
            f"Fix validation errors before importing, or confirm partial import."
        )

    created_items = 0
    opening_txns_created = 0
    skipped_existing = 0

    for row in batch.rows.order_by("row_number"):
        if row.action == ImportRowAction.ERROR:
            continue

        # Re-check DB inside the atomic transaction for rock-solid idempotency
        if Item.objects.filter(sku=row.material_code).exists():
            skipped_existing += 1
            continue

        item = Item.objects.create(
            sku=row.material_code,
            name=row.material_name,
            raw_name=row.raw_material_name,
            category=row.category,
            sub_category=row.sub_category,
            uom=row.uom,
            colour_theme=row.colour_theme,
            size=row.size,
            raw_size=row.raw_size,
            roller_family=row.roller_family,
            roller_sku=row.roller_sku,
            semi_finished_stage=row.semi_finished_stage,
            approx_unit_weight_kg=row.approx_unit_weight_kg,
            opening_stock_loaded=False,
            storage_note=row.storage_note,
            verification_status=row.verification_status,
            verification_notes=row.verification_notes,
            is_sample_data=batch.is_sample_data,
        )
        created_items += 1

        if row.opening_stock_qty > 0:
            location = _get_or_create_location_for_row(row)
            try:
                record_opening_stock(
                    item=item,
                    location=location,
                    qty=row.opening_stock_qty,
                    reference_id=f"OPENING-BATCH-{batch.id}",
                    notes=(
                        f"Verified opening stock loaded once from '{batch.file_name}' "
                        f"(legacy batch/receipt date not provided in source)."
                    ),
                    batch_ref=None,
                    receipt_date=None,
                )
            except InventoryError as exc:
                raise ImportValidationError(
                    f"Row {row.row_number} ({row.material_code}) failed inventory validation: {exc}"
                ) from exc
            opening_txns_created += 1

    batch.status = ImportBatchStatus.IMPORTED
    batch.committed_at = timezone.now()
    summary = dict(batch.summary_json or {})
    summary["commit_result"] = {
        "created_items": created_items,
        "opening_transactions_created": opening_txns_created,
        "skipped_existing": skipped_existing,
    }
    batch.summary_json = summary
    batch.save(update_fields=["status", "committed_at", "summary_json"])

    return summary["commit_result"]


def load_sku_matrix_from_dataframe(df: pd.DataFrame) -> int:
    """Idempotently load the 60-row Semi-Finished SKU Matrix reference table."""
    created = 0
    for _, row in df.iterrows():
        _, was_created = SemiFinishedSkuMatrix.objects.update_or_create(
            roller_sku=_clean_str(row["Roller SKU"]),
            defaults={
                "roller_family": _clean_str(row["Roller Family"]),
                "size": _clean_str(row["Size"]),
                "wound_sleeve_code": _clean_str(row["Wound Sleeve"]),
                "bearing_fitted_sleeve_code": _clean_str(row["Bearing-Fitted Sleeve"]),
                "handle_assembly_code": _clean_str(row["Handle Assembly"]),
            },
        )
        if was_created:
            created += 1
    return created


def load_sku_matrix_from_excel(xlsx_path: Path, sheet_name: str = "Semi-Finished SKU Matrix") -> int:
    """Idempotently load the SKU Matrix sheet from the cleaned Material Master workbook."""
    df = pd.read_excel(xlsx_path, sheet_name=sheet_name, dtype=str, keep_default_na=False, engine="openpyxl")
    return load_sku_matrix_from_dataframe(df)


def load_sku_matrix_from_csv(csv_path: Path) -> int:
    """Idempotently load the 60-row Semi-Finished SKU Matrix reference table from CSV."""
    df = pd.read_csv(csv_path, dtype=str, keep_default_na=False)
    return load_sku_matrix_from_dataframe(df)
