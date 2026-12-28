"""Household, API keys, password reset, shopping list, warnings and tags."""
import re
from io import StringIO
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from django.core import mail
from django.core.cache import cache
from django.core.management import call_command
from django.test import SimpleTestCase, override_settings
from rest_framework.authtoken.models import Token

from cart.merge import aisle, merge, name_key, normalize_unit
from cart.models import CartItem, PantryItem
from cart.order_models import OrderHistory
from health.models import Budget
from meal_calendar.models import MealPlan
from recipes.models import Ingredient, Recipe
from test_api import Base as ApiBase
from users.models import ApiKey, User


def items(*rows):
    return [{'id': i, 'name': n, 'quantity': q, 'unit': u, 'checked': False}
            for i, (n, q, u) in enumerate(rows, 1)]


class MergeTests(SimpleTestCase):
    def rows(self, *rows):
        return [(r['name'], r['quantity'], r['unit']) for r in merge(items(*rows))]

    def test_units_convert_within_a_family_only(self):
        self.assertEqual(self.rows(('milk', 1, 'cup'), ('Milk', 8, 'tablespoons')), [('milk', 1.5, 'cup')])
        self.assertEqual(self.rows(('flour', 1, 'lb'), ('flour', 8, 'ounces')), [('flour', 1.5, 'lb')])
        self.assertEqual(self.rows(('oil', 2, 'tsp'), ('oil', 1, 'T')), [('oil', 1.667, 'tbsp')])
        self.assertEqual(len(self.rows(('milk', 1, 'cup'), ('milk', 8, 'oz'))), 2)
        self.assertEqual(self.rows(('water', 1, 'fluid_ounce'), ('water', 1, 'fl. oz.')), [('water', 2.0, 'fl oz')])

    def test_unknown_units_merge_only_with_themselves(self):
        self.assertEqual(self.rows(('garlic', 2, 'clove'), ('garlic', 1, 'cloves')), [('garlic', 3.0, 'clove')])
        self.assertEqual(len(self.rows(('garlic', 2, 'clove'), ('garlic', 1, 'head'), ('garlic', 1, ''))), 3)
        self.assertEqual(self.rows(('egg', 2, ''), ('eggs', 1, 'each')), [('eggs', 3.0, 'each')])

    def test_names_and_aisles(self):
        for plural, one in (('Tomatoes', 'tomato'), ('berries', 'berry'), ('cookies', 'cookie'), ('peaches', 'peach')):
            self.assertEqual(name_key(plural), name_key(one))
        self.assertEqual(name_key('hummus'), 'hummus')
        self.assertEqual(normalize_unit('t'), 'tsp')
        for name, expected in (('chicken broth', 'Canned & Jarred'), ('chicken breasts', 'Meat & Seafood'),
                               ('garlic powder', 'Spices & Baking'), ('bell peppers', 'Produce'),
                               ('frozen peas', 'Frozen'), ('unobtainium', 'Other')):
            self.assertEqual(aisle(name), expected, name)


class Base(ApiBase):
    def setUp(self):
        super().setUp()
        cache.clear()  # throttle counters
        self.bob_token = Token.objects.create(user=self.other)

    def auth(self, token):
        key = getattr(token, 'key', token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {key}')

    def post(self, url, data=None):
        return self.client.post(url, data or {}, format='json')

    def patch_(self, url, data):
        return self.client.patch(url, data, format='json')

    def join_bob(self):
        self.auth(self.token)
        code = self.post('/api/household/invite/').json()['invite_code']
        self.auth(self.bob_token)
        response = self.post('/api/household/join/', {'code': code.lower()})
        self.assertEqual(response.status_code, 200, response.content)
        self.auth(self.token)
        return code


class HouseholdTests(Base):
    def make_data(self):
        recipe = self.make_recipe()
        self.add_to_cart(recipe)
        self.post(self._meal_url('2026-01-05'), {'dinner': [{'id': recipe.id}]})
        self.post('/api/pantry/', {'name': 'Salt'})
        self.post('/api/health/budget/', {'weekly_budget': 100})
        order = OrderHistory.objects.create(user=self.user, items_data={}, recipe_names=['Pancakes'],
                                            nutrition_data={'calories': 5})
        self.patch_(f'/api/recipes/{recipe.id}/', {'tags': ['secret'], 'favorite': True})
        self.post(f'/api/recipes/{recipe.id}/made/')
        return recipe, order

    def assert_no_access(self, recipe, order):
        """What an outsider must not be able to see or change."""
        item = CartItem.objects.filter(cart__user=self.user).first()
        pantry = PantryItem.objects.get(user=self.user)
        url = f'/api/recipes/{recipe.id}/'
        get = lambda path: self.client.get(path).json()
        self.assertEqual(get('/api/recipes/')['recipes'], [])
        self.assertEqual(get('/api/recipes/search/?q=pancakes')['results'], [])
        self.assertEqual(get('/api/cart/')['recipes'], [])
        self.assertEqual(get('/api/shopping-list/'), {'items': [], 'in_pantry': [], 'walmart_cart_url': None})
        self.assertEqual(get('/api/pantry/'), [])
        self.assertEqual(get('/api/cart/order-history/'), [])
        self.assertEqual(get(self._meal_url('2026-01-05').rsplit('/', 2)[0] + '/')['meal_plans'], [])
        self.assertEqual(float(get('/api/health/budget/')['weekly_budget']), 0)
        self.assertEqual(get('/api/health/nutrition-totals/')['totals'], {})
        detail = get(url)  # readable by design (popular recipes), but nothing personal
        self.assertEqual((detail['tags'], detail['favorite'], detail['last_made_at']), ([], False, None))

        made_at = Recipe.objects.get(id=recipe.id).last_made_at
        self.assertIsNone(self.post(url + 'made/').json()['last_made_at'])
        self.assertEqual(Recipe.objects.get(id=recipe.id).last_made_at, made_at)
        self.assertEqual(self.patch_(url, {'name': 'Stolen'}).status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.assertEqual(self.add_to_cart(recipe).status_code, 404)
        self.assertEqual(self.post('/api/cart/items/', {
            'recipe_id': recipe.id, 'ingredient_id': recipe.ingredients.get().id}).status_code, 404)
        self.assertEqual(self.patch_('/api/cart/items/', {'item_id': item.id, 'quantity': 9}).status_code, 400)
        self.assertEqual(self.patch_('/api/shopping-list/', {'item_ids': [item.id], 'checked': True}).status_code, 404)
        self.assertEqual(self.client.delete(f'/api/pantry/{pantry.id}/').status_code, 404)
        self.assertEqual(self.post(f'/api/cart/reorder/{order.id}/').status_code, 404)
        self.assertEqual(self.post(f'/api/cart/order-history/{order.id}/set-price/', {'price': 1}).status_code, 404)
        self.assertEqual(self.client.delete(f'/api/cart/order-history/{order.id}/delete/').status_code, 404)
        self.post('/api/cart/week/', {'start_date': '2026-01-05', 'end_date': '2026-01-05'})
        self.assertEqual(get('/api/cart/')['recipes'], [])
        item.refresh_from_db()
        self.assertEqual((float(item.quantity), item.checked), (2.0, False))

    def test_outsider_has_no_access(self):
        recipe, order = self.make_data()
        self.auth(self.bob_token)
        self.assert_no_access(recipe, order)

    def test_member_shares_everything_and_loses_it_on_leaving(self):
        recipe, order = self.make_data()
        self.join_bob()
        self.auth(self.bob_token)
        get = lambda path: self.client.get(path).json()
        self.assertEqual(get('/api/recipes/')['recipes'][0]['tags'], ['secret'])
        self.assertEqual(len(get('/api/recipes/search/?q=pancakes')['results']), 1)
        self.assertEqual(get('/api/cart/')['recipes'][0]['recipe_id'], recipe.id)
        self.assertEqual(get('/api/pantry/')[0]['name'], 'Salt')
        self.assertEqual(len(get('/api/cart/order-history/')), 1)
        self.assertEqual(float(get('/api/health/budget/')['weekly_budget']), 100)
        self.assertEqual(get('/api/health/nutrition-totals/')['totals'], {'calories': 5.0})
        self.assertEqual(self.patch_(f'/api/recipes/{recipe.id}/', {'name': 'Crepes'}).status_code, 200)
        self.assertEqual(self.post(f'/api/cart/order-history/{order.id}/set-price/', {'price': 3}).status_code, 200)
        self.assertEqual(float(Budget.objects.get(user=self.user).spent), 3)
        self.assertEqual(self.make_recipe().user, self.user)
        self.assertEqual(MealPlan.objects.get().user, self.user)
        self.assertEqual(self.client.get('/api/household/').json(), {
            'is_owner': False, 'owner': {'id': self.user.id, 'username': 'alice'},
            'members': [{'id': self.other.id, 'username': 'bob'}], 'invite_code': None})

        self.assertEqual(self.post('/api/household/leave/').status_code, 200)
        Recipe.objects.exclude(id=recipe.id).delete()
        self.assert_no_access(recipe, order)

    def test_members_own_data_is_hidden_then_returns(self):
        self.auth(self.bob_token)
        mine = self.make_recipe()
        self.join_bob()
        self.auth(self.bob_token)
        self.assertEqual(self.client.get('/api/recipes/').json()['recipes'], [])
        self.assertEqual(self.patch_(f'/api/recipes/{mine.id}/', {'name': 'x'}).status_code, 403)
        self.post('/api/household/leave/')
        self.assertEqual(self.client.get('/api/recipes/').json()['recipes'][0]['id'], mine.id)

    def test_join_rules(self):
        carol = User.objects.create_user(username='carol', password='s3cret-pass!')
        carol_token = Token.objects.create(user=carol)
        code = self.join_bob()
        self.assertEqual(self.post('/api/household/join/', {'code': code}).status_code, 400)  # yourself
        self.assertEqual(self.post('/api/household/leave/').status_code, 400)  # owner can't leave
        self.auth(carol_token)
        carol_code = self.post('/api/household/invite/').json()['invite_code']
        self.auth(self.token)  # owner with members joining elsewhere
        self.assertEqual(self.post('/api/household/join/', {'code': carol_code}).status_code, 409)
        self.auth(self.bob_token)  # already a member
        self.assertEqual(self.post('/api/household/join/', {'code': carol_code}).status_code, 409)
        self.assertEqual(self.post('/api/household/invite/').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/household/members/{self.other.id}/').status_code, 403)
        self.auth(carol_token)  # can't remove another household's member
        self.assertEqual(self.client.delete(f'/api/household/members/{self.other.id}/').status_code, 404)
        self.assertEqual(self.post('/api/household/join/', {'code': 'nope'}).status_code, 404)

    def test_removed_member_cannot_reuse_the_code_and_new_code_replaces_old(self):
        code = self.join_bob()
        self.assertEqual(self.client.delete(f'/api/household/members/{self.other.id}/').status_code, 204)
        self.auth(self.bob_token)
        self.assertEqual(self.post('/api/household/join/', {'code': code}).status_code, 404)
        self.auth(self.token)
        first = self.post('/api/household/invite/').json()['invite_code']
        self.post('/api/household/invite/')
        self.auth(self.bob_token)
        self.assertEqual(self.post('/api/household/join/', {'code': first}).status_code, 404)

    def test_deleting_the_owner_detaches_members(self):
        self.join_bob()
        self.assertEqual(self.client.delete('/api/auth/account/').status_code, 204)
        self.other.refresh_from_db()
        self.assertIsNone(self.other.household_owner)

    def test_join_is_throttled(self):
        codes = [self.post('/api/household/join/', {'code': 'x'}).status_code for _ in range(11)]
        self.assertEqual(codes[-2:], [404, 429])

    def test_placeholder_extraction_belongs_to_the_owner(self):
        self.join_bob()
        self.auth(self.bob_token)
        with patch('recipes.views.is_public_url', return_value=True), \
                patch('recipes.views.recipe_from_url', return_value=None), \
                patch('recipes.views.process_llm_recipe_extraction.delay') as delay:
            self.post('/api/recipes/', {'recipe_source': 'url', 'url': 'https://x.test'})
        self.assertEqual(delay.call_args.kwargs['user_id'], self.user.id)


class ApiKeyTests(Base):
    def test_key_works_is_hashed_survives_logout_and_is_restricted(self):
        created = self.post('/api/api-keys/', {'name': 'agent'}).json()
        key = created['key']
        self.assertTrue(key.startswith('mom_'))
        self.assertNotIn(key, ApiKey.objects.values_list('key_hash', flat=True))
        listed = self.client.get('/api/api-keys/').json()
        self.assertEqual(set(listed[0]), {'id', 'name', 'created_at', 'last_used_at'})
        self.post('/api/auth/logout/')

        self.auth(key)
        self.assertEqual(self.client.get('/api/recipes/').status_code, 200)
        self.assertEqual(self.client.get('/api/shopping-list/').status_code, 200)
        self.assertIsNotNone(ApiKey.objects.get().last_used_at)
        for method, url in (
            ('get', '/api/api-keys/'), ('post', '/api/api-keys/'), ('delete', f"/api/api-keys/{created['id']}/"),
            ('get', '/api/household/'), ('post', '/api/household/invite/'), ('post', '/api/household/join/'),
            ('post', '/api/household/leave/'), ('delete', '/api/household/members/1/'),
            ('delete', '/api/auth/account/'), ('post', '/api/auth/logout/'), ('post', '/api/auth/login/'),
            ('post', '/api/auth/signup/'), ('post', '/api/auth/password-reset/'),
            ('post', '/api/auth/password-reset/confirm/'), ('delete', '/api/users/me/profile-image/'),
        ):
            self.assertEqual(getattr(self.client, method)(url).status_code, 403, url)
        self.auth('mom_wrong')
        self.assertEqual(self.client.get('/api/recipes/').status_code, 401)

    def test_cannot_revoke_someone_elses_key_and_revoked_keys_stop(self):
        api_key, key = ApiKey.create(self.user, 'a')
        self.auth(self.bob_token)
        self.assertEqual(self.client.delete(f'/api/api-keys/{api_key.id}/').status_code, 404)
        self.auth(self.token)
        self.assertEqual(self.client.delete(f'/api/api-keys/{api_key.id}/').status_code, 204)
        self.auth(key)
        self.assertEqual(self.client.get('/api/recipes/').status_code, 401)


@override_settings(EMAIL_HOST='smtp.test', FRONTEND_URL='https://app.test', CELERY_TASK_ALWAYS_EAGER=True)
class PasswordResetTests(Base):
    def setUp(self):
        super().setUp()
        User.objects.filter(pk=self.user.pk).update(email='alice@example.com')
        # Run the task in-process: no broker in tests
        from users.tasks import send_password_reset
        patcher = patch.object(send_password_reset, 'apply_async',
                               side_effect=lambda args, **kw: send_password_reset(*args))
        patcher.start()
        self.addCleanup(patcher.stop)

    def request(self, email):
        return self.post('/api/auth/password-reset/', {'email': email})

    def confirm(self, params, password):
        return self.post('/api/auth/password-reset/confirm/', {**params, 'password': password})

    def params(self, link):
        return {k: v[0] for k, v in parse_qs(urlparse(link).query).items()}

    def test_full_reset(self):
        ApiKey.create(self.user, 'a')
        unknown, known = self.request('nobody@example.com'), self.request('ALICE@example.com')
        self.assertEqual((unknown.status_code, unknown.json()), (known.status_code, known.json()))
        self.assertEqual(len(mail.outbox), 1)
        link = re.search(r'https://app\.test/reset-password\?\S+', mail.outbox[0].body)[0]
        params = self.params(link)
        self.assertEqual(self.confirm(params, '123').status_code, 400)
        self.assertEqual(self.confirm({**params, 'token': 'bad'}, 'n3w-Passw0rd!x').status_code, 400)
        self.assertEqual(self.confirm({**params, 'uid': '!!'}, 'n3w-Passw0rd!x').status_code, 400)
        # The stale login token in the header must not get in the way
        self.assertEqual(self.confirm(params, 'n3w-Passw0rd!x').status_code, 200)
        self.assertFalse(Token.objects.filter(user=self.user).exists())
        self.assertFalse(ApiKey.objects.exists())
        self.assertEqual(self.confirm(params, 'an0ther-Passw0rd').status_code, 400)  # single use
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('n3w-Passw0rd!x'))

    def test_no_email_host_sends_nothing_and_reset_link_works(self):
        with override_settings(EMAIL_HOST=''):
            self.assertEqual(self.request('alice@example.com').status_code, 200)
        self.assertEqual(mail.outbox, [])
        out = StringIO()
        call_command('reset_link', 'alice', stdout=out)
        self.assertEqual(self.confirm(self.params(out.getvalue().strip()), 'n3w-Passw0rd!x').status_code, 200)

    def test_throttled_even_when_logged_in(self):
        codes = [self.request('x@example.com').status_code for _ in range(6)]
        self.assertEqual(codes, [200] * 5 + [429])


class ShoppingAndTagTests(Base):
    def test_shopping_list_pantry_and_checking(self):
        first, second = self.make_recipe(), self.make_recipe()
        self.add_to_cart(first)
        self.add_to_cart(second)
        data = self.client.get('/api/shopping-list/').json()
        row = data['items'][0]
        self.assertEqual((row['name'], row['quantity'], row['unit'], row['aisle'], row['checked']),
                         ('flour', 4.0, 'cup', 'Spices & Baking', False))
        self.assertEqual(len(row['item_ids']), 2)

        data = self.patch_('/api/shopping-list/', {'item_ids': row['item_ids'], 'checked': True}).json()
        self.assertTrue(data['items'][0]['checked'])
        self.assertTrue(self.cart_ingredients()[0]['checked'])
        for bad in ({}, {'item_ids': ['1'], 'checked': True}, {'item_ids': row['item_ids'], 'checked': 'no'}):
            self.assertEqual(self.patch_('/api/shopping-list/', bad).status_code, 400, bad)
        # A bigger amount needs shopping for again
        self.patch_('/api/cart/recipes/', {'recipe_id': first.id, 'serving_size': 3})
        self.assertFalse(self.client.get('/api/shopping-list/').json()['items'][0]['checked'])

        added = self.post('/api/pantry/', {'name': 'Flour'})
        self.assertEqual(added.status_code, 201)
        self.assertEqual(self.post('/api/pantry/', {'name': 'flours'}).json(), added.json())
        data = self.client.get('/api/shopping-list/').json()
        self.assertEqual((data['items'], data['in_pantry'][0]['name']), ([], 'flour'))
        with patch.dict('os.environ', {'INSTACART_API_KEY': 'x'}), patch('requests.post') as send:
            self.assertEqual(self.post('/api/cart/instacart/').status_code, 400)
            send.assert_not_called()
            self.client.delete(f"/api/pantry/{added.json()['id']}/")
            send.return_value.status_code = 200
            send.return_value.json.return_value = {'products_link_url': 'https://i.test/x'}
            self.assertEqual(self.post('/api/cart/instacart/').status_code, 200)
            self.assertEqual(send.call_args.kwargs['json']['ingredients'][0]['measurements'],
                             [{'quantity': 8.0, 'unit': 'cup'}])

    def test_tags_and_last_made(self):
        recipe = self.make_recipe()
        url = f'/api/recipes/{recipe.id}/'
        self.patch_(url, {'tags': [' Quick ', 'quick', '', 'Dinner']})
        self.assertEqual(self.client.get(url).json()['tags'], ['Quick', 'Dinner'])
        for bad in ('quick', [1], ['x' * 31], [str(i) for i in range(21)]):
            self.assertEqual(self.patch_(url, {'tags': bad}).status_code, 400, bad)
        self.assertIsNotNone(self.post(url + 'made/').json()['last_made_at'])
        row = self.client.get('/api/recipes/').json()['recipes'][0]
        self.assertEqual((row['times_made'], row['favorite'], row['tags']), (1, False, ['Quick', 'Dinner']))
        self.assertIsNotNone(row['last_made_at'])
        response = self.post('/api/recipes/', {'recipe_source': 'explicit', 'name': 'T', 'tags': ['a']})
        self.assertEqual(response.json()['tags'], ['a'])
        self.patch_(url, {'tags': []})
        self.assertEqual(self.client.get(url).json()['tags'], [])

    def test_warnings_use_everyones_preferences(self):
        recipe = self.make_recipe()
        for name in ('buttermilk', 'chicken thighs', 'peanut butter', 'butternut squash'):
            Ingredient.objects.create(recipe=recipe, name=name, quantity=1, unit='')
        url = f'/api/recipes/{recipe.id}/'
        self.assertEqual(self.client.get(url).json()['warnings'], [])
        # The three places the app stores preferences
        self.client.put('/api/preferences/', {'allergens': [{'id': '1', 'value': 'Milk'}]}, format='json')
        self.post('/api/diet-rest', {'name': 'Peanuts'})
        self.join_bob()
        self.auth(self.bob_token)
        self.post('/api/diet/pref', {'name': 'Vegetarian'})
        self.auth(self.token)
        expected = ['May contain: milk', 'May contain: peanuts', 'Not vegetarian: chicken']
        self.assertEqual(self.client.get(url).json()['warnings'], expected)
        self.assertEqual(self.client.get('/api/recipes/').json()['recipes'][0]['warnings'], expected)
        self.assertEqual(self.client.get('/api/recipes/search/?q=pancakes').json()['results'][0]['warnings'], expected)
        self.assertEqual(self.client.get('/api/recipes/popular/').json()['results'][0]['warnings'], expected)

    def test_milk_is_not_peanut_butter_or_squash(self):
        recipe = self.make_recipe()
        for name in ('peanut butter', 'butternut squash', 'coconut milk'):
            Ingredient.objects.create(recipe=recipe, name=name, quantity=1, unit='')
        self.post('/api/diet-rest', {'name': 'dairy'})
        self.assertEqual(self.client.get(f'/api/recipes/{recipe.id}/').json()['warnings'], [])
