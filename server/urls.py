from django.urls import path

from studies import views

urlpatterns = [
    path("", views.index),
    path("api/session", views.session),
    path("api/auth/<str:action>", views.account),
    path("api/samples/<int:index>", views.sample),
    path("api/analyze", views.analyze),
    path("api/studies", views.history),
    path("api/studies/<uuid:pk>", views.study),
]
