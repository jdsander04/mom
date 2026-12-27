from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import serializers
from core.authentication import BearerTokenAuthentication
from core.error_handlers import (
    APIError, ErrorCodes, handle_not_found_error,
    handle_external_service_error, safe_api_call
)
from drf_spectacular.utils import extend_schema
from django.db import transaction
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
import requests
import os
import logging

from users.household import data_user
from .models import Cart, CartItem, CartRecipe
from .order_models import OrderHistory
from .services import add_ingredients_to_cart
from .shopping import shopping_list
from health.models import Budget
from recipes.models import Ingredient, Recipe
from meal_calendar.models import MealPlan

logger = logging.getLogger(__name__)

# Upper bounds come from the DecimalField sizes on the models
MAX_SERVING_SIZE = Decimal('999.99')
MAX_QUANTITY = Decimal('1000000')
MAX_PRICE = Decimal('1000000')
MAX_DAYS = 366


def _parse_decimal(value):
	"""Return `value` as a finite Decimal, or None."""
	try:
		number = Decimal(str(value))
	except InvalidOperation:
		return None
	return number if number.is_finite() else None


def _parse_serving_size(value):
	"""Return (serving_size, None) or (None, error response)."""
	number = _parse_decimal(value)
	if number is None or number > MAX_SERVING_SIZE:
		return None, APIError(
			error_code=ErrorCodes.INVALID_FIELD_VALUE,
			message="Invalid serving size format",
			details="Serving size must be a valid number."
		).to_response()
	if number < Decimal('0.01'):
		return None, APIError(
			error_code=ErrorCodes.INVALID_FIELD_VALUE,
			message="Invalid serving size",
			details="Serving size must be a positive number greater than 0."
		).to_response()
	return number.quantize(Decimal('0.01')), None


def _invalid_quantity_format():
	return APIError(
		error_code=ErrorCodes.INVALID_FIELD_VALUE,
		message="Invalid quantity format",
		details="Quantity must be a valid number."
	).to_response()


def _parse_date(value):
	try:
		return datetime.strptime(value, '%Y-%m-%d').date()
	except (ValueError, TypeError):
		return None


def _invalid_dates(details):
	return APIError(
		error_code=ErrorCodes.INVALID_FIELD_VALUE,
		message="Invalid dates",
		details=details
	).to_response()


def _add_meal_plans(user, dates):
	"""Add every recipe planned on `dates`; a recipe already in the cart gains one serving."""
	cart, _ = Cart.objects.get_or_create(user=user)
	added_recipes = []
	for date in dates:
		for meal_plan in MealPlan.objects.filter(user=user, date=date):
			for meal_type in ['breakfast', 'lunch', 'dinner', 'snacks']:
				for meal in getattr(meal_plan, meal_type) or []:
					if not isinstance(meal, dict) or not meal.get('id'):
						continue
					try:
						recipe = Recipe.objects.get(id=meal['id'], user=user)
					except (Recipe.DoesNotExist, ValueError, TypeError):
						continue
					cr, created = CartRecipe.objects.get_or_create(
						cart=cart, recipe=recipe, defaults={'serving_size': 1}
					)
					if created:
						add_ingredients_to_cart(cart, recipe, 1)
						added_recipes.append(recipe.name)
					else:
						cr.serving_size = min(cr.serving_size + 1, MAX_SERVING_SIZE)
						cr.save()
						for ci in cart.items.filter(recipe_ingredient__recipe=recipe).select_related('recipe_ingredient'):
							ci.quantity = ci.recipe_ingredient.quantity * cr.serving_size
							ci.checked = False
							ci.save()
						added_recipes.append(f"{recipe.name} (scaled to {float(cr.serving_size)}x)")

	return Response({
		'message': f'Added {len(added_recipes)} recipes to cart',
		'recipes': added_recipes
	}, status=201)


def _adjust_budget_spent(user, delta):
	"""Keep Budget.spent in step with order prices."""
	budget, _ = Budget.objects.select_for_update().get_or_create(user=user)
	budget.spent = max(budget.spent + delta, Decimal('0'))
	budget.save()


def _instacart_error_details(response):
	try:
		error_data = response.json()
		error_msg = error_data.get('message', f'HTTP {response.status_code}')
		if error_data.get('error'):
			error_msg = f"{error_msg}: {error_data['error']}"
	except (ValueError, AttributeError):
		return f"Instacart API returned status {response.status_code}. Please try again later."
	return {
		400: f"Invalid request to Instacart API: {error_msg}. Please check your cart items and try again.",
		401: "Authentication failed with Instacart API. Please contact support.",
		403: "Access denied by Instacart API. Please contact support.",
		429: "Too many requests to Instacart API. Please wait a moment and try again.",
	}.get(response.status_code, f"Instacart API returned an error: {error_msg}")


class OrderHistorySerializer(serializers.ModelSerializer):
	class Meta:
		model = OrderHistory
		fields = ['id', 'created_at', 'instacart_url', 'items_data', 'recipe_names', 'top_recipe_image', 'nutrition_data', 'total_price']


@extend_schema(
	methods=['GET'],
	responses={200: {'description': 'Get cart contents'}},
)
@extend_schema(tags=['Cart'])
@api_view(['GET'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
def cart_detail(request):
	cart, _ = Cart.objects.get_or_create(user=data_user(request.user))
	recipes = []
	for cr in cart.recipes.select_related('recipe').all():
		ingredients = [
			{
				'id': ci.id,
				'name': ci.name,
				'quantity': float(ci.quantity),
				'unit': ci.unit,
				'checked': ci.checked,
				'recipe_ingredient_id': ci.recipe_ingredient_id,
			}
			for ci in cart.items.filter(recipe_ingredient__recipe=cr.recipe)
		]
		recipes.append({
			'recipe_id': cr.recipe_id,
			'name': cr.recipe.name,
			'serving_size': float(cr.serving_size),
			'ingredients': ingredients,
		})
	return Response({'recipes': recipes})


@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'recipe_id': {'type': 'integer'},
				'ingredient_id': {'type': 'integer'},
				'quantity': {'type': 'number'},
			},
			'required': ['recipe_id', 'ingredient_id']
		}
	},
	responses={201: {'description': 'Item added to cart'}},
)
@extend_schema(
	methods=['PATCH'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'item_id': {'type': 'integer'},
				'quantity': {'type': 'number'},
			},
			'required': ['item_id', 'quantity']
		}
	},
	responses={200: {'description': 'Item quantity updated'}},
)
@extend_schema(
	methods=['DELETE'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'item_id': {'type': 'integer'},
			},
			'required': ['item_id']
		}
	},
	responses={204: {'description': 'Item removed from cart'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
@transaction.atomic
def cart_items(request):
	cart, _ = Cart.objects.get_or_create(user=data_user(request.user))

	if request.method == 'POST':
		data = request.data
		recipe_id = data.get('recipe_id')
		ingredient_id = data.get('ingredient_id')
		quantity = data.get('quantity', 1)

		# Validate required fields
		if not recipe_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing recipe_id",
				details="The recipe_id field is required to add an item to the cart."
			).to_response()
		
		if not ingredient_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing ingredient_id",
				details="The ingredient_id field is required to add an item to the cart."
			).to_response()

		quantity = _parse_decimal(quantity)
		if quantity is None or quantity >= MAX_QUANTITY:
			return _invalid_quantity_format()
		if quantity <= 0:
			return APIError(
				error_code=ErrorCodes.INVALID_QUANTITY,
				message="Invalid quantity",
				details="Quantity must be a positive number greater than 0."
			).to_response()

		try:
			recipe = Recipe.objects.get(id=recipe_id, user=data_user(request.user))
		except (Recipe.DoesNotExist, ValueError, TypeError):
			return handle_not_found_error("Recipe", recipe_id).to_response()

		try:
			recipe_ingredient = recipe.ingredients.get(id=ingredient_id)
		except (Ingredient.DoesNotExist, ValueError, TypeError):
			return APIError(
				error_code=ErrorCodes.RESOURCE_NOT_FOUND,
				message="Ingredient not found",
				details=f"Ingredient with ID '{ingredient_id}' was not found in recipe '{recipe.name}'."
			).to_response()

		ci = cart.items.filter(recipe_ingredient=recipe_ingredient).first()
		if ci:
			ci.quantity += quantity
			ci.checked = False
			ci.save()
		else:
			ci = CartItem.objects.create(
				cart=cart,
				recipe_ingredient=recipe_ingredient,
				name=recipe_ingredient.name,
				quantity=quantity,
				unit=recipe_ingredient.unit or '',
			)

		return Response({
			'id': ci.id,
			'name': ci.name,
			'quantity': float(ci.quantity),
			'unit': ci.unit,
			'message': f"Added {float(quantity)} {ci.unit} of {ci.name} to cart"
		}, status=201)

	elif request.method == 'PATCH':
		item_id = request.data.get('item_id')
		quantity = request.data.get('quantity')

		# Validate required fields
		if not item_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing item_id",
				details="The item_id field is required to update an item."
			).to_response()

		if quantity is None:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing quantity",
				details="The quantity field is required to update an item."
			).to_response()

		quantity = _parse_decimal(quantity)
		if quantity is None or quantity >= MAX_QUANTITY:
			return _invalid_quantity_format()
		if quantity < 0:
			return APIError(
				error_code=ErrorCodes.INVALID_QUANTITY,
				message="Invalid quantity",
				details="Quantity cannot be negative. Use 0 to remove the item or DELETE method."
			).to_response()

		try:
			ci = cart.items.get(id=item_id)
		except (CartItem.DoesNotExist, ValueError, TypeError):
			return APIError(
				error_code=ErrorCodes.CART_ITEM_NOT_FOUND,
				message="Cart item not found",
				details=f"Cart item with ID '{item_id}' was not found in your cart."
			).to_response()

		if quantity == 0:
			item_name = ci.name
			ci.delete()
			return Response({
				'message': f"Removed {item_name} from cart",
				'removed': True
			})
		else:
			ci.checked = ci.checked and quantity <= ci.quantity
			ci.quantity = quantity
			ci.save()
			return Response({
				'id': ci.id,
				'quantity': float(ci.quantity),
				'message': f"Updated {ci.name} quantity to {float(quantity)} {ci.unit}"
			})

	else:  # DELETE
		item_id = request.data.get('item_id')
		
		if not item_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing item_id",
				details="The item_id field is required to remove an item."
			).to_response()

		try:
			ci = cart.items.get(id=item_id)
			item_name = ci.name
			ci.delete()
			return Response(status=204)
		except (CartItem.DoesNotExist, ValueError, TypeError):
			return APIError(
				error_code=ErrorCodes.CART_ITEM_NOT_FOUND,
				message="Cart item not found",
				details=f"Cart item with ID '{item_id}' was not found in your cart."
			).to_response()


@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'recipe_id': {'type': 'integer'},
				'serving_size': {'type': 'number'},
			},
			'required': ['recipe_id']
		}
	},
	responses={201: {'description': 'Recipe added to cart'}},
)
@extend_schema(
	methods=['PATCH'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'recipe_id': {'type': 'integer'},
				'serving_size': {'type': 'number'},
			},
			'required': ['recipe_id', 'serving_size']
		}
	},
	responses={200: {'description': 'Recipe serving size updated'}},
)
@extend_schema(
	methods=['DELETE'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'recipe_id': {'type': 'integer'},
			},
			'required': ['recipe_id']
		}
	},
	responses={204: {'description': 'Recipe removed from cart'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
@transaction.atomic
def add_recipe_to_cart(request):
	cart, _ = Cart.objects.get_or_create(user=data_user(request.user))
	
	if request.method == 'POST':
		recipe_id = request.data.get('recipe_id')
		serving_size = request.data.get('serving_size', 1.0)

		# Validate required fields
		if not recipe_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing recipe_id",
				details="The recipe_id field is required to add a recipe to the cart."
			).to_response()

		serving_size, error = _parse_serving_size(serving_size)
		if error:
			return error
		
		try:
			recipe = Recipe.objects.get(id=recipe_id, user=data_user(request.user))
		except (Recipe.DoesNotExist, ValueError, TypeError):
			return handle_not_found_error("Recipe", recipe_id).to_response()

		# Check if recipe already in cart
		_, created = CartRecipe.objects.get_or_create(
			cart=cart, recipe=recipe, defaults={'serving_size': serving_size}
		)
		if not created:
			return APIError(
				error_code=ErrorCodes.RECIPE_ALREADY_IN_CART,
				message="Recipe already in cart",
				details=f"The recipe '{recipe.name}' is already in your cart. Use PATCH to update serving size."
			).to_response()

		ingredients_added = add_ingredients_to_cart(cart, recipe, serving_size)

		return Response({
			'message': f"Added '{recipe.name}' to cart with {ingredients_added} ingredients",
			'recipe_name': recipe.name,
			'serving_size': float(serving_size),
			'ingredients_count': ingredients_added
		}, status=201)
	
	elif request.method == 'PATCH':
		recipe_id = request.data.get('recipe_id')
		serving_size = request.data.get('serving_size')

		# Validate required fields
		if not recipe_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing recipe_id",
				details="The recipe_id field is required to update serving size."
			).to_response()

		if serving_size is None:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing serving_size",
				details="The serving_size field is required to update serving size."
			).to_response()

		serving_size, error = _parse_serving_size(serving_size)
		if error:
			return error
		
		try:
			cr = cart.recipes.get(recipe_id=recipe_id)
		except (CartRecipe.DoesNotExist, ValueError, TypeError):
			return APIError(
				error_code=ErrorCodes.RECIPE_NOT_FOUND,
				message="Recipe not in cart",
				details=f"Recipe with ID '{recipe_id}' is not in your cart. Add it first using POST."
			).to_response()
		
		# Update serving size and scale ingredients (keeps manual quantity edits)
		old_serving_size = float(cr.serving_size)
		scale_factor = serving_size / cr.serving_size
		cr.serving_size = serving_size
		cr.save()
		
		# Scale all ingredients for this recipe
		updated_items = 0
		for ci in cart.items.filter(recipe_ingredient__recipe_id=recipe_id):
			ci.quantity = ci.quantity * scale_factor
			ci.checked = ci.checked and scale_factor <= 1
			ci.save()
			updated_items += 1
		
		return Response({
			'message': f"Updated '{cr.recipe.name}' serving size from {old_serving_size}x to {float(serving_size)}x",
			'recipe_name': cr.recipe.name,
			'old_serving_size': old_serving_size,
			'new_serving_size': float(serving_size),
			'updated_items': updated_items
		})
	
	else:  # DELETE
		recipe_id = request.data.get('recipe_id')

		if not recipe_id:
			return APIError(
				error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
				message="Missing recipe_id",
				details="The recipe_id field is required to remove a recipe from cart."
			).to_response()
		
		try:
			cr = cart.recipes.get(recipe_id=recipe_id)
			recipe_name = cr.recipe.name
			
			# Count items to be removed
			items_to_remove = cart.items.filter(recipe_ingredient__recipe_id=recipe_id).count()
			
			# Remove all ingredients for this recipe
			cart.items.filter(recipe_ingredient__recipe_id=recipe_id).delete()
			# Remove recipe from cart
			cr.delete()
			
			return Response(status=204)
		except (CartRecipe.DoesNotExist, ValueError, TypeError):
			return APIError(
				error_code=ErrorCodes.RECIPE_NOT_FOUND,
				message="Recipe not in cart",
				details=f"Recipe with ID '{recipe_id}' is not in your cart."
			).to_response()


def _order_details(cart_recipes):
	"""What an order history entry keeps about the recipes in the cart."""
	nutrition = {}
	for cr in cart_recipes:
		for nutrient in cr.recipe.nutrients.all():
			nutrition[nutrient.macro] = nutrition.get(nutrient.macro, 0) + float(nutrient.mass) * float(cr.serving_size)
	return {
		'recipe_names': [cr.recipe.name for cr in cart_recipes],
		'top_recipe_image': next((cr.recipe.image_url for cr in cart_recipes if cr.recipe.image_url), None),
		'nutrition_data': nutrition,
	}


@extend_schema(tags=['Cart'], request=None, responses={201: {'description': 'Saved to order history'}})
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def record_order(request):
	"""Save the current shopping list to order history, for shopping done without a delivery service."""
	user = data_user(request.user)
	cart, _ = Cart.objects.get_or_create(user=user)
	to_buy, _ = shopping_list(user)
	if not to_buy:
		return APIError(
			error_code=ErrorCodes.VALIDATION_ERROR,
			message="Cart is empty",
			details="There is nothing to buy."
		).to_response()
	order = OrderHistory.objects.create(
		user=user,
		items_data={'title': 'Shopping list', 'ingredients': to_buy},
		**_order_details(cart.recipes.select_related('recipe').all()),
	)
	return Response({'success': True, 'order_id': order.id}, status=201)


@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {},
			'description': 'No request body required - uses current cart contents'
		}
	},
	responses={
		200: {
			'description': 'Instacart shopping list created successfully',
			'content': {
				'application/json': {
					'schema': {
						'type': 'object',
						'properties': {
							'success': {'type': 'boolean'},
							'redirect_url': {'type': 'string', 'format': 'uri'}
						}
					}
				}
			}
		},
		400: {
			'description': 'Bad request - API key not configured or Instacart API error',
			'content': {
				'application/json': {
					'schema': {
						'type': 'object',
						'properties': {
							'success': {'type': 'boolean'},
							'error': {'type': 'string'}
						}
					}
				}
			}
		},
		503: {
			'description': 'Service unavailable - Unable to connect to Instacart API',
			'content': {
				'application/json': {
					'schema': {
						'type': 'object',
						'properties': {
							'success': {'type': 'boolean'},
							'error': {'type': 'string'}
						}
					}
				}
			}
		}
	},
	description='Creates an Instacart shopping list from current cart contents and returns a redirect URL'
)
@extend_schema(tags=['Cart'])
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def create_instacart_list(request):
	"""
	Create Instacart Shopping List
	
	Creates a shopping list on Instacart using the current cart contents.
	Sends the merged shopping list (without pantry items) to
	Instacart's API to generate a shopping list link.
	
	Returns:
		- success: Boolean indicating if the operation was successful
		- redirect_url: URL to the created Instacart shopping list
	"""
	cart, _ = Cart.objects.get_or_create(user=data_user(request.user))
	to_buy, _ = shopping_list(data_user(request.user))

	if not to_buy:
		return APIError(
			error_code=ErrorCodes.VALIDATION_ERROR,
			message="Cart is empty",
			details="There is nothing to buy. Add a recipe to your cart, or check what is marked as in your pantry."
		).to_response()

	api_key = os.getenv('INSTACART_API_KEY')
	if not api_key:
		logger.error('INSTACART_API_KEY not found in environment variables')
		return APIError(
			error_code=ErrorCodes.EXTERNAL_SERVICE_ERROR,
			message="Instacart service not configured",
			details="The Instacart integration is not properly configured. Please contact support."
		).to_response()
	
	# Strip whitespace in case there are leading/trailing spaces
	api_key = api_key.strip()
	
	# Get enable_pantry_items from request, default to True
	enable_pantry_items = request.data.get('enable_pantry_items', True)
	
	cart_recipes = cart.recipes.select_related('recipe').all()
	
	# Use first recipe or create a combined recipe
	if cart_recipes.count() == 1:
		# Single recipe - use its data
		recipe = cart_recipes[0].recipe
		title = recipe.name
		image_url = recipe.image_url or ''
		instructions = [step.description for step in recipe.steps.order_by('order')]
	else:
		# Multiple recipes - create combined title
		current_date = datetime.now().strftime('%Y-%m-%d')
		title = f"{current_date} - {request.user.username}"
		image_url = cart_recipes[0].recipe.image_url or '' if cart_recipes else ''
		instructions = [f"Prepare {cr.recipe.name}" for cr in cart_recipes]
	
	# Format ingredients for Instacart API
	ingredients = []
	for ingredient in to_buy:
		ingredients.append({
			'name': ingredient['name'],
			'display_text': ingredient['name'].title(),
			'measurements': [{
				'quantity': ingredient['quantity'],
				'unit': ingredient['unit'] or ''
			}]
		})
	
	payload = {
		'title': title,
		'image_url': image_url,
		'link_type': 'recipe',
		'instructions': instructions,
		'ingredients': ingredients,
		'landing_page_configuration': {
			'enable_pantry_items': enable_pantry_items
		}
	}
	
	try:
		logger.info(f'Making Instacart API request with {len(ingredients)} items')
		response = requests.post(
			'https://connect.dev.instacart.tools/idp/v1/products/recipe',
			headers={
				'Accept': 'application/json',
				'Content-Type': 'application/json',
				'Authorization': f'Bearer {api_key}'
			},
			json=payload,
			timeout=10
		)
		logger.info(f'Instacart API response status: {response.status_code}')

		if response.status_code != 200:
			logger.error(f'Instacart API error (status {response.status_code}): {response.text[:500]}')
			return handle_external_service_error("Instacart", _instacart_error_details(response)).to_response()

		data = response.json()
		# Try different possible URL field names
		recipe_url = (data.get('recipe_url') or data.get('url') or
		              data.get('link') or data.get('recipe_link') or
		              data.get('products_link_url') or data.get('recipe_page_url'))
	except requests.RequestException as e:
		logger.error(f'Instacart API connection error: {e}')
		return handle_external_service_error(
			"Instacart",
			"Unable to connect to Instacart API. Please check your internet connection and try again."
		).to_response()

	if not recipe_url:
		logger.error('Instacart API response did not include a URL')
		return handle_external_service_error("Instacart").to_response()

	# Record history only once Instacart has accepted the list
	OrderHistory.objects.create(
		user=data_user(request.user),
		instacart_url=recipe_url,
		items_data=payload,
		**_order_details(cart_recipes),
	)
	return Response({
		'success': True,
		'redirect_url': recipe_url,
		'message': f"Successfully created Instacart recipe with {len(ingredients)} items"
	})


@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'dates': {
					'type': 'array',
					'items': {'type': 'string', 'format': 'date'},
					'description': 'Array of dates in YYYY-MM-DD format'
				}
			},
			'required': ['dates']
		}
	},
	responses={201: {'description': 'Meal plans added to cart'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def add_meal_plans_to_cart(request):
	raw_dates = request.data.get('dates')
	if not isinstance(raw_dates, list) or len(raw_dates) > MAX_DAYS:
		return _invalid_dates(f"dates must be a list of at most {MAX_DAYS} YYYY-MM-DD dates.")
	dates = [_parse_date(d) for d in raw_dates]
	if None in dates:
		return _invalid_dates("Every date must be in YYYY-MM-DD format.")
	return _add_meal_plans(data_user(request.user), dates)


@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'start_date': {'type': 'string', 'format': 'date'},
				'end_date': {'type': 'string', 'format': 'date'}
			},
			'required': ['start_date', 'end_date']
		}
	},
	responses={201: {'description': 'Week of meal plans added to cart'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def add_week_to_cart(request):
	start_date = _parse_date(request.data.get('start_date'))
	end_date = _parse_date(request.data.get('end_date'))
	if not start_date or not end_date:
		return _invalid_dates("start_date and end_date are required in YYYY-MM-DD format.")
	days = (end_date - start_date).days + 1
	if not 1 <= days <= MAX_DAYS:
		return _invalid_dates(f"end_date must be on or after start_date, within {MAX_DAYS} days.")

	dates = [start_date + timedelta(days=i) for i in range(days)]
	return _add_meal_plans(data_user(request.user), dates)


@extend_schema(
	methods=['GET'],
	responses={200: OrderHistorySerializer(many=True)},
)
@extend_schema(tags=['Cart'])
@api_view(['GET'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
def order_history(request):
	"""Get user's order history"""
	orders = OrderHistory.objects.filter(user=data_user(request.user))
	serializer = OrderHistorySerializer(orders, many=True)
	return Response(serializer.data)


@extend_schema(
	methods=['POST'],
	responses={201: {'description': 'Order re-added to cart'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def reorder(request, order_id):
	"""Re-add a previous order to cart"""
	try:
		order = OrderHistory.objects.get(id=order_id, user=data_user(request.user))
	except OrderHistory.DoesNotExist:
		return Response({'error': 'Order not found'}, status=404)

	cart, _ = Cart.objects.get_or_create(user=data_user(request.user))
	added_recipes = []

	for recipe_name in order.recipe_names:
		# Orders only store names; if several recipes share one, use the newest.
		recipe = Recipe.objects.filter(name=recipe_name, user=data_user(request.user)).order_by('-date_added', '-id').first()
		if recipe is None:
			continue
		_, created = CartRecipe.objects.get_or_create(
			cart=cart, recipe=recipe, defaults={'serving_size': 1}
		)
		if created:
			add_ingredients_to_cart(cart, recipe, 1)
			added_recipes.append(recipe.name)

	return Response({
		'message': f'Re-added {len(added_recipes)} recipes to cart',
		'recipes': added_recipes
	}, status=201)


@extend_schema(
	methods=['POST'],
	responses={200: {'description': 'Price updated'}},
)
@extend_schema(tags=['Cart'])
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def set_order_price(request, order_id):
	"""Set the price for an order"""
	try:
		order = OrderHistory.objects.select_for_update().get(id=order_id, user=data_user(request.user))
	except OrderHistory.DoesNotExist:
		return Response({'error': 'Order not found'}, status=404)

	price = request.data.get('price')
	if price is None:
		return Response({'error': 'Price is required'}, status=400)

	new_price = _parse_decimal(price)
	if new_price is None or not 0 <= new_price < MAX_PRICE:
		return Response({'error': 'Invalid price format'}, status=400)
	new_price = new_price.quantize(Decimal('0.01'))

	_adjust_budget_spent(data_user(request.user), new_price - (order.total_price or 0))
	order.total_price = new_price
	order.save()
	return Response({'message': 'Price updated successfully'})


@extend_schema(
	methods=['DELETE'],
	responses={204: {'description': 'Order deleted'}},
)
@extend_schema(tags=['Cart'])
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@transaction.atomic
def delete_order(request, order_id):
	"""Delete an order from history"""
	try:
		order = OrderHistory.objects.select_for_update().get(id=order_id, user=data_user(request.user))
	except OrderHistory.DoesNotExist:
		return Response({'error': 'Order not found'}, status=404)

	if order.total_price:
		_adjust_budget_spent(data_user(request.user), -order.total_price)
	order.delete()
	return Response(status=204)
