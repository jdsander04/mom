from django.test import SimpleTestCase
from .merge import aisle


class AisleTests(SimpleTestCase):
    def test_garlic_cloves_are_produce_but_cloves_are_a_spice(self):
        self.assertEqual(aisle('garlic cloves'), 'Produce')
        self.assertEqual(aisle('ground cloves'), 'Spices & Baking')
