"""Shopping list and pantry endpoints."""
import logging
import re

import requests
from django.conf import settings
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.error_handlers import APIError, ErrorCodes, handle_not_found_error
from users.household import data_user
from .merge import merge, name_key
from .models import AssistantNotes, Cart, PantryItem, WalmartProduct

logger = logging.getLogger(__name__)

WALMART_IMAGE = re.compile(r'https://[a-z0-9.-]+\.walmartimages\.com/\S{1,400}')


def _product_details(data):
	"""The picked product's name, price and picture, keeping only what is safe to show back."""
	title, price, image = data.get('title'), data.get('price'), data.get('image')
	count = data.get('count')
	return {
		'count': count if type(count) is int and 1 <= count <= 99 else 1,
		'title': title[:200] if isinstance(title, str) else '',
		'price': round(price, 2) if type(price) in (int, float) and 0 <= price < 100000 else None,
		'image': image if isinstance(image, str) and WALMART_IMAGE.fullmatch(image) else '',
	}

# A bare item id, or a walmart.com product page address, which ends in it
WALMART_PRODUCT = re.compile(r'(?:(?:https?://)?(?:www\.|business\.)?walmart\.com/ip/(?:[^/?#\s]+/)?)?(\d{5,20})/?(?:[?#]\S*)?')


def shopping_list(owner):
	"""(rows to buy, rows already in the pantry) for the household owned by `owner`."""
	cart, _ = Cart.objects.get_or_create(user=owner)
	rows = merge(cart.items.order_by('id').values('id', 'name', 'quantity', 'unit', 'checked'))
	pantry = {name_key(name) for name in PantryItem.objects.filter(user=owner).values_list('name', flat=True)}
	items = [r for r in rows if name_key(r['name']) not in pantry]
	return items, [r for r in rows if name_key(r['name']) in pantry]


def _invalid(details):
	return APIError(error_code=ErrorCodes.INVALID_FIELD_VALUE, message="Invalid request", details=details).to_response()


@extend_schema(methods=['GET'], responses={200: {'description': 'Merged shopping list'}})
@extend_schema(
	methods=['PATCH'],
	request={'application/json': {'type': 'object', 'properties': {
		'item_ids': {'type': 'array', 'items': {'type': 'integer'}}, 'checked': {'type': 'boolean'}}}},
	responses={200: {'description': 'Updated shopping list'}},
)
@extend_schema(tags=['Cart'])
@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def shopping_list_view(request):
	owner = data_user(request.user)
	if request.method == 'PATCH':
		data = request.data if hasattr(request.data, 'get') else {}
		ids, checked = data.get('item_ids'), data.get('checked')
		if (not isinstance(ids, list) or not 0 < len(ids) <= 1000
				or not all(type(i) is int and 0 < i < 2**63 for i in ids) or not isinstance(checked, bool)):
			return _invalid('item_ids must be a list of item ids and checked must be true or false.')
		cart, _ = Cart.objects.get_or_create(user=owner)
		items = cart.items.filter(id__in=ids)
		if items.count() != len(set(ids)):
			return handle_not_found_error('Cart item').to_response()
		items.update(checked=checked)
	items, in_pantry = shopping_list(owner)
	saved = {p.ingredient: p for p in WalmartProduct.objects.filter(user=owner)}
	for row in items:
		product = saved.get(name_key(row['name']))
		row['walmart'] = product and {
			'item_id': product.item_id, 'title': product.title, 'image': product.image, 'count': product.count,
			'price': None if product.price is None else float(product.price),
		}
	# One entry per product, even when an ingredient is listed in two units.
	counts = {row['walmart']['item_id']: row['walmart']['count'] for row in items if row['walmart']}
	cart_url = counts and 'https://www.walmart.com/sc/cart/addToCart?items=' + ','.join(
		f'{item_id}_{n}' if n > 1 else item_id for item_id, n in counts.items())
	return Response({'items': items, 'in_pantry': in_pantry, 'walmart_cart_url': cart_url or None})


@extend_schema(
	methods=['PUT'],
	request={'application/json': {'type': 'object', 'properties': {
		'name': {'type': 'string'}, 'product': {'type': 'string', 'description': 'Walmart product link or id; empty forgets it'}},
		'required': ['name', 'product']}},
	responses={200: {'description': 'Saved'}},
)
@extend_schema(tags=['Cart'])
@api_view(['PUT'])
@permission_classes([IsAuthenticated])
def walmart_product(request):
	owner = data_user(request.user)
	data = request.data if hasattr(request.data, 'get') else {}
	name, product = data.get('name'), data.get('product')
	key = name_key(name) if isinstance(name, str) else ''
	if not key or len(key) > 255 or not isinstance(product, str):
		return _invalid('name and product are required.')
	if not product.strip():
		WalmartProduct.objects.filter(user=owner, ingredient=key).delete()
		return Response({'walmart_id': None})
	match = WALMART_PRODUCT.fullmatch(product.strip())
	if not match:
		return _invalid('Paste the address of a walmart.com product page.')
	WalmartProduct.objects.update_or_create(user=owner, ingredient=key, defaults={'item_id': match[1], **_product_details(data)})
	return Response({'walmart_id': match[1]})


@extend_schema(methods=['GET'], responses={200: {'description': 'Pantry items'}})
@extend_schema(
	methods=['POST'],
	request={'application/json': {'type': 'object', 'properties': {'name': {'type': 'string'}}, 'required': ['name']}},
	responses={201: {'description': 'Pantry item added'}},
)
@extend_schema(tags=['Pantry'])
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def pantry(request):
	owner = data_user(request.user)
	items = PantryItem.objects.filter(user=owner).order_by('name', 'id')
	if request.method == 'GET':
		return Response(list(items.values('id', 'name')))
	name = request.data.get('name') if hasattr(request.data, 'get') else None
	name = ' '.join(name.split()) if isinstance(name, str) else ''
	if not name_key(name) or len(name) > 255:
		return _invalid('name is required, at most 255 characters.')
	existing = next((i for i in items if name_key(i.name) == name_key(name)), None)
	item = existing or PantryItem.objects.create(user=owner, name=name)
	return Response({'id': item.id, 'name': item.name}, status=200 if existing else 201)


@extend_schema(methods=['DELETE'], responses={204: {'description': 'Pantry item removed'}})
@extend_schema(tags=['Pantry'])
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def pantry_item(request, item_id):
	if not PantryItem.objects.filter(id=item_id, user=data_user(request.user)).delete()[0]:
		return handle_not_found_error('Pantry item', item_id).to_response()
	return Response(status=204)


@extend_schema(methods=['GET'], responses={200: {'description': 'Walmart products matching ?name='}})
@extend_schema(tags=['Cart'])
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def walmart_search(request):
	name = ' '.join(request.query_params.get('name', '').split())
	if not name or len(name) > 255:
		return _invalid('name is required, at most 255 characters.')
	if not settings.SERPAPI_KEY:
		return APIError(error_code=ErrorCodes.EXTERNAL_SERVICE_UNAVAILABLE,
			message='Product search is not set up on this server.', status_code=503).to_response()
	params = {'engine': 'walmart', 'query': name, 'api_key': settings.SERPAPI_KEY}
	if settings.WALMART_STORE_ID:
		params['store_id'] = settings.WALMART_STORE_ID
	try:
		response = requests.get('https://serpapi.com/search.json', params=params, timeout=30)
		response.raise_for_status()
		results = response.json().get('organic_results') or []
	except (requests.RequestException, ValueError) as error:
		# The exception text holds the request URL, and with it the key: log only its type and status.
		status = getattr(getattr(error, 'response', None), 'status_code', None)
		logger.warning('Walmart search failed: %s %s', type(error).__name__, status)
		return APIError(error_code=ErrorCodes.EXTERNAL_SERVICE_ERROR, status_code=502,
			message='This month\'s searches are used up.' if status == 429 else 'Product search failed. Try again.').to_response()
	products = [{
		'item_id': str(r['us_item_id']),
		'name': r.get('title') or '',
		'price': (r.get('primary_offer') or {}).get('offer_price'),
		'image': r.get('thumbnail') or '',
	} for r in results if str(r.get('us_item_id', '')).isdigit()]
	# The store brand is usually the everyday buy, so list it first (the sort keeps Walmart's order otherwise).
	products.sort(key=lambda p: 'great value' not in p['name'].lower())
	return Response(products[:8])


@extend_schema(methods=['GET'], responses={200: {'description': 'The household\'s assistant notes'}})
@extend_schema(
	methods=['PUT'],
	request={'application/json': {'type': 'object', 'properties': {'text': {'type': 'string'}}, 'required': ['text']}},
	responses={200: {'description': 'Notes replaced'}},
)
@extend_schema(tags=['Assistant'])
@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def assistant_notes(request):
	owner = data_user(request.user)
	if request.method == 'PUT':
		text = request.data.get('text') if hasattr(request.data, 'get') else None
		if not isinstance(text, str) or len(text) > 20000:
			return _invalid('text is required, at most 20000 characters.')
		AssistantNotes.objects.update_or_create(user=owner, defaults={'text': text})
	notes = AssistantNotes.objects.filter(user=owner).first()
	return Response({'text': notes.text if notes else ''})
