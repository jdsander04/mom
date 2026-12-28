"""Sign in with ChatGPT: the pasted-address exchange and the plan-funded request."""
import json
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from users import chatgpt
from users.models import ChatGPTAccount


class ChatGPTSignInTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username='gpt', password='x')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def start(self):
        url = self.client.post('/api/chatgpt/start/').json()['url']
        return {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}

    def finish(self, address):
        return self.client.post('/api/chatgpt/finish/', {'url': address}, format='json')

    def sign_in(self):
        state = self.start()['state']
        tokens = {'access_token': 'access-1', 'refresh_token': 'refresh-1', 'id_token': 'id', 'expires_in': 3600,
                  'scope': 'openid chatgpt.tokens.use.direct'}
        with patch('users.chatgpt._token_request', return_value=tokens) as exchange, \
                patch('users.chatgpt._identity', return_value={'email': 'a@example.com'}), patch('users.chatgpt._test'):
            response = self.finish(f'http://127.0.0.1:47823/auth/callback?code=c&state={state}&client_id=oaiapp_1')
        return response, exchange

    def test_sign_in_stores_encrypted_tokens(self):
        first = self.start()
        self.assertEqual((first['client_id'], first['code_challenge_method']), ('dynamic_agent_client', 'S256'))
        response, exchange = self.sign_in()
        self.assertEqual(response.json(), {'connected': True, 'email': 'a@example.com', 'error': ''})
        self.assertEqual(exchange.call_args[0][0]['client_id'], 'oaiapp_1')
        account = ChatGPTAccount.objects.get(user=self.user)
        self.assertNotIn('refresh-1', account.refresh_token)
        self.assertEqual(self.start()['client_id'], 'oaiapp_1')

    def test_rejects_wrong_address_or_state(self):
        self.start()
        for address in ('https://evil.example/auth/callback?code=c', 'http://127.0.0.1:47823/auth/callback?code=c&state=x'):
            with patch('users.chatgpt._token_request') as exchange:
                self.assertEqual(self.finish(address).status_code, 400)
            exchange.assert_not_called()

    def test_request_is_streamed_with_the_users_token(self):
        self.sign_in()
        events = [{'type': 'response.output_text.delta', 'delta': '{"ok":'},
                  {'type': 'response.output_text.delta', 'delta': 'true}'}, {'type': 'response.completed'}]
        reply = MagicMock(status_code=200)
        reply.iter_lines.return_value = [b'data: ' + json.dumps(e).encode() for e in events]
        content = [{'type': 'text', 'text': 'read'}, {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,AA'}}]
        with patch('users.chatgpt.requests.post', return_value=reply) as post:
            text = chatgpt.complete(self.user.id, 'm', 'do', content, {'name': 'n', 'schema': {}}, 5)
        self.assertEqual(text, '{"ok":true}')
        self.assertEqual(post.call_args.kwargs['headers'], {'Authorization': 'Bearer access-1'})
        body = post.call_args.kwargs['json']
        self.assertEqual((body['store'], body['stream'], body['input'][0]['content'][1]['type']), (False, True, 'input_image'))

    def test_not_connected_uses_no_plan(self):
        self.assertIsNone(chatgpt.complete(self.user.id, 'm', 'do', 'x', {'name': 'n', 'schema': {}}, 5))
