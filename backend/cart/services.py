from decimal import Decimal

from .models import CartItem


def add_ingredients_to_cart(cart, recipe, serving_size):
	"""Create a CartItem for every ingredient of `recipe`, scaled by `serving_size`.

	Replaces any items the cart already holds for the recipe, so it never
	duplicates. Returns the number of items created.
	"""
	serving_size = Decimal(str(serving_size))
	cart.items.filter(recipe_ingredient__recipe=recipe).delete()
	return len(CartItem.objects.bulk_create(
		CartItem(
			cart=cart,
			name=ingredient.name,
			quantity=ingredient.quantity * serving_size,
			unit=ingredient.unit or '',
			recipe_ingredient=ingredient,
		)
		for ingredient in recipe.ingredients.all()
	))
