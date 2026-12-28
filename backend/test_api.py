"""End-to-end API tests for the core flows."""
from io import BytesIO
from unittest.mock import patch

import requests
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from cart.order_models import OrderHistory
from meal_calendar.models import MealPlan
from recipes.models import Recipe
from users.models import User

RECIPE = {
    'recipe_source': 'explicit',
    'name': 'Pancakes',
    'description': 'Fluffy',
    'serves': 2,
    'ingredients': [{'name': 'flour', 'quantity': 2, 'unit': 'cup'}],
    'steps': [{'description': 'Mix'}],
}


class Base(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='alice', password='s3cret-pass!')
        self.other = User.objects.create_user(username='bob', password='s3cret-pass!')
        self.token = Token.objects.create(user=self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.token.key}')

    def make_recipe(self):
        response = self.client.post('/api/recipes/', RECIPE, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        return Recipe.objects.get(id=response.json()['id'])

    def add_to_cart(self, recipe):
        return self.client.post('/api/cart/recipes/', {'recipe_id': recipe.id}, format='json')

    def _meal_url(self, date):
        return f'/api/calendar/{self.user.id}/{date}/'

    def cart_ingredients(self):
        return self.client.get('/api/cart/').json()['recipes'][0]['ingredients']


class CoreFlows(Base):
    def test_signup_login_logout(self):
        self.client.credentials()
        creds = {'username': 'carol', 'password': 's3cret-pass!'}
        self.assertEqual(self.client.post('/api/auth/signup/', creds).status_code, 201)
        token = self.client.post('/api/auth/login/', creds).json()['token']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(self.client.post('/api/auth/logout/').status_code, 200)
        self.assertEqual(self.client.get('/api/recipes/').status_code, 401)

    def test_recipe_crud(self):
        recipe = self.make_recipe()
        url = f'/api/recipes/{recipe.id}/'
        self.assertEqual(self.client.get(url).json()['ingredients'][0]['name'], 'flour')
        self.assertEqual(self.client.patch(url, {'name': 'Crepes'}, format='json').status_code, 200)
        self.assertEqual(self.client.get('/api/recipes/').json()['recipes'][0]['name'], 'Crepes')
        self.assertEqual(self.client.delete(url).status_code, 204)

    def test_cart_add_scale_remove(self):
        recipe = self.make_recipe()
        self.assertEqual(self.add_to_cart(recipe).status_code, 201)
        self.client.patch('/api/cart/recipes/', {'recipe_id': recipe.id, 'serving_size': 3}, format='json')
        self.assertEqual(self.cart_ingredients()[0]['quantity'], 6.0)
        response = self.client.delete('/api/cart/recipes/', {'recipe_id': recipe.id}, format='json')
        self.assertEqual((response.status_code, response.content), (204, b''))  # a body breaks proxies
        self.assertEqual(self.client.get('/api/cart/').json()['recipes'], [])

    def test_meal_plan_and_week_to_cart(self):
        recipe = self.make_recipe()
        url = self._meal_url('2026-01-05')
        response = self.client.post(url, {'dinner': [{'id': recipe.id}]}, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        response = self.client.post(
            '/api/cart/week/', {'start_date': '2026-01-05', 'end_date': '2026-01-11'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.cart_ingredients()[0]['quantity'], 2.0)

    def test_preferences(self):
        data = {'diets': ['Vegan'], 'allergens': ['Soy']}
        self.client.put('/api/preferences/', data, format='json')
        self.assertEqual(self.client.get('/api/preferences/').json(), data)


class Bugs(Base):
    def test_meal_plan_cannot_be_written_to_another_user(self):
        url = self._meal_url('2026-01-05')
        for _ in range(2):  # create path, then update path
            self.client.post(url, {'dinner': [], 'user_id': self.other.id}, format='json')
        self.assertFalse(MealPlan.objects.filter(user=self.other).exists())

    def test_bad_meal_plan_date_is_400(self):
        response = self.client.post(self._meal_url('nope'), {}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_week_without_dates_is_400(self):
        self.assertEqual(self.client.post('/api/cart/week/', {}, format='json').status_code, 400)

    def test_adding_existing_cart_item_increments_it(self):
        recipe = self.make_recipe()
        self.add_to_cart(recipe)
        response = self.client.post('/api/cart/items/', {
            'recipe_id': recipe.id, 'ingredient_id': recipe.ingredients.get().id, 'quantity': 1}, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()['quantity'], 3.0)

    def test_editing_recipe_keeps_it_in_the_cart(self):
        recipe = self.make_recipe()
        self.add_to_cart(recipe)
        self.client.patch(f'/api/recipes/{recipe.id}/', {
            'ingredients': [{'name': 'oat flour', 'quantity': 4, 'unit': 'cup'}]}, format='json')
        self.assertEqual([(i['name'], i['quantity']) for i in self.cart_ingredients()], [('oat flour', 4.0)])

    def test_bad_order_price_is_400(self):
        order = OrderHistory.objects.create(user=self.user, items_data={}, recipe_names=[])
        response = self.client.post(
            f'/api/cart/order-history/{order.id}/set-price/', {'price': 'abc'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_reorder_with_duplicate_recipe_names(self):
        self.make_recipe()
        self.make_recipe()
        order = OrderHistory.objects.create(user=self.user, items_data={}, recipe_names=['Pancakes'])
        self.assertEqual(self.client.post(f'/api/cart/reorder/{order.id}/').status_code, 201)

    def test_walmart_product_is_remembered_by_ingredient(self):
        self.add_to_cart(self.make_recipe())
        name = self.client.get('/api/shopping-list/').json()['items'][0]['name']
        def save(product):
            return self.client.put('/api/shopping-list/walmart/', {'name': name, 'product': product}, format='json')
        self.assertEqual(save('https://evil.example/ip/10403017').status_code, 400)
        link = 'https://www.walmart.com/ip/Great-Value-Flour-5LB/10403017?athbdg=L1600'
        self.assertEqual(save(link).json(), {'walmart_id': '10403017'})
        def shown():
            return self.client.get('/api/shopping-list/').json()['items'][0]['walmart']
        self.assertEqual(shown(), {'item_id': '10403017', 'title': '', 'image': '', 'price': None, 'count': 1})
        picked = {'name': name, 'product': '10403017', 'title': 'Flour', 'price': 1.97,
                  'image': 'https://i5.walmartimages.com/f.jpg'}
        self.client.put('/api/shopping-list/walmart/', picked, format='json')
        self.assertEqual(shown(), {'item_id': '10403017', 'title': 'Flour', 'price': 1.97, 'image': picked['image'], 'count': 1})
        self.client.put('/api/shopping-list/walmart/', {**picked, 'count': 3}, format='json')
        self.assertEqual(self.client.get('/api/shopping-list/').json()['walmart_cart_url'],
                         'https://www.walmart.com/sc/cart/addToCart?items=10403017_3')
        self.client.put('/api/shopping-list/walmart/', {**picked, 'price': 'x', 'image': 'https://evil.example/f.jpg'}, format='json')
        self.assertEqual((shown()['price'], shown()['image']), (None, ''))
        save('')
        self.assertIsNone(shown())

    @override_settings(SERPAPI_KEY='test-key', WALMART_STORE_ID='')
    def test_walmart_search(self):
        url = '/api/shopping-list/walmart/search/?name=flour'
        found = {'us_item_id': '10403017', 'title': 'Flour', 'thumbnail': 'https://i5.walmartimages.com/f.jpg',
                 'primary_offer': {'offer_price': 1.97}}
        with patch('cart.shopping.requests.get') as get:
            get.return_value.json.return_value = {'organic_results': [found, {'title': 'no id'}]}
            self.assertEqual(self.client.get(url).json(), [{
                'item_id': '10403017', 'name': 'Flour', 'price': 1.97, 'image': found['thumbnail']}])
            get.side_effect = requests.ConnectionError('https://serpapi.com/?api_key=test-key')
            with self.assertLogs('cart.shopping') as logs:
                response = self.client.get(url)
        self.assertEqual(response.status_code, 502)
        self.assertNotIn('test-key', response.content.decode() + str(logs.output))
        with override_settings(SERPAPI_KEY=''):
            self.assertEqual(self.client.get(url).status_code, 503)

    def test_assistant_notes_are_kept(self):
        url = '/api/assistant-notes/'
        self.assertEqual(self.client.get(url).json(), {'text': ''})
        self.client.put(url, {'text': 'Likes 2% milk'}, format='json')
        self.assertEqual(self.client.get(url).json(), {'text': 'Likes 2% milk'})
        self.assertEqual(self.client.put(url, {'text': 'x' * 20001}, format='json').status_code, 400)

    def test_saving_shopping_records_an_order(self):
        self.assertEqual(self.client.post('/api/cart/order/').status_code, 400)
        self.add_to_cart(self.make_recipe())
        self.assertEqual(self.client.post('/api/cart/order/').status_code, 201)
        self.assertEqual(OrderHistory.objects.get().recipe_names, ['Pancakes'])

    def test_config_is_public_and_reports_optional_services(self):
        self.client.credentials()
        self.client.force_authenticate(None)
        with override_settings(INSTACART_ENABLED=False, EMAIL_HOST=''):
            self.assertEqual(self.client.get('/api/config/').json(), {'instacart': False, 'email': False, 'walmart_search': False})

    @patch.dict('os.environ', {'INSTACART_API_KEY': 'x'})
    def test_failed_instacart_call_leaves_no_order(self):
        self.add_to_cart(self.make_recipe())
        import requests
        with patch('requests.post', side_effect=requests.ConnectionError):
            self.client.post('/api/cart/instacart/', {}, format='json')
        self.assertFalse(OrderHistory.objects.exists())

    @override_settings(STORAGES={
        'default': {'BACKEND': 'django.core.files.storage.InMemoryStorage'},
        'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'}})
    def test_upload_extension_comes_from_image_content(self):
        buffer = BytesIO()
        Image.new('RGB', (2, 2)).save(buffer, 'PNG')
        upload = SimpleUploadedFile('evil.html', buffer.getvalue(), content_type='text/html')
        response = self.client.post('/api/media/upload/', {'file': upload}, format='multipart')
        self.assertTrue(response.json()['image_url'].endswith('.png'), response.json())
