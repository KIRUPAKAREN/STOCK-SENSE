from django.shortcuts import render


def ledger_page(request):
    return render(request, 'core/ledger.html', {'active_nav': 'ledger'})
