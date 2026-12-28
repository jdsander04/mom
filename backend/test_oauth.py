"""OAuth for connected apps: register, approve, exchange, use, refresh, revoke."""
import base64
import hashlib
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

REDIRECT = 'https://chatgpt.example/callback'
VERIFIER = 'v' * 64
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).decode().rstrip('=')


def bearer(token):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
    return client


class OAuthTests(TestCase):
    def setUp(self):
        cache.clear()
        user = get_user_model().objects.create_user(username='o', password='x')
        self.me = bearer(Token.objects.create(user=user).key)
        self.anyone = APIClient()
        self.client_id = self.anyone.post('/oauth/register', {'client_name': 'ChatGPT', 'redirect_uris': [REDIRECT]},
                                          format='json').json()['client_id']

    def approve(self, **changes):
        body = {'client_id': self.client_id, 'redirect_uri': REDIRECT, 'response_type': 'code', 'state': 's',
                'code_challenge': CHALLENGE, 'code_challenge_method': 'S256', 'allow': True, **changes}
        return self.me.post('/api/oauth/approve/', body, format='json')

    def code(self):
        return parse_qs(urlparse(self.approve().json()['redirect']).query)['code'][0]

    def exchange(self, code, **changes):
        return self.anyone.post('/oauth/token', {
            'grant_type': 'authorization_code', 'client_id': self.client_id, 'code': code,
            'code_verifier': VERIFIER, 'redirect_uri': REDIRECT, **changes})

    def test_full_flow_refresh_and_disconnect(self):
        code = self.code()
        self.assertEqual(self.exchange(code, code_verifier='w' * 64).status_code, 400)
        tokens = self.exchange(code).json()
        self.assertEqual(self.exchange(code).json()['error'], 'invalid_grant')
        app = bearer(tokens['access_token'])
        self.assertEqual(app.get('/api/shopping-list/').status_code, 200)
        self.assertEqual(app.get('/api/api-keys/').status_code, 403)

        refresh = {'grant_type': 'refresh_token', 'client_id': self.client_id, 'refresh_token': tokens['refresh_token']}
        renewed = self.anyone.post('/oauth/token', refresh).json()
        self.assertEqual(self.anyone.post('/oauth/token', refresh).status_code, 400)
        self.assertEqual(app.get('/api/shopping-list/').status_code, 401)

        grant = self.me.get('/api/oauth/grants/').json()[0]
        self.assertEqual(grant['name'], 'ChatGPT')
        self.me.delete(f"/api/oauth/grants/{grant['id']}/")
        self.assertEqual(bearer(renewed['access_token']).get('/api/shopping-list/').status_code, 401)

    def test_refuses_unsafe_requests(self):
        for uri in ('http://evil.example/cb', 'javascript:alert(1)'):
            self.assertEqual(self.anyone.post('/oauth/register', {'redirect_uris': [uri]}, format='json').status_code, 400)
        self.assertEqual(self.approve(redirect_uri='https://evil.example/cb').status_code, 400)
        self.assertEqual(self.approve(code_challenge_method='plain').status_code, 400)
        self.assertEqual(self.anyone.post('/api/oauth/approve/', {}).status_code, 401)
        self.assertIn('error=access_denied', self.approve(allow=False).json()['redirect'])

    def test_metadata(self):
        data = self.anyone.get('/.well-known/oauth-authorization-server').json()
        self.assertEqual(data['code_challenge_methods_supported'], ['S256'])
        self.assertTrue(self.anyone.get('/.well-known/oauth-protected-resource/mcp').json()['resource'].endswith('/mcp'))
