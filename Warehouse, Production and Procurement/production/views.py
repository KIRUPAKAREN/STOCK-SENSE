from django.shortcuts import render


def production_page(request):
    return render(request, 'production/production.html', {'active_nav': 'production'})
