"""API keys for AI agents, and password reset."""
import logging

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework.authtoken.models import Token
from rest_framework.decorators import (
	api_view, authentication_classes, permission_classes, throttle_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle

from core.authentication import NotApiKey
from core.error_handlers import APIError, ErrorCodes, handle_not_found_error
from .models import ApiKey, OAuthGrant, User

logger = logging.getLogger(__name__)


def _invalid(message, details, **kwargs):
	return APIError(error_code=ErrorCodes.INVALID_FIELD_VALUE, message=message, details=details, **kwargs).to_response()


def _string(request, field):
	value = request.data.get(field) if hasattr(request.data, 'get') else None
	return value if isinstance(value, str) else ''


@extend_schema(methods=['GET'], responses={200: {'description': 'API keys'}})
@extend_schema(
	methods=['POST'],
	request={'application/json': {'type': 'object', 'properties': {'name': {'type': 'string'}}, 'required': ['name']}},
	responses={201: {'description': 'API key, shown only once'}},
)
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated, NotApiKey])
def api_keys(request):
	if request.method == 'GET':
		return Response(list(ApiKey.objects.filter(user=request.user).order_by('id')
			.values('id', 'name', 'created_at', 'last_used_at')))
	name = _string(request, 'name').strip()
	if not 1 <= len(name) <= 100:
		return _invalid('Invalid name', 'A name of 1 to 100 characters is required.')
	api_key, key = ApiKey.create(request.user, name)
	return Response({'id': api_key.id, 'name': api_key.name, 'key': key}, status=201)


@extend_schema(methods=['DELETE'], responses={204: {'description': 'API key revoked'}})
@api_view(['DELETE'])
@permission_classes([IsAuthenticated, NotApiKey])
def api_key_detail(request, key_id):
	if not ApiKey.objects.filter(id=key_id, user=request.user).delete()[0]:
		return handle_not_found_error('API key', key_id).to_response()
	return Response(status=204)


class _IPThrottle(SimpleRateThrottle):
	def get_cache_key(self, request, view):
		return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class ResetRequestThrottle(_IPThrottle):
	scope = 'password_reset'
	rate = '5/hour'


class ResetConfirmThrottle(_IPThrottle):
	scope = 'password_reset_confirm'
	rate = '20/hour'


def reset_url(user):
	uid = urlsafe_base64_encode(force_bytes(user.pk))
	return f'{settings.FRONTEND_URL}/reset-password?uid={uid}&token={default_token_generator.make_token(user)}'


@extend_schema(
	methods=['POST'],
	request={'application/json': {'type': 'object', 'properties': {'email': {'type': 'string'}}}},
	responses={200: {'description': 'Always succeeds'}},
)
@api_view(['POST'])
# No authentication: a stale token in the browser must not block a reset
@authentication_classes([])
@permission_classes([AllowAny, NotApiKey])
@throttle_classes([ResetRequestThrottle])
def password_reset(request):
	from .tasks import send_password_reset

	email = _string(request, 'email').strip()
	if email:
		# The lookup happens in the worker, so timing doesn't reveal which emails exist
		try:
			send_password_reset.apply_async(args=[email], retry=False)
		except Exception:
			logger.exception('Could not queue password reset email')
	return Response({'message': 'If that email belongs to an account, a reset link has been sent.'})


@extend_schema(
	methods=['POST'],
	request={'application/json': {'type': 'object', 'properties': {
		'uid': {'type': 'string'}, 'token': {'type': 'string'}, 'password': {'type': 'string'}}}},
	responses={200: {'description': 'Password changed'}},
)
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny, NotApiKey])
@throttle_classes([ResetConfirmThrottle])
@transaction.atomic
def password_reset_confirm(request):
	try:
		pk = int(urlsafe_base64_decode(_string(request, 'uid')).decode())
		user = User.objects.select_for_update().get(pk=pk, is_active=True)
	except (ValueError, TypeError, OverflowError, User.DoesNotExist):
		user = None
	if user is None or not default_token_generator.check_token(user, _string(request, 'token')):
		return _invalid('Invalid reset link', 'This reset link is invalid or has expired.')

	password = _string(request, 'password')
	if not password:
		return _invalid('Missing password', 'A new password is required.')
	try:
		validate_password(password, user)
	except ValidationError as e:
		return _invalid('Password too weak', ' '.join(e.messages), field_errors={'password': e.messages})

	user.set_password(password)
	user.save(update_fields=['password'])
	Token.objects.filter(user=user).delete()
	ApiKey.objects.filter(user=user).delete()
	OAuthGrant.objects.filter(user=user).delete()
	return Response({'message': 'Password changed. Please log in again.'})
