from django.shortcuts import render


def warehouse_page(request):
    return render(request, 'warehouse/warehouse.html', {'active_nav': 'warehouse'})


def transfer_page(request):
    return render(request, 'warehouse/transfer.html', {'active_nav': 'transfer'})
