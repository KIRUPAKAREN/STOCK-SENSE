"""
Management command: `python manage.py seed_stocksense`

Loads BOTH attached POC sample datasets into PostgreSQL:
  1. `datasets/ROLLCRAFT_Revised_350_Material_Master1.xlsx`
     - 350 items (100 Raw Material + 40 Packaging -> RAW, 30 Trading -> TRADING, 180 Semi-Finished -> SEMI)
     - 60 Finished Roller SKUs from `Semi-Finished SKU Matrix` -> FINISHED
     - Section-isolated StorageLocations inside WH-MAIN so `location.section == item.category` is strictly respected
     - Opening Stock posted via `core.services.inventory.record_opening_stock()`
  2. `datasets/Mock_transaction_data.xlsx`
     - Monthly Opening / Inward / Outward / Closing snapshots (Jan-26 .. Nov-26)
     - Stored in `MonthlyTransactionHistory` with negative/balance anomalies flagged (never corrupting live StockBalance!)

Idempotent: safe to re-run without duplicating records.
"""
from decimal import Decimal
from pathlib import Path
import openpyxl

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.models import (
    Item,
    MonthlyTransactionHistory,
    SectionChoices,
    SemiFinishedSkuMatrix,
    StockBalance,
    StorageLocation,
    VerificationStatus,
)
from core.services.inventory import record_opening_stock


CATEGORY_MAP = {
    'Raw Material': SectionChoices.RAW,
    'Packaging': SectionChoices.RAW,
    'Trading': SectionChoices.TRADING,
    'Semi-Finished': SectionChoices.SEMI,
}

SECTION_PREFIX = {
    SectionChoices.RAW: 'RM',
    SectionChoices.TRADING: 'TG',
    SectionChoices.SEMI: 'SF',
    SectionChoices.FINISHED: 'FG',
}


def _to_dec(val, default='0'):
    if val is None or val == '':
        return Decimal(default)
    try:
        return Decimal(str(val).strip()).quantize(Decimal('0.0001'))
    except Exception:
        return Decimal(default)


def _clean_str(val):
    if val is None:
        return ''
    return str(val).strip()


class Command(BaseCommand):
    help = 'Seed StockSense core data from ROLLCRAFT Material Master & Mock Transaction Excel datasets.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--master',
            default=str(Path(settings.BASE_DIR) / 'datasets' / 'ROLLCRAFT_Revised_350_Material_Master1.xlsx'),
            help='Path to ROLLCRAFT Material Master workbook.',
        )
        parser.add_argument(
            '--transactions',
            default=str(Path(settings.BASE_DIR) / 'datasets' / 'Mock_transaction_data.xlsx'),
            help='Path to Mock_transaction_data workbook.',
        )
        parser.add_argument(
            '--skip-transactions',
            action='store_true',
            help='Skip importing monthly transaction history.',
        )

    def handle(self, *args, **options):
        master_path = Path(options['master'])
        tx_path = Path(options['transactions'])

        if not master_path.exists():
            raise CommandError(f'Material master file not found: {master_path}')

        wb_master = openpyxl.load_workbook(master_path, data_only=True)
        ws_items = wb_master['Material Master']
        ws_matrix = wb_master['Semi-Finished SKU Matrix']

        # Pre-calculate total opening stock per section-prefixed bin so capacities fit cleanly
        bin_opening_totals = {}
        rows = []
        for r in range(2, ws_items.max_row + 1):
            sku = _clean_str(ws_items.cell(r, 1).value)
            if not sku:
                continue
            raw_cat = _clean_str(ws_items.cell(r, 3).value)
            section = CATEGORY_MAP.get(raw_cat, SectionChoices.RAW)
            rack = _clean_str(ws_items.cell(r, 13).value) or 'R01'
            shelf = _clean_str(ws_items.cell(r, 14).value) or 'S01'
            orig_bin = _clean_str(ws_items.cell(r, 15).value) or f'{rack}-{shelf}-B01'
            bin_part = orig_bin.split('-')[-1] if '-' in orig_bin else orig_bin
            loc_code = f'{SECTION_PREFIX[section]}-{orig_bin}'
            opening = max(Decimal('0.0000'), _to_dec(ws_items.cell(r, 11).value))
            bin_opening_totals[loc_code] = bin_opening_totals.get(loc_code, Decimal('0.0000')) + opening
            rows.append({
                'sku': sku,
                'name': _clean_str(ws_items.cell(r, 2).value),
                'section': section,
                'sub_category': raw_cat,
                'uom': _clean_str(ws_items.cell(r, 4).value) or 'Nos',
                'colour_theme': _clean_str(ws_items.cell(r, 5).value),
                'size': _clean_str(ws_items.cell(r, 6).value),
                'roller_family': _clean_str(ws_items.cell(r, 7).value),
                'roller_sku': _clean_str(ws_items.cell(r, 8).value),
                'semi_finished_stage': _clean_str(ws_items.cell(r, 9).value),
                'approx_unit_weight_kg': _to_dec(ws_items.cell(r, 10).value) if ws_items.cell(r, 10).value not in (None, '') else None,
                'opening_qty': opening,
                'warehouse_name': _clean_str(ws_items.cell(r, 12).value) or 'Central Integrated Warehouse',
                'rack': rack,
                'shelf': shelf,
                'bin': bin_part,
                'orig_bin': orig_bin,
                'loc_code': loc_code,
                'storage_note': _clean_str(ws_items.cell(r, 16).value),
            })

        items_created = 0
        locs_created = 0
        balances_posted = 0
        finished_created = 0

        with transaction.atomic():
            # 1. Seed 350 master records + section-strict storage locations
            for row in rows:
                required_cap = max(Decimal('500.0000'), (bin_opening_totals[row['loc_code']] * Decimal('1.6')).quantize(Decimal('1.0000')))
                loc, l_new = StorageLocation.objects.get_or_create(
                    code=row['loc_code'],
                    defaults={
                        'warehouse_code': 'WH-MAIN',
                        'warehouse_name': row['warehouse_name'],
                        'section': row['section'],
                        'rack': row['rack'],
                        'shelf': row['shelf'],
                        'bin': row['bin'],
                        'capacity': required_cap,
                        'zone_label': f"Dataset bin {row['orig_bin']}",
                    },
                )
                if l_new:
                    locs_created += 1
                elif loc.capacity < required_cap:
                    loc.capacity = required_cap
                    loc.save(update_fields=['capacity', 'updated_at'])

                item, i_new = Item.objects.get_or_create(
                    sku=row['sku'],
                    defaults={
                        'name': row['name'],
                        'raw_name': row['name'],
                        'category': row['section'],
                        'sub_category': row['sub_category'],
                        'uom': row['uom'],
                        'colour_theme': row['colour_theme'],
                        'size': row['size'],
                        'raw_size': row['size'],
                        'roller_family': row['roller_family'],
                        'roller_sku': row['roller_sku'],
                        'semi_finished_stage': row['semi_finished_stage'],
                        'approx_unit_weight_kg': row['approx_unit_weight_kg'],
                        'unit_cost': Decimal('0.00'),
                        'reorder_point': Decimal('20.0000'),
                        'storage_note': row['storage_note'],
                        'verification_status': VerificationStatus.PENDING_VERIFICATION,
                        'verification_notes': 'Legacy batch reference and receipt date not present in source file (left blank).',
                        'is_sample_data': True,
                    },
                )
                if i_new:
                    items_created += 1

                # Post opening stock once per item via the shared inventory service
                if row['opening_qty'] > 0 and not item.opening_stock_loaded:
                    record_opening_stock(
                        item=item,
                        location=loc,
                        qty=row['opening_qty'],
                        reference_id='SEED-MATERIAL-MASTER',
                        notes=f"[POC Sample] Opening stock from {master_path.name}",
                        batch_ref=None,
                        receipt_date=None,
                    )
                    balances_posted += 1

            # 2. Seed Finished Goods roller SKUs & Semi-Finished SKU Matrix (60 SKUs) + FG bins
            matrix_created = 0
            for idx in range(2, ws_matrix.max_row + 1):
                family = _clean_str(ws_matrix.cell(idx, 1).value)
                roller_sku = _clean_str(ws_matrix.cell(idx, 2).value)
                size = _clean_str(ws_matrix.cell(idx, 3).value)
                wound_code = _clean_str(ws_matrix.cell(idx, 4).value)
                bearing_code = _clean_str(ws_matrix.cell(idx, 5).value)
                handle_code = _clean_str(ws_matrix.cell(idx, 6).value)
                if not roller_sku:
                    continue

                _, m_new = SemiFinishedSkuMatrix.objects.update_or_create(
                    roller_sku=roller_sku,
                    defaults={
                        'roller_family': family,
                        'size': size,
                        'wound_sleeve_code': wound_code,
                        'bearing_fitted_sleeve_code': bearing_code,
                        'handle_assembly_code': handle_code,
                    },
                )
                if m_new:
                    matrix_created += 1

                bin_num = ((idx - 2) % 8) + 1
                shelf_num = (((idx - 2) // 8) % 4) + 1
                rack_num = 13 + ((idx - 2) // 32)
                rack = f'R{rack_num:02d}'
                shelf = f'S{shelf_num:02d}'
                bin_label = f'B{bin_num:02d}'
                fg_loc_code = f'FG-{rack}-{shelf}-{bin_label}'

                _, fg_l_new = StorageLocation.objects.get_or_create(
                    code=fg_loc_code,
                    defaults={
                        'warehouse_code': 'WH-MAIN',
                        'warehouse_name': 'Central Integrated Warehouse',
                        'section': SectionChoices.FINISHED,
                        'rack': rack,
                        'shelf': shelf,
                        'bin': bin_label,
                        'capacity': Decimal('600.0000'),
                        'zone_label': 'Finished Roller Dispatch Rack',
                    },
                )
                if fg_l_new:
                    locs_created += 1

                _, fg_new = Item.objects.get_or_create(
                    sku=roller_sku,
                    defaults={
                        'name': f'{family} {size} Complete Roller (POC Sample)',
                        'category': SectionChoices.FINISHED,
                        'sub_category': 'Finished Roller',
                        'uom': 'Nos',
                        'size': size,
                        'roller_family': family,
                        'roller_sku': roller_sku,
                        'unit_cost': Decimal('0.00'),
                        'reorder_point': Decimal('10.0000'),
                        'storage_note': 'Completed roller SKU derived from Semi-Finished SKU Matrix.',
                        'is_sample_data': True,
                    },
                )
                if fg_new:
                    finished_created += 1

        self.stdout.write(
            self.style.SUCCESS(
                f'Material Master seeded: {items_created} master items created, '
                f'{finished_created} finished roller SKUs created, '
                f'{locs_created} locations created, {balances_posted} opening balances posted, '
                f'{matrix_created} SKU matrix rows synced.'
            )
        )

        # 3. Import Mock_transaction_data.xlsx (Jan-26 .. Nov-26 snapshots + anomaly flags)
        if not options['skip_transactions']:
            if not tx_path.exists():
                self.stdout.write(self.style.WARNING(f'Transactions workbook not found, skipping: {tx_path}'))
                return
            self._import_monthly_history(tx_path)

    def _import_monthly_history(self, tx_path: Path):
        wb_tx = openpyxl.load_workbook(tx_path, data_only=True)
        items_by_name = {i.name.strip().lower(): i for i in Item.objects.all()}

        history_to_create = []
        existing_keys = set(MonthlyTransactionHistory.objects.values_list('item_id', 'month_label'))
        anomalies_count = 0
        unmatched = 0

        for sheet_name in wb_tx.sheetnames:
            ws = wb_tx[sheet_name]
            # Row 1 holds month labels every 4 columns starting at column C (3)
            months = []
            col = 3
            order = 1
            while col <= ws.max_column:
                label = _clean_str(ws.cell(1, col).value)
                if label:
                    months.append((col, label, order))
                    order += 1
                col += 4

            for r in range(3, ws.max_row + 1):
                prod_name = _clean_str(ws.cell(r, 1).value)
                if not prod_name:
                    continue
                item = items_by_name.get(prod_name.lower())
                if not item:
                    unmatched += 1
                    continue

                for start_col, month_label, month_order in months:
                    if (item.id, month_label) in existing_keys:
                        continue
                    opening = _to_dec(ws.cell(r, start_col).value)
                    inward = _to_dec(ws.cell(r, start_col + 1).value)
                    outward = _to_dec(ws.cell(r, start_col + 2).value)
                    closing = _to_dec(ws.cell(r, start_col + 3).value)

                    notes = []
                    if closing < 0:
                        notes.append(f'Negative closing balance in source sheet ({closing})')
                    expected = opening + inward - outward
                    if expected != closing:
                        notes.append(f'Reconciliation diff: open+in-out={expected} vs closing={closing}')
                    has_anom = bool(notes)
                    if has_anom:
                        anomalies_count += 1

                    history_to_create.append(
                        MonthlyTransactionHistory(
                            item=item,
                            month_label=month_label,
                            month_order=month_order,
                            opening_qty=opening,
                            inward_qty=inward,
                            outward_qty=outward,
                            closing_qty=closing,
                            has_anomaly=has_anom,
                            anomaly_note='; '.join(notes)[:255],
                        )
                    )
                    existing_keys.add((item.id, month_label))

        if history_to_create:
            MonthlyTransactionHistory.objects.bulk_create(history_to_create, batch_size=500)

        self.stdout.write(
            self.style.SUCCESS(
                f'Monthly history imported: {len(history_to_create)} rows created, '
                f'{anomalies_count} data anomalies flagged (live StockBalance remains strictly >= 0), '
                f'{unmatched} unmatched rows.'
            )
        )
