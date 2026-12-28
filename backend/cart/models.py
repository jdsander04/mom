from django.db import models
from django.conf import settings


class Cart(models.Model):
	"""User's cart containing recipes and individual ingredients."""
	user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	created_at = models.DateTimeField(auto_now_add=True)
	updated_at = models.DateTimeField(auto_now=True)


class CartRecipe(models.Model):
	"""Recipe in cart with customizable serving size."""
	cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="recipes")
	recipe = models.ForeignKey('recipes.Recipe', on_delete=models.CASCADE)
	serving_size = models.DecimalField(max_digits=5, decimal_places=2, default=1.0)
	created_at = models.DateTimeField(auto_now_add=True)


class CartItem(models.Model):
	"""Individual ingredient in cart with customizable quantity."""
	cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
	name = models.CharField(max_length=255)
	quantity = models.DecimalField(max_digits=10, decimal_places=3, default=0)
	unit = models.CharField(max_length=64, blank=True)
	checked = models.BooleanField(default=False)
	recipe_ingredient = models.ForeignKey('recipes.Ingredient', on_delete=models.CASCADE)

	def __str__(self):
		return f"{self.name} ({self.quantity} {self.unit})"


class PantryItem(models.Model):
	"""Something the household already has; left off the shopping list."""
	user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	name = models.CharField(max_length=255)
	created_at = models.DateTimeField(auto_now_add=True)


class WalmartProduct(models.Model):
	"""The Walmart product a household buys for an ingredient, for add-to-cart links."""
	user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	ingredient = models.CharField(max_length=255)  # merge.name_key, so "onions" finds "onion"
	item_id = models.CharField(max_length=20)
	# As shown when picked; blank for a pasted link
	title = models.CharField(max_length=200, blank=True, default='')
	price = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
	image = models.URLField(max_length=500, blank=True, default='')
	count = models.PositiveSmallIntegerField(default=1)  # packages to buy

	class Meta:
		constraints = [models.UniqueConstraint(fields=['user', 'ingredient'], name='one_walmart_product_per_ingredient')]


class AssistantNotes(models.Model):
	"""Free text an AI agent keeps for a household between visits, such as preferred brands."""
	user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	text = models.TextField(blank=True, default='')
	updated_at = models.DateTimeField(auto_now=True)
