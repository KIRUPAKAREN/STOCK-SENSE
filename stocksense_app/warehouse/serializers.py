from decimal import Decimal
from rest_framework import serializers
from core.models import SectionChoices, StorageLocation


class LocationCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = StorageLocation
        fields = [
            'id', 'code', 'warehouse_code', 'warehouse_name',
            'section', 'rack', 'shelf', 'bin', 'capacity', 'zone_label', 'is_active',
        ]
        read_only_fields = ['id', 'is_active']

    def validate_code(self, value):
        clean = (value or '').strip().upper()
        if not clean:
            raise serializers.ValidationError('Location code is required.')
        if StorageLocation.objects.filter(code__iexact=clean).exists():
            raise serializers.ValidationError(f'Location code "{clean}" already exists.')
        return clean

    def validate_rack(self, value):
        return (value or '').strip().upper()

    def validate_shelf(self, value):
        return (value or '').strip().upper()

    def validate_bin(self, value):
        return (value or '').strip().upper()

    def validate_capacity(self, value):
        if value is None or Decimal(value) <= 0:
            raise serializers.ValidationError('Capacity must be greater than zero.')
        return value

    def validate_section(self, value):
        valid = {choice for choice, _ in SectionChoices.choices}
        if value not in valid:
            raise serializers.ValidationError('Invalid logical section.')
        return value


class TransferCreateSerializer(serializers.Serializer):
    item = serializers.IntegerField()
    source_location = serializers.IntegerField()
    dest_location = serializers.IntegerField()
    qty = serializers.DecimalField(max_digits=14, decimal_places=4)
    batch_ref = serializers.CharField(max_length=64, required=False, allow_blank=True, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_qty(self, value):
        if value <= 0:
            raise serializers.ValidationError('Transfer quantity must be greater than zero.')
        return value
