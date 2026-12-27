from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase, override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from cart.models import Cart, CartItem, CartRecipe
from users.models import User
from .models import Recipe
from .services import extracted_contents, fetch_trending_recipes_from_spoonacular, is_public_url, recipe_from_url, replace_ingredients
from .tasks import process_llm_recipe_extraction


def resolves_to(address):
    return patch('socket.getaddrinfo', return_value=[(2, 1, 6, '', (address, 443))])


class RecipeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='alice', password='s3cret-pass!')
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {Token.objects.create(user=self.user).key}')
        self.recipe = Recipe.objects.create(user=self.user, name='Soup', description='')

    def test_replacing_ingredients_refills_every_cart_at_its_serving_size(self):
        other = User.objects.create_user(username='bob', password='s3cret-pass!')
        for user, size in ((self.user, 2), (other, 3)):
            CartRecipe.objects.create(cart=Cart.objects.create(user=user), recipe=self.recipe, serving_size=size)
        replace_ingredients(self.recipe, [{'name': 'leek', 'quantity': 1.5, 'unit': 'each'}])
        self.assertEqual(
            sorted(float(i.quantity) for i in CartItem.objects.filter(name='leek')), [3.0, 4.5])

    def test_invalid_input_is_400_and_writes_nothing(self):
        url = f'/api/recipes/{self.recipe.id}/'
        for body in (
            {'ingredients': 'flour'},
            {'ingredients': ['flour']},
            {'ingredients': [{'name': 'flour', 'quantity': 'lots'}]},
            {'name': 'New', 'steps': {'a': 1}},
        ):
            self.assertEqual(self.client.patch(url, body, format='json').status_code, 400, body)
            response = self.client.post(
                '/api/recipes/', {'recipe_source': 'explicit', 'name': 'X', **body}, format='json')
            self.assertEqual(response.status_code, 400, body)
        self.assertEqual(list(Recipe.objects.values_list('name', flat=True)), ['Soup'])

    def test_bad_limit_uses_default(self):
        for url in ('/api/recipes/popular/?limit=abc', '/api/recipes/search/?q=soup&limit=abc',
                    '/api/recipes/search/?q=soup&limit=-1'):
            self.assertEqual(self.client.get(url).json()['total'], 1, url)

    def test_popular_keeps_the_oldest_recipe_per_source(self):
        first = Recipe.objects.create(user=self.user, name='A', description='', source_url='https://x.test/a')
        Recipe.objects.create(user=self.user, name='A copy', description='', source_url='https://x.test/a')
        ids = [r['id'] for r in self.client.get('/api/recipes/popular/').json()['results']]
        self.assertCountEqual(ids, [self.recipe.id, first.id])

    def test_non_public_urls_are_rejected(self):
        for address in ('127.0.0.1', '10.0.0.5', '169.254.169.254', '::1'):
            with resolves_to(address):
                self.assertFalse(is_public_url('http://internal.test/'), address)
        with resolves_to('127.0.0.1'), patch('requests.get') as get:
            response = self.client.post(
                '/api/recipes/', {'recipe_source': 'url', 'url': 'http://internal.test/'}, format='json')
            self.assertEqual(response.status_code, 400)
            get.assert_not_called()

    def test_redirect_to_private_address_is_not_followed(self):
        redirect = MagicMock(status_code=302, headers={'Location': 'http://169.254.169.254/'})
        public = [(2, 1, 6, '', ('93.184.216.34', 443))]
        private = [(2, 1, 6, '', ('169.254.169.254', 80))]
        with patch('socket.getaddrinfo', side_effect=[public, private]), \
                patch('requests.get', return_value=redirect) as get:
            self.assertIsNone(recipe_from_url('https://example.com/r'))
        get.assert_called_once()

    def test_extracted_data_is_made_storable(self):
        ingredients, steps, nutrients = extracted_contents({
            'ingredients': [{'name': 'salt', 'quantity': None}, {'name': ''}, None],
            'instructions': 'Stir',
            'nutrients': {'calories': '774 kcal', 'bad': 'n/a'},
        })
        self.assertEqual([(i['name'], i['quantity']) for i in ingredients], [('salt', 0.0)])
        self.assertEqual(steps, [{'description': 'Stir', 'order': 1}])
        self.assertEqual(nutrients, [{'macro': 'calories', 'mass': 774.0}])

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_placeholder_survives_until_retries_run_out(self):
        seen = []

        def fail(url):
            seen.append(Recipe.objects.filter(id=self.recipe.id).exists())
            raise RuntimeError('boom')

        with patch('recipes.tasks._get_text_from_website', side_effect=fail):
            process_llm_recipe_extraction.apply(args=(self.recipe.id, 'https://x.test', self.user.id))
        self.assertEqual(seen, [True] * 4)
        self.assertFalse(Recipe.objects.filter(id=self.recipe.id).exists())


class SearchTests(APITestCase):
    def test_partial_word_finds_recipe(self):
        user = User.objects.create_user(username='searcher', password='s3cret-pass!')
        Recipe.objects.create(user=user, name='Pancakes', description='')
        self.client.force_authenticate(user)
        results = self.client.get('/api/recipes/search/?q=pan').json()['results']
        self.assertEqual([r['name'] for r in results], ['Pancakes'])


class TrendingFetchTests(SimpleTestCase):
    def test_skips_recipes_shown_in_earlier_weeks(self):
        def page(url, params, timeout):
            start = params['offset']
            results = [{'id': i, 'title': str(i), 'analyzedInstructions': [{'steps': []}]}
                       for i in range(start, start + 100)]
            return MagicMock(json=lambda: {'results': results})

        with patch('recipes.services.requests.get', side_effect=page):
            recipes = fetch_trending_recipes_from_spoonacular('key', 3, exclude_ids=set(range(101)))
        self.assertEqual([r['id'] for r in recipes], [101, 102, 103])
