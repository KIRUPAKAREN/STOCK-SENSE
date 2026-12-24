"""Seed roller routing templates (1, 2, and 3 stages) and 2 sample production orders."""
from datetime import date, timedelta
from pathlib import Path
import openpyxl

from django.conf import settings
from django.core.management.base import BaseCommand

from core.models import Item, SectionChoices, StorageLocation
from production.models import (
    DemandTypeChoices,
    DispositionChoices,
    ProductRoutingStage,
    ProductRoutingTemplate,
    ProductionOrder,
)
from production.services import create_production_order, record_stage_run


class Command(BaseCommand):
    help = 'Seed product routing templates from Semi-Finished SKU Matrix + sample production orders.'

    def handle(self, *args, **options):
        xlsx = Path(settings.BASE_DIR) / 'datasets' / 'ROLLCRAFT_Revised_350_Material_Master1.xlsx'
        wb = openpyxl.load_workbook(xlsx, data_only=True)
        ws = wb['Semi-Finished SKU Matrix']

        tpl_created = 0
        for r in range(2, ws.max_row + 1):
            roller_sku = str(ws.cell(r, 2).value or '').strip()
            bearing_sku = str(ws.cell(r, 4).value or '').strip()
            handle_sku = str(ws.cell(r, 5).value or '').strip()
            wound_sku = str(ws.cell(r, 6).value or '').strip()

            fg = Item.objects.filter(sku=roller_sku).first()
            s1 = Item.objects.filter(sku=wound_sku).first()
            s2 = Item.objects.filter(sku=bearing_sku).first()
            s3 = Item.objects.filter(sku=handle_sku).first()
            if not (fg and s1 and s2 and s3):
                continue

            # Demonstrate that NOT every product uses all 3 stages:
            # First row = 3-stage, second row = 2-stage, third row = 1-stage, rest = 3-stage
            tpl, created = ProductRoutingTemplate.objects.get_or_create(
                finished_item=fg,
                defaults={'note': '3-stage roller flow (Wound Sleeve → Bearing-Fitted → Handle & Final)' if r not in (3, 4) else (
                    '2-stage example (Stage 3 disabled)' if r == 3 else '1-stage example (Stages 2 & 3 disabled)'
                )},
            )
            if not created:
                continue
            tpl_created += 1

            if r == 3:  # 2-stage example
                ProductRoutingStage.objects.create(template=tpl, stage_number=1, enabled=True, name='Wound Sleeve', output_item=s1)
                ProductRoutingStage.objects.create(template=tpl, stage_number=2, enabled=True, name='Final Bearing & Assembly', output_item=fg)
                ProductRoutingStage.objects.create(template=tpl, stage_number=3, enabled=False, name='Stage 3 (Not Required)', output_item=fg)
            elif r == 4:  # 1-stage example
                ProductRoutingStage.objects.create(template=tpl, stage_number=1, enabled=True, name='Single-Stage Assembly', output_item=fg)
                ProductRoutingStage.objects.create(template=tpl, stage_number=2, enabled=False, name='Stage 2 (Not Required)', output_item=fg)
                ProductRoutingStage.objects.create(template=tpl, stage_number=3, enabled=False, name='Stage 3 (Not Required)', output_item=fg)
            else:  # standard 3-stage roller matrix
                ProductRoutingStage.objects.create(template=tpl, stage_number=1, enabled=True, name='Wound Sleeve', output_item=s1)
                ProductRoutingStage.objects.create(template=tpl, stage_number=2, enabled=True, name='Bearing-Fitted Sleeve', output_item=s2)
                ProductRoutingStage.objects.create(template=tpl, stage_number=3, enabled=True, name='Handle Assembly & Final Roller', output_item=fg)

        if not ProductionOrder.objects.exists():
            # Demo order 1: 3-stage SPINCORE-02 with one direct handoff run on Stage 1
            fg_3 = Item.objects.filter(sku='SPINCORE-02').first()
            rm_src = Item.objects.filter(sku='RM-004').first()
            rm_bin = StorageLocation.objects.filter(section=SectionChoices.RAW, balances__item=rm_src, balances__qty__gt=0).first() if rm_src else None
            if fg_3 and hasattr(fg_3, 'routing_template'):
                stages = [
                    {'stage_number': s.stage_number, 'enabled': s.enabled, 'name': s.name, 'output_item': s.output_item_id}
                    for s in fg_3.routing_template.stages.all()
                ]
                po1 = create_production_order(
                    finished_item=fg_3,
                    demand_type=DemandTypeChoices.CUSTOMER,
                    demand_ref='CD-SAMPLE-1042',
                    planned_qty=20,
                    priority='HIGH',
                    due_date=date.today() + timedelta(days=5),
                    notes='[POC Sample] 3-stage roller order with direct S1→S2 handoff (no storage event).',
                    stages=stages,
                )
                if rm_src and rm_bin:
                    record_stage_run(
                        order=po1,
                        stage_number=1,
                        consumptions=[{'source_type': 'LOCATION', 'item': rm_src.id, 'source_location': rm_bin.id, 'qty': 6}],
                        output_qty=6,
                        disposition=DispositionChoices.DIRECT_HANDOFF,
                        notes='[POC Sample] Passed directly to Stage 2 without creating a storage event.',
                    )

            # Demo order 2: 1-stage template example
            one_stage_tpl = ProductRoutingTemplate.objects.filter(stages__stage_number=2, stages__enabled=False).first()
            if one_stage_tpl:
                stages = [
                    {'stage_number': s.stage_number, 'enabled': s.enabled, 'name': s.name, 'output_item': s.output_item_id}
                    for s in one_stage_tpl.stages.all()
                ]
                create_production_order(
                    finished_item=one_stage_tpl.finished_item,
                    demand_type=DemandTypeChoices.INTERNAL,
                    demand_ref='IR-SAMPLE-008',
                    planned_qty=12,
                    priority='NORMAL',
                    due_date=date.today() + timedelta(days=7),
                    notes='[POC Sample] Flexible routing example — unused stages disabled.',
                    stages=stages,
                )

        self.stdout.write(self.style.SUCCESS(f'Production seeded: {tpl_created} routing templates created, {ProductionOrder.objects.count()} orders present.'))
