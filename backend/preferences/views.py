from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema
import time

from .models import Preference

DIET_DB = ['Vegetarian', 'Vegan', 'Keto', 'Paleo', 'Low Carb', 'Mediterranean', 'Gluten Free']
INGREDIENT_DB = ['Peanut', 'Milk', 'Egg', 'Soy', 'Wheat', 'Shellfish', 'Tree Nut', 'Sesame']


def _query_list(db, q: str, limit: int = 6):
	s = (q or '').strip().lower()
	if not s:
		return db[:limit]
	return [x for x in db if s in x.lower()][:limit]


def _get_pref(request):
	return Preference.objects.get_or_create(user=request.user)[0]


def _is_item(item):
	"""Stored items are either a string or a {id, value} object."""
	if isinstance(item, dict):
		item = item.get('value')
	return isinstance(item, str)


def _matches(item, index, item_id):
	"""Objects are addressed by their id, plain strings by their position."""
	if isinstance(item, dict):
		return str(item.get('id')) == item_id
	return str(index) == item_id


def _add_item(request, field):
	data = request.data
	if isinstance(data, str):
		value, item_id = data, None
	elif isinstance(data, dict):
		value, item_id = data.get('value') or data.get('v'), data.get('id')
	else:
		value = item_id = None
	if not value or not isinstance(value, str):
		return Response({'error': 'Missing value'}, status=400)
	pref = _get_pref(request)
	items = getattr(pref, field)
	if items and isinstance(items[0], dict):
		items.append({'id': str(item_id or time.time()), 'value': value})
	else:
		items.append(value)
	pref.save()
	return Response({field: items})


def _update_item(request, field, item_id):
	pref = _get_pref(request)
	items = getattr(pref, field)
	for i, item in enumerate(items):
		if _matches(item, i, item_id):
			value = request.data.get('value') if isinstance(request.data, dict) else None
			if not isinstance(value, str):
				return Response({'error': 'Missing value'}, status=400)
			if isinstance(item, dict):
				item['value'] = value
			else:
				items[i] = value
			pref.save()
			return Response({field: items})
	return Response({'error': 'Item not found'}, status=404)


def _delete_item(request, field, item_id):
	pref = _get_pref(request)
	items = getattr(pref, field)
	remaining = [item for i, item in enumerate(items) if not _matches(item, i, item_id)]
	if len(remaining) == len(items):
		return Response({'error': 'Item not found'}, status=404)
	setattr(pref, field, remaining)
	pref.save()
	return Response({field: remaining})


@extend_schema(
	methods=['GET'],
	responses={200: {'description': 'User preferences'}}
)
@extend_schema(
	methods=['PUT'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'diets': {'type': 'array', 'items': {'type': 'string'}},
				'allergens': {'type': 'array', 'items': {'type': 'string'}}
			}
		}
	},
	responses={200: {'description': 'Preferences updated'}}
)
@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def preferences_view(request):
	pref = _get_pref(request)

	if request.method == 'PUT':
		# Replace both lists
		data = request.data
		if not isinstance(data, dict):
			return Response({'error': 'Invalid data'}, status=400)
		lists = {field: data.get(field, []) for field in ('diets', 'allergens')}
		for items in lists.values():
			if not isinstance(items, list) or not all(map(_is_item, items)):
				return Response({'error': 'diets and allergens must be lists of items'}, status=400)
		pref.diets, pref.allergens = lists['diets'], lists['allergens']
		pref.save()

	return Response({'diets': pref.diets, 'allergens': pref.allergens})


@extend_schema(
	methods=['GET'],
	responses={200: {'description': 'Diet suggestions'}}
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def diet_suggestions(request):
	q = request.query_params.get('q', '')
	return Response({'suggestions': _query_list(DIET_DB, q)})


@extend_schema(
	methods=['GET'],
	responses={200: {'description': 'Ingredient suggestions'}}
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def ingredient_suggestions(request):
	q = request.query_params.get('q', '')
	return Response({'suggestions': _query_list(INGREDIENT_DB, q)})


# CRUD endpoints for diets and allergens using small item objects { id, value }
@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'value': {'type': 'string'}
			},
			'required': ['value']
		}
	},
	responses={200: {'description': 'Diet added'}}
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def add_diet(request):
	return _add_item(request, 'diets')


@extend_schema(
	methods=['PATCH'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'value': {'type': 'string'}
			},
			'required': ['value']
		}
	},
	responses={200: {'description': 'Diet updated'}}
)
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_diet(request, item_id):
	return _update_item(request, 'diets', item_id)


@extend_schema(
	methods=['DELETE'],
	responses={200: {'description': 'Diet deleted'}}
)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_diet(request, item_id):
	return _delete_item(request, 'diets', item_id)


# Allergens CRUD
@extend_schema(
	methods=['POST'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'value': {'type': 'string'}
			},
			'required': ['value']
		}
	},
	responses={200: {'description': 'Allergen added'}}
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def add_allergen(request):
	return _add_item(request, 'allergens')


@extend_schema(
	methods=['PATCH'],
	request={
		'application/json': {
			'type': 'object',
			'properties': {
				'value': {'type': 'string'}
			},
			'required': ['value']
		}
	},
	responses={200: {'description': 'Allergen updated'}}
)
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_allergen(request, item_id):
	return _update_item(request, 'allergens', item_id)


@extend_schema(
	methods=['DELETE'],
	responses={200: {'description': 'Allergen deleted'}}
)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_allergen(request, item_id):
	return _delete_item(request, 'allergens', item_id)
