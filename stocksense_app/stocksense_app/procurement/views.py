from django.shortcuts import render


def procurement_page(request):
    return render(request, 'procurement/procurement.html', {'active_nav': 'procurement'})
