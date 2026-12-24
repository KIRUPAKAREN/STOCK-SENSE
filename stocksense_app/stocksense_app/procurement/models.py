"""Procurement models: Suppliers, Purchase Orders, and Goods Receipt Notes (GRN)."""
from decimal import Decimal
from django.db import models
from django.db.models import CheckConstraint, Q

from core.models import Item, StorageLocation, TimeStampedModel


class POStatusChoices(models.TextChoices):
    DRAFT = 'DRAFT', 'Draft'
    ORDERED = 'ORDERED', 'Ordered'
    PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED', 'Partially Received'
    RECEIVED = 'RECEIVED', 'Received'
    CANCELLED = 'CANCELLED', 'Cancelled'


class Supplier(TimeStampedModel):
    code = models.CharField(max_length=32, unique=True, db_index=True)
    name = models.CharField(max_length=255)
    category = models.CharField(max_length=64, default='Raw Materials')
    contact_name = models.CharField(max_length=128, blank=True)
    email = models.CharField(max_length=255, blank=True)
    phone = models.CharField(max_length=64, blank=True)
    lead_time_days = models.PositiveIntegerField(default=5)
    status = models.CharField(max_length=16, default='ACTIVE')
    is_sample_data = models.BooleanField(default=True)

    class Meta:
        ordering = ['code']

    def __str__(self):
        return f'{self.code} — {self.name}'


class PurchaseOrder(TimeStampedModel):
    po_number = models.CharField(max_length=32, unique=True, db_index=True)
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name='purchase_orders')
    status = models.CharField(max_length=24, choices=POStatusChoices.choices, default=POStatusChoices.ORDERED, db_index=True)
    expected_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.po_number} ({self.status})'


class PurchaseOrderLine(models.Model):
    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name='lines')
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='po_lines')
    ordered_qty = models.DecimalField(max_digits=14, decimal_places=4)
    received_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal('0.00'))

    class Meta:
        constraints = [
            CheckConstraint(check=Q(ordered_qty__gt=0), name='po_line_ordered_positive'),
            CheckConstraint(check=Q(received_qty__gte=0), name='po_line_received_non_negative'),
            CheckConstraint(check=Q(unit_cost__gte=0), name='po_line_cost_non_negative'),
        ]

    @property
    def pending_qty(self) -> Decimal:
        return max(Decimal('0.0000'), self.ordered_qty - self.received_qty)

    def __str__(self):
        return f'{self.purchase_order.po_number}: {self.item.sku} ({self.received_qty}/{self.ordered_qty})'


class GoodsReceipt(models.Model):
    grn_number = models.CharField(max_length=32, unique=True, db_index=True)
    purchase_order = models.ForeignKey(PurchaseOrder, on_delete=models.PROTECT, related_name='goods_receipts')
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name='goods_receipts')
    delivery_ref = models.CharField(max_length=128, blank=True)
    notes = models.TextField(blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-received_at', '-id']

    def __str__(self):
        return f'{self.grn_number} ({self.purchase_order.po_number})'


class GoodsReceiptLine(models.Model):
    goods_receipt = models.ForeignKey(GoodsReceipt, on_delete=models.CASCADE, related_name='lines')
    po_line = models.ForeignKey(PurchaseOrderLine, on_delete=models.PROTECT, related_name='grn_lines')
    item = models.ForeignKey(Item, on_delete=models.PROTECT, related_name='grn_lines')
    accepted_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    rejected_qty = models.DecimalField(max_digits=14, decimal_places=4, default=Decimal('0.0000'))
    batch_ref = models.CharField(
        max_length=64,
        null=True,
        blank=True,
        help_text='Leave null if batch data is unavailable or pending verification; never fabricate.',
    )
    destination_location = models.ForeignKey(
        StorageLocation,
        on_delete=models.PROTECT,
        related_name='grn_lines',
        null=True,
        blank=True,
    )

    class Meta:
        constraints = [
            CheckConstraint(check=Q(accepted_qty__gte=0), name='grn_line_accepted_non_negative'),
            CheckConstraint(check=Q(rejected_qty__gte=0), name='grn_line_rejected_non_negative'),
        ]

    def __str__(self):
        return f'{self.goods_receipt.grn_number}: {self.item.sku} acc={self.accepted_qty} rej={self.rejected_qty}'
