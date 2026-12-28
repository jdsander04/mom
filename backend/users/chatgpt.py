"""Sign in with ChatGPT, so recipe extraction can use the user's own ChatGPT plan.

Follows OpenAI's flow for open-source and locally hosted tools:
https://developers.openai.com/siwc/token-sharing-open-source
OpenAI only redirects back to 127.0.0.1, so the user pastes the address they land on.
"""
import base64
import hashlib
import json
import logging
import os
import secrets
import uuid
from datetime import timedelta
from urllib.parse import parse_qs, urlencode, urlparse

import jwt
import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.authentication import NotApiKey
from core.error_handlers import APIError, ErrorCodes
from .models import ChatGPTAccount

logger = logging.getLogger(__name__)

ISSUER = 'https://auth.openai.com'
AUTHORIZE_URL = f'{ISSUER}/api/accounts/authorize'
TOKEN_URL = f'{ISSUER}/api/accounts/oauth/token'
REVOKE_URL = f'{ISSUER}/api/accounts/oauth/revoke'
JWKS_URL = f'{ISSUER}/.well-known/jwks.json'
API = 'https://api.openai.com/v1'
# Nothing listens here; only the address matters. Not Codex's port, which may be in use.
REDIRECT_URI = 'http://127.0.0.1:47823/auth/callback'
PLAN_SCOPE = 'chatgpt.tokens.use.direct'
SCOPES = f'openid profile email offline_access resource.invoke {PLAN_SCOPE}'


class ChatGPTError(Exception):
	"""A message safe to show the user."""


def _cipher():
	key = hashlib.sha256(b'chatgpt-tokens:' + settings.SECRET_KEY.encode()).digest()
	return Fernet(base64.urlsafe_b64encode(key))


def _seal(text):
	return _cipher().encrypt(text.encode()).decode() if text else ''


def _open(sealed):
	try:
		return _cipher().decrypt(sealed.encode()).decode() if sealed else ''
	except InvalidToken:  # SECRET_KEY changed: sign in again
		return ''


def _b64(raw):
	return base64.urlsafe_b64encode(raw).decode().rstrip('=')


def _host_id():
	"""Stable for this installation."""
	digest = hashlib.sha256(b'chatgpt-host:' + settings.SECRET_KEY.encode()).digest()
	return f'urn:uuid:{uuid.UUID(bytes=digest[:16], version=4)}'


def start(account):
	"""A fresh authorization URL; remembers what is needed to finish."""
	account.state, account.nonce, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(24), secrets.token_urlsafe(48)
	account.verifier = _seal(verifier)
	account.save()
	params = {
		'client_id': account.client_id or 'dynamic_agent_client',
		'ext_agent_host_id': _host_id(),
		'response_type': 'code',
		'redirect_uri': REDIRECT_URI,
		'scope': SCOPES,
		'resource': API,
		'state': account.state,
		'nonce': account.nonce,
		'code_challenge': _b64(hashlib.sha256(verifier.encode()).digest()),
		'code_challenge_method': 'S256',
	}
	if not account.client_id:
		params['agent_name_hint'] = 'Mom'
	return f'{AUTHORIZE_URL}?{urlencode(params)}'


def _token_request(data):
	try:
		response = requests.post(TOKEN_URL, data={**data, 'resource': API}, timeout=30)
		body = response.json()
	except (requests.RequestException, ValueError) as error:
		raise ChatGPTError('Could not reach OpenAI. Try again.') from error
	if response.status_code != 200:
		code = body.get('error') if isinstance(body, dict) else None
		code = code.get('code') if isinstance(code, dict) else code
		raise ChatGPTError(f'OpenAI refused the sign-in ({code or response.status_code}). Start again.')
	return body


def _identity(id_token, client_id, nonce):
	key = jwt.PyJWKClient(JWKS_URL).get_signing_key_from_jwt(id_token).key
	claims = jwt.decode(id_token, key, algorithms=['RS256'], audience=client_id, issuer=ISSUER, leeway=60)
	if claims.get('nonce') != nonce:
		raise ChatGPTError('That sign-in does not match this one. Start again.')
	return claims


def _store(account, tokens):
	account.access_token = _seal(tokens['access_token'])
	if tokens.get('refresh_token'):
		account.refresh_token = _seal(tokens['refresh_token'])
	account.expires_at = timezone.now() + timedelta(seconds=int(tokens.get('expires_in') or 3600))


def finish(account, pasted):
	"""Exchange the code in the pasted redirect address for tokens."""
	url = urlparse(pasted.strip())
	query = {k: v[0] for k, v in parse_qs(url.query).items()}
	if url.hostname != '127.0.0.1' or url.path != '/auth/callback':
		raise ChatGPTError('Paste the whole address, starting with http://127.0.0.1')
	if not account.state or not secrets.compare_digest(query.get('state', '').encode(), account.state.encode()):
		raise ChatGPTError('That address is from an older attempt. Start again.')
	if query.get('error'):
		raise ChatGPTError('Sign-in was not approved.')
	client_id = query.get('client_id') or account.client_id
	if not query.get('code') or not client_id or (account.client_id and client_id != account.client_id):
		raise ChatGPTError('That address is missing something. Start again.')
	tokens = _token_request({
		'grant_type': 'authorization_code', 'client_id': client_id, 'code': query['code'],
		'code_verifier': _open(account.verifier), 'redirect_uri': REDIRECT_URI,
	})
	try:
		claims = _identity(tokens['id_token'], client_id, account.nonce)
	except (KeyError, jwt.PyJWTError) as error:
		raise ChatGPTError('Could not verify the sign-in. Start again.') from error
	if PLAN_SCOPE not in str(tokens.get('scope', '')).split():
		raise ChatGPTError('Signed in, but ChatGPT plan use was not allowed.')
	account.client_id, account.email = client_id, str(claims.get('email', ''))[:254]
	account.state = account.nonce = account.verifier = account.last_error = ''
	_store(account, tokens)
	account.save()


def _access_token(user_id):
	"""A current access token, refreshing under a row lock because refresh tokens rotate."""
	with transaction.atomic():
		account = ChatGPTAccount.objects.select_for_update().filter(user_id=user_id).exclude(refresh_token='').first()
		if not account:
			return None
		if account.expires_at and account.expires_at - timezone.now() > timedelta(minutes=2):
			token = _open(account.access_token)
			if token:
				return token
		refresh = _open(account.refresh_token)
		if not refresh:
			return None
		tokens = _token_request({'grant_type': 'refresh_token', 'client_id': account.client_id, 'refresh_token': refresh})
		_store(account, tokens)
		account.save()
		return tokens['access_token']


def _responses_content(content):
	"""Chat-completions style user content as Responses API input parts."""
	if isinstance(content, str):
		return [{'type': 'input_text', 'text': content}]
	return [
		{'type': 'input_text', 'text': part['text']} if part['type'] == 'text' else
		{'type': 'input_image', 'image_url': part['image_url']['url'], 'detail': part['image_url'].get('detail', 'auto')}
		for part in content
	]


def _read_stream(response):
	text = []
	for line in response.iter_lines():
		if not line.startswith(b'data: ') or line == b'data: [DONE]':
			continue
		event = json.loads(line[6:])
		kind = event.get('type')
		if kind == 'response.output_text.delta':
			text.append(event.get('delta', ''))
		elif kind == 'response.completed':
			return ''.join(text)
		elif kind in ('response.failed', 'response.incomplete', 'error'):
			error = (event.get('response') or {}).get('error') or event.get('error') or event
			raise ChatGPTError(f"OpenAI: {error.get('code') or kind}")
	raise ChatGPTError('OpenAI ended the reply early.')


def complete(user_id, model, instructions, content, schema, timeout):
	"""The model's JSON text, billed to the user's plan. None if they have not connected one."""
	token = _access_token(user_id)
	if not token:
		return None
	try:
		response = requests.post(f'{API}/responses', headers={'Authorization': f'Bearer {token}'}, json={
			'model': model, 'instructions': instructions, 'store': False, 'stream': True,
			'input': [{'role': 'user', 'content': _responses_content(content)}],
			'text': {'format': {'type': 'json_schema', 'name': schema['name'], 'strict': True, 'schema': schema['schema']}},
			'reasoning': {'effort': 'low'},
		}, stream=True, timeout=timeout)
		with response:
			if response.status_code != 200:
				try:
					body = response.json()
					error = body.get('error') or {}
					detail = ' '.join(str(v) for v in (error.get('code'), error.get('param'), error.get('message') or body.get('detail')) if v)
				except (ValueError, AttributeError):
					detail = ''
				raise ChatGPTError(f'OpenAI returned {response.status_code}. {detail}'.strip()[:300])
			return _read_stream(response)
	except (requests.RequestException, ValueError) as error:
		raise ChatGPTError('Could not reach OpenAI.') from error


def note_result(user_id, error=''):
	ChatGPTAccount.objects.filter(user_id=user_id).update(last_error=error[:300])


def _test(user_id):
	"""One tiny structured request, so a problem shows at sign-in and not at the next import."""
	schema = {'name': 'check', 'schema': {
		'type': 'object', 'additionalProperties': False, 'required': ['ok'], 'properties': {'ok': {'type': 'boolean'}}}}
	try:
		complete(user_id, os.getenv('OPENAI_RECIPE_MODEL') or 'gpt-6-luna', 'Reply with ok true.', 'Check.', schema, 60)
		note_result(user_id)
	except ChatGPTError as error:
		note_result(user_id, str(error))


def disconnect(account):
	token = _open(account.refresh_token)
	if token:
		try:
			requests.post(REVOKE_URL, timeout=30, data={
				'token': token, 'token_type_hint': 'refresh_token', 'client_id': account.client_id}).raise_for_status()
		except requests.RequestException:
			logger.warning('Could not confirm that the ChatGPT sign-in was revoked')
	# The client registration is kept for next time.
	account.access_token = account.refresh_token = account.email = account.last_error = ''
	account.expires_at = None
	account.save()


def _status(account):
	connected = bool(account and _open(account.refresh_token))
	return Response({
		'connected': connected,
		'email': account.email if connected else '',
		'error': account.last_error if connected else '',
	})


def _failed(message):
	return APIError(error_code=ErrorCodes.INVALID_FIELD_VALUE, message="Invalid request", details=message).to_response()


# Always the signed-in person, never the household: a plan is only for its owner.
@extend_schema(methods=['GET'], responses={200: {'description': 'ChatGPT sign-in status'}})
@extend_schema(methods=['DELETE'], responses={200: {'description': 'Signed out'}})
@extend_schema(tags=['ChatGPT'])
@api_view(['GET', 'DELETE'])
@permission_classes([IsAuthenticated, NotApiKey])
def account_view(request):
	account = ChatGPTAccount.objects.filter(user=request.user).first()
	if request.method == 'DELETE' and account:
		disconnect(account)
	return _status(account)


@extend_schema(request=None, responses={200: {'description': 'The address to sign in at'}})
@extend_schema(tags=['ChatGPT'])
@api_view(['POST'])
@permission_classes([IsAuthenticated, NotApiKey])
def start_view(request):
	account, _ = ChatGPTAccount.objects.get_or_create(user=request.user)
	return Response({'url': start(account)})


@extend_schema(
	request={'application/json': {'type': 'object', 'properties': {'url': {'type': 'string'}}, 'required': ['url']}},
	responses={200: {'description': 'Signed in'}},
)
@extend_schema(tags=['ChatGPT'])
@api_view(['POST'])
@permission_classes([IsAuthenticated, NotApiKey])
def finish_view(request):
	url = request.data.get('url') if hasattr(request.data, 'get') else None
	account = ChatGPTAccount.objects.filter(user=request.user).first()
	if not account or not isinstance(url, str) or len(url) > 5000:
		return _failed('Start the sign-in first.')
	try:
		finish(account, url)
	except ChatGPTError as error:
		return _failed(str(error))
	_test(request.user.id)
	account.refresh_from_db()
	return _status(account)
