"""Household sharing: members act on the owner's data."""
import secrets

from django.db import transaction
from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from core.authentication import NotApiKey
from core.error_handlers import APIError, ErrorCodes, handle_not_found_error
from .models import User

# No 0/O or 1/I, so a code can be read out loud
CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'


def data_user(user):
	"""Whose recipes, cart, meal plan, pantry, orders and budget `user` works on."""
	return user.household_owner if user.household_owner_id else user


def household_users(user):
	"""Everyone in `user`'s household, including `user`."""
	owner = data_user(user)
	return User.objects.filter(Q(pk=owner.pk) | Q(household_owner=owner))


class InviteThrottle(UserRateThrottle):
	scope = 'household_invite'
	rate = '20/hour'


class JoinThrottle(UserRateThrottle):
	scope = 'household_join'
	rate = '10/hour'


def _error(message, details, status=400, code=ErrorCodes.RESOURCE_CONFLICT):
	return APIError(error_code=code, message=message, details=details, status_code=status).to_response()


def _person(user):
	return {'id': user.id, 'username': user.username}


def _household(user):
	owner = data_user(user)
	is_owner = owner.pk == user.pk
	return Response({
		'is_owner': is_owner,
		'owner': _person(owner),
		'members': [_person(m) for m in owner.household_members.order_by('username')],
		'invite_code': owner.invite_code if is_owner else None,
	})


def _owners_only():
	return _error('Permission denied', 'Only the household owner can do this.', 403, ErrorCodes.PERMISSION_DENIED)


@extend_schema(methods=['GET'], responses={200: {'description': 'Household'}})
@api_view(['GET'])
@permission_classes([IsAuthenticated, NotApiKey])
def household(request):
	return _household(request.user)


@extend_schema(methods=['POST'], responses={200: {'description': 'New invite code'}})
@api_view(['POST'])
@permission_classes([IsAuthenticated, NotApiKey])
@throttle_classes([InviteThrottle])
def household_invite(request):
	if request.user.household_owner_id:
		return _owners_only()
	code = ''.join(secrets.choice(CODE_ALPHABET) for _ in range(12))
	User.objects.filter(pk=request.user.pk).update(invite_code=code)
	return Response({'invite_code': code})


@extend_schema(methods=['POST'], responses={200: {'description': 'Joined'}})
@api_view(['POST'])
@permission_classes([IsAuthenticated, NotApiKey])
@throttle_classes([JoinThrottle])
@transaction.atomic
def household_join(request):
	code = request.data.get('code') if hasattr(request.data, 'get') else None
	if not isinstance(code, str) or not code.strip():
		return _error('Missing code', 'An invite code is required.', code=ErrorCodes.MISSING_REQUIRED_FIELD)
	code = code.strip().upper()

	owner_id = User.objects.filter(invite_code=code, is_active=True).values_list('pk', flat=True).first()
	if owner_id is None:
		return handle_not_found_error('Invite code').to_response()
	if owner_id == request.user.pk:
		return _error('Cannot join yourself', 'This is your own invite code.')

	# Lock both rows (in a fixed order) so two people can't join each other at once
	locked = {u.pk: u for u in User.objects.select_for_update().filter(
		pk__in=[owner_id, request.user.pk]).order_by('pk')}
	owner, user = locked[owner_id], locked[request.user.pk]
	if owner.invite_code != code or owner.household_owner_id:
		return handle_not_found_error('Invite code').to_response()
	if user.household_owner_id:
		return _error('Already in a household', 'Leave your current household before joining another.', 409)
	if user.household_members.exists():
		return _error('Household has members', 'Remove your household members before joining another household.', 409)

	user.household_owner = owner
	user.invite_code = None
	user.save(update_fields=['household_owner', 'invite_code'])
	return _household(user)


@extend_schema(methods=['POST'], responses={200: {'description': 'Left the household'}})
@api_view(['POST'])
@permission_classes([IsAuthenticated, NotApiKey])
def household_leave(request):
	user = request.user
	if not user.household_owner_id:
		return _error('Not a member', "You are not a member of someone else's household.")
	user.household_owner = None
	user.save(update_fields=['household_owner'])
	return _household(user)


@extend_schema(methods=['DELETE'], responses={204: {'description': 'Member removed'}})
@api_view(['DELETE'])
@permission_classes([IsAuthenticated, NotApiKey])
def household_member(request, user_id):
	if request.user.household_owner_id:
		return _owners_only()
	with transaction.atomic():
		if not request.user.household_members.filter(pk=user_id).update(household_owner=None):
			return handle_not_found_error('Household member', user_id).to_response()
		# Otherwise the removed person could use the old code to come straight back
		User.objects.filter(pk=request.user.pk).update(invite_code=None)
	return Response(status=204)
