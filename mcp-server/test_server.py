"""Run: pip install -r requirements.txt && python -m unittest (from mcp-server/)."""
import json
import os
import socket
import subprocess
import sys
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx2
from mcp import Client
from mcp.client.streamable_http import streamable_http_client

# (method, path) -> (status, body); anything else is a 404
ROUTES = {
    ('GET', '/api/recipes/'): (200, {'recipes': [{'id': 7, 'name': 'Soup'}]}),
    ('POST', '/api/calendar/0/2026-12-26/'): (201, {'date': '2026-12-26'}),
    ('DELETE', '/api/cart/recipes/'): (204, None),
    ('GET', '/api/shopping-list/'): (200, {'items': [{'name': 'flour', 'walmart': None}], 'walmart_cart_url': 'u'}),
    ('PUT', '/api/shopping-list/walmart/'): (200, {'walmart_id': '10403017'}),
    ('GET', '/api/pantry/'): (401, {'detail': 'Invalid token.'}),
}
seen = []  # (method, path, authorization, body)


class FakeApi(BaseHTTPRequestHandler):
    def handle_request(self):
        body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        if self.path == '/api/oauth/whoami/':
            expired = 'expired' in self.headers.get('Authorization', '')
            self.send_response(401 if expired else 200)
            self.send_header('Content-Length', '0')
            return self.end_headers()
        seen.append((self.command, self.path, self.headers.get('Authorization'), json.loads(body or 'null')))
        status, data = ROUTES.get((self.command, self.path), (404, {'error': 'RESOURCE_NOT_FOUND'}))
        payload = b'' if data is None else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_request

    def log_message(self, *args):
        pass


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


class ServerTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        api = ThreadingHTTPServer(('127.0.0.1', 0), FakeApi)
        threading.Thread(target=api.serve_forever, daemon=True).start()
        cls.addClassCleanup(api.server_close)
        cls.addClassCleanup(api.shutdown)

        port = free_port()
        cls.url = f'http://127.0.0.1:{port}/mcp'
        env = {**os.environ, 'MOM_API_URL': f'http://127.0.0.1:{api.server_port}', 'MCP_PORT': str(port),
               'MCP_HOST': '127.0.0.1', 'MCP_ALLOWED_HOSTS': f'127.0.0.1:{port},mom.example'}
        process = subprocess.Popen([sys.executable, str(Path(__file__).with_name('server.py'))], env=env,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(process.wait)
        cls.addClassCleanup(process.terminate)
        for _ in range(100):
            try:
                socket.create_connection(('127.0.0.1', port), timeout=1).close()
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError('server did not start')

    def setUp(self):
        seen.clear()

    async def call(self, tool, arguments, key='mom_alice'):
        async with httpx2.AsyncClient(headers={'Authorization': f'Bearer {key}'}) as http:
            async with Client(streamable_http_client(self.url, http_client=http)) as client:
                return await client.call_tool(tool, arguments)

    async def test_lists_tools(self):
        async with httpx2.AsyncClient(headers={'Authorization': 'Bearer mom_alice'}) as http:
            async with Client(streamable_http_client(self.url, http_client=http)) as client:
                names = {tool.name for tool in (await client.list_tools()).tools}
        self.assertEqual(names, {
            'search_recipes', 'get_recipe', 'add_recipe', 'add_recipe_from_url', 'mark_recipe_made',
            'get_meal_plan', 'set_meal_plan', 'add_meal_plan_to_cart', 'add_recipe_to_cart',
            'remove_recipe_from_cart', 'get_shopping_list', 'check_off_items', 'list_pantry',
            'add_pantry_item', 'remove_pantry_item', 'save_order',
            'search_walmart', 'set_walmart_products', 'get_notes', 'save_notes',
        })

    async def test_forwards_each_callers_header(self):
        for key in ('mom_alice', 'mom_bob'):
            result = await self.call('search_recipes', {}, key)
            self.assertFalse(result.is_error, result.content)
            self.assertEqual(result.structured_content['recipes'][0]['name'], 'Soup')
        self.assertEqual([request[2] for request in seen], ['Bearer mom_alice', 'Bearer mom_bob'])

    async def test_set_meal_plan_stores_recipe_names(self):
        result = await self.call('set_meal_plan', {'day': '2026-12-26', 'dinner': [7]})
        self.assertFalse(result.is_error, result.content)
        self.assertEqual(seen[-1][3], {'dinner': [{'id': 7, 'name': 'Soup'}]})

    async def test_delete_with_empty_response(self):
        result = await self.call('remove_recipe_from_cart', {'recipe_id': 7})
        self.assertFalse(result.is_error, result.content)
        self.assertEqual(seen[-1][3], {'recipe_id': 7})

    async def test_api_error_reaches_the_agent(self):
        result = await self.call('list_pantry', {})
        self.assertTrue(result.is_error)
        self.assertIn('401', result.content[0].text)
        self.assertIn('Invalid token.', result.content[0].text)

    async def test_saves_only_products_for_listed_items(self):
        result = await self.call('set_walmart_products', {'products': [
            {'ingredient': 'Flour', 'product': '10403017', 'count': 2},
            {'ingredient': 'saffron', 'product': '10403017'}]})
        self.assertFalse(result.is_error, result.content)
        self.assertEqual([f['ingredient'] for f in result.structured_content['failed']], ['saffron'])
        saved = [request[3] for request in seen if request[0] == 'PUT']
        self.assertEqual([(body['name'], body['count']) for body in saved], [('Flour', 2)])

    def test_rejected_credential_gets_a_sign_in_challenge(self):
        for headers, sent_back in (({}, False), ({'Authorization': 'Bearer moat_expired'}, True)):
            response = httpx2.post(self.url, json={}, headers=headers)
            self.assertEqual(response.status_code, 401)
            self.assertIn('/.well-known/oauth-protected-resource/mcp', response.headers['www-authenticate'])
            self.assertEqual('invalid_token' in response.headers['www-authenticate'], sent_back)

    def test_rejects_missing_credential(self):
        for headers in ({}, {'Authorization': 'Basic abc'}, {'Authorization': 'Bearer'}):
            self.assertEqual(httpx2.post(self.url, json={}, headers=headers).status_code, 401)
        self.assertEqual(seen, [])

    def test_checks_host_and_origin(self):
        ping = {'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}
        headers = {'Authorization': 'Bearer mom_alice', 'Accept': 'application/json, text/event-stream'}
        def status(**extra):
            return httpx2.post(self.url, json=ping, headers={**headers, **extra}).status_code
        self.assertEqual(status(Host='mom.example'), 200)
        self.assertEqual(status(Host='evil.example'), 421)
        self.assertEqual(status(Origin='https://evil.example'), 403)


if __name__ == '__main__':
    unittest.main()
