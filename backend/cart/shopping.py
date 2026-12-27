"""Shopping list and pantry endpoints."""
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.error_handlers import APIError, ErrorCodes, handle_not_found_error
from users.household import data_user
from .merge import merge, name_key
from .models import Cart, PantryItem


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
	return Response({'items': items, 'in_pantry': in_pantry})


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
