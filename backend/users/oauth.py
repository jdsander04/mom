"""OAuth 2.1 for MCP clients that cannot send an API key, such as ChatGPT.

Public clients only: they register themselves, the user approves in the app, and
PKCE ties the code to the client that asked.
"""
import base64
import hashlib
import secrets
from datetime import timedelta
from urllib.parse import urlencode, urlparse

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import (
	api_view, authentication_classes, permission_classes, throttle_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from core.authentication import OAUTH_ACCESS_PREFIX, NotApiKey
from .account import _IPThrottle
from .models import ApiKey, OAuthClient, OAuthGrant

CODE_LIFE = timedelta(minutes=10)
ACCESS_LIFE = timedelta(hours=1)
REFRESH_LIFE = timedelta(days=90)


class RegisterThrottle(_IPThrottle):
	scope = 'oauth_register'
	rate = '30/hour'


def _oauth_error(error, description, status=400):
	return Response({'error': error, 'error_description': description}, status=status)


def _field(request, name):
	value = request.data.get(name) if hasattr(request.data, 'get') else None
	return value if isinstance(value, str) else ''


def _allowed_redirect(uri):
	if not isinstance(uri, str) or len(uri) > 500:
		return False
	url = urlparse(uri)
	if url.fragment or url.username or not url.hostname:
		return False
	return url.scheme == 'https' or (url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1'))


@extend_schema(exclude=True)
@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def server_metadata(request):
	base = settings.FRONTEND_URL
	return Response({
		'issuer': base,
		'authorization_endpoint': f'{base}/oauth/authorize',
		'token_endpoint': f'{base}/oauth/token',
		'registration_endpoint': f'{base}/oauth/register',
		'response_types_supported': ['code'],
		'grant_types_supported': ['authorization_code', 'refresh_token'],
		'code_challenge_methods_supported': ['S256'],
		'token_endpoint_auth_methods_supported': ['none'],
		'authorization_response_iss_parameter_supported': True,
	})


@extend_schema(exclude=True)
@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def resource_metadata(request):
	base = settings.FRONTEND_URL
	return Response({'resource': f'{base}/mcp', 'authorization_servers': [base], 'bearer_methods_supported': ['header']})


@extend_schema(exclude=True)
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
def register(request):
	"""Dynamic client registration (RFC 7591)."""
	data = request.data if hasattr(request.data, 'get') else {}
	uris, name = data.get('redirect_uris'), data.get('client_name')
	if not isinstance(uris, list) or not 1 <= len(uris) <= 10 or not all(map(_allowed_redirect, uris)):
		return _oauth_error('invalid_redirect_uri', 'redirect_uris must be https (or http on localhost).')
	# Registrations nobody approved are not worth keeping.
	OAuthClient.objects.filter(oauthgrant__isnull=True, created_at__lt=timezone.now() - timedelta(days=1)).delete()
	client = OAuthClient.objects.create(
		client_id=secrets.token_urlsafe(24), redirect_uris=uris,
		name=(name.strip()[:100] if isinstance(name, str) else '') or 'An app',
	)
	return Response({
		'client_id': client.client_id, 'client_name': client.name, 'redirect_uris': uris,
		'grant_types': ['authorization_code', 'refresh_token'], 'response_types': ['code'],
		'token_endpoint_auth_method': 'none',
	}, status=201)


def _client_for(client_id, redirect_uri):
	client = OAuthClient.objects.filter(client_id=client_id).first()
	return client if client and redirect_uri in client.redirect_uris else None


# Approving needs the user's own login, never an API key or another app's token.
@extend_schema(exclude=True)
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated, NotApiKey])
def approve(request):
	"""GET describes who is asking; POST answers, returning where to send the browser."""
	source = request.query_params if request.method == 'GET' else request.data
	value = lambda name: source.get(name) if isinstance(source.get(name), str) else ''
	redirect_uri = value('redirect_uri')
	client = _client_for(value('client_id'), redirect_uri)
	if not client:
		return _oauth_error('invalid_client', 'This app is not registered. Start connecting again from the app.')
	if request.method == 'GET':
		return Response({'name': client.name, 'host': urlparse(redirect_uri).netloc})

	answer = {'state': value('state'), 'iss': settings.FRONTEND_URL}
	if source.get('allow') is True:
		challenge = value('code_challenge')
		if value('response_type') != 'code' or value('code_challenge_method') != 'S256' or not 43 <= len(challenge) <= 128:
			return _oauth_error('invalid_request', 'The app must use the authorization code flow with PKCE (S256).')
		code = secrets.token_urlsafe(32)
		OAuthGrant.objects.create(
			user=request.user, client=client, redirect_uri=redirect_uri, code_challenge=challenge,
			code_hash=ApiKey.hash(code), code_expires_at=timezone.now() + CODE_LIFE,
		)
		answer = {'code': code, **answer}
	else:
		answer = {'error': 'access_denied', **answer}
	separator = '&' if urlparse(redirect_uri).query else '?'
	return Response({'redirect': redirect_uri + separator + urlencode({k: v for k, v in answer.items() if v})})


def _issue(grant):
	access = OAUTH_ACCESS_PREFIX + secrets.token_urlsafe(32)
	refresh = 'mort_' + secrets.token_urlsafe(32)
	now = timezone.now()
	grant.code_hash, grant.code_expires_at = '', None
	grant.access_hash, grant.access_expires_at = ApiKey.hash(access), now + ACCESS_LIFE
	grant.refresh_hash, grant.refresh_expires_at = ApiKey.hash(refresh), now + REFRESH_LIFE
	grant.save()
	response = Response({
		'access_token': access, 'token_type': 'Bearer', 'expires_in': int(ACCESS_LIFE.total_seconds()),
		'refresh_token': refresh,
	})
	response['Cache-Control'] = 'no-store'
	return response


@extend_schema(exclude=True)
@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
@transaction.atomic
def token(request):
	grant_type, client_id = _field(request, 'grant_type'), _field(request, 'client_id')
	grants = OAuthGrant.objects.select_for_update().filter(client__client_id=client_id, user__is_active=True)
	if grant_type == 'authorization_code':
		code, verifier = _field(request, 'code'), _field(request, 'code_verifier')
		grant = code and grants.filter(code_hash=ApiKey.hash(code), code_expires_at__gt=timezone.now()).first()
		challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
		if (not grant or grant.redirect_uri != _field(request, 'redirect_uri')
				or not secrets.compare_digest(challenge.encode(), grant.code_challenge.encode())):
			return _oauth_error('invalid_grant', 'The code is invalid or has expired.')
		return _issue(grant)
	if grant_type == 'refresh_token':
		refresh = _field(request, 'refresh_token')
		grant = refresh and grants.filter(refresh_hash=ApiKey.hash(refresh), refresh_expires_at__gt=timezone.now()).first()
		if not grant:
			return _oauth_error('invalid_grant', 'The refresh token is invalid or has expired.')
		return _issue(grant)
	return _oauth_error('unsupported_grant_type', 'Use authorization_code or refresh_token.')


def _connected(user):
	# A grant whose code was never exchanged is not a connection.
	return OAuthGrant.objects.filter(user=user, refresh_expires_at__gt=timezone.now())


@extend_schema(exclude=True)
@api_view(['GET'])
@permission_classes([IsAuthenticated, NotApiKey])
def grants(request):
	return Response([
		{'id': g.id, 'name': g.client.name, 'created_at': g.created_at}
		for g in _connected(request.user).select_related('client').order_by('id')
	])


@extend_schema(exclude=True)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated, NotApiKey])
def grant_detail(request, grant_id):
	OAuthGrant.objects.filter(id=grant_id, user=request.user).delete()
	return Response(status=204)


@extend_schema(exclude=True)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def whoami(request):
	"""Lets the MCP server tell a live credential from an expired one."""
	return Response({'username': request.user.username})
