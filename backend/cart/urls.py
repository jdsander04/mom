from django.urls import path
from . import shopping, views

urlpatterns = [
    path('shopping-list/', shopping.shopping_list_view, name='shopping_list'),
    path('shopping-list/walmart/', shopping.walmart_product, name='walmart_product'),
    path('shopping-list/walmart/search/', shopping.walmart_search, name='walmart_search'),
    path('assistant-notes/', shopping.assistant_notes, name='assistant_notes'),
    path('pantry/', shopping.pantry, name='pantry'),
    path('pantry/<int:item_id>/', shopping.pantry_item, name='pantry_item'),
    path('cart/', views.cart_detail, name='cart_detail'),
    path('cart/items/', views.cart_items, name='cart_items'),
    path('cart/recipes/', views.add_recipe_to_cart, name='cart_recipes'),
    path('cart/meal-plans/', views.add_meal_plans_to_cart, name='add_meal_plans_to_cart'),
    path('cart/week/', views.add_week_to_cart, name='add_week_to_cart'),
    path('cart/order/', views.record_order, name='record_order'),
    path('cart/instacart/', views.create_instacart_list, name='create_instacart_list'),
    path('cart/order-history/<int:order_id>/set-price/', views.set_order_price, name='set_order_price'),
    path('cart/order-history/<int:order_id>/delete/', views.delete_order, name='delete_order'),
    path('cart/order-history/', views.order_history, name='order_history'),
    path('cart/reorder/<int:order_id>/', views.reorder, name='reorder'),
]
