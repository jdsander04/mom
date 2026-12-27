"""Keyword-based allergen and diet warnings. It misses things: never treat no warning as safe."""
from cart.merge import words
from diet.models import DietaryPreference, DietaryRestriction
from health.models import Allergy
from preferences.models import Preference
from users.household import household_users


def _kw(text):
	return [k.strip() for k in text.split(',')]


MILK = _kw('milk, butter, buttermilk, cheese, cream, yogurt, yoghurt, whey, casein, ghee, parmesan, '
	'mozzarella, cheddar, ricotta, feta, mascarpone, half and half, custard')
EGG = _kw('egg, mayonnaise, mayo, meringue')
PEANUT = _kw('peanut, groundnut')
TREE_NUT = _kw('nut, almond, cashew, walnut, pecan, pistachio, hazelnut, macadamia, pine nut, praline, marzipan, pesto')
SOY = _kw('soy, soya, tofu, edamame, tempeh, miso, soybean')
WHEAT = _kw('wheat, flour, bread, breadcrumb, pasta, spaghetti, noodle, semolina, couscous, seitan, cracker, '
	'tortilla, bun, panko, macaroni')
GLUTEN = WHEAT + _kw('barley, rye, malt, beer, soy sauce')
SHELLFISH = _kw('shellfish, shrimp, prawn, crab, lobster, crayfish, scallop, clam, mussel, oyster')
FISH = _kw('fish, salmon, tuna, cod, anchovy, sardine, tilapia, halibut, trout, mackerel, worcestershire')
SESAME = _kw('sesame, tahini')
MEAT = _kw('meat, chicken, beef, pork, bacon, ham, turkey, lamb, sausage, veal, duck, venison, prosciutto, '
	'pepperoni, salami, chorizo, pancetta, steak, gelatin, lard')
CARBS = _kw('sugar, flour, bread, pasta, spaghetti, noodle, rice, potato, honey, syrup, oat, corn, couscous')

ALLERGENS = {
	'milk': MILK, 'dairy': MILK, 'lactose': MILK, 'egg': EGG, 'peanut': PEANUT, 'tree nut': TREE_NUT,
	'nut': TREE_NUT + PEANUT, 'soy': SOY, 'soya': SOY, 'wheat': WHEAT, 'gluten': GLUTEN,
	'shellfish': SHELLFISH, 'fish': FISH, 'sesame': SESAME,
}
DIETS = {
	'vegetarian': MEAT + FISH + SHELLFISH,
	'vegan': MEAT + FISH + SHELLFISH + MILK + EGG + ['honey'],
	'gluten free': GLUTEN,
	'dairy free': MILK,
	'keto': CARBS,
	'low carb': CARBS,
	'paleo': MILK + WHEAT + _kw('sugar, rice, oat, corn, bean, lentil, peanut, soy, tofu'),
}

# Phrases that contain a keyword but are something else; removed before matching that keyword
_NOT = {
	'milk': _kw('coconut milk, almond milk, soy milk, oat milk, rice milk'),
	'butter': _kw('peanut butter, almond butter, cashew butter, cocoa butter, apple butter'),
	'cream': _kw('cream of tartar, coconut cream'),
	'flour': _kw('rice flour, almond flour, coconut flour, corn flour, chickpea flour, buckwheat flour, oat flour'),
	'noodle': _kw('rice noodle'),
	'nut': [],
}


def _find(tokens, phrase):
	n = len(phrase)
	return [i for i in range(len(tokens) - n + 1) if tokens[i:i + n] == phrase]


def _matches(tokens, keyword):
	tokens = list(tokens)
	for phrase in map(words, _NOT.get(keyword, [])):
		for i in _find(tokens, phrase):
			tokens[i:i + len(phrase)] = [''] * len(phrase)
	return bool(_find(tokens, words(keyword)))


class Warnings:
	"""Warnings against the preferences of everyone in `user`'s household. Build once per request."""

	def __init__(self, user):
		self.allergens, self.diets = {}, {}
		if not user or not user.is_authenticated:
			return
		people = household_users(user)
		allergens, diets = [], []
		for pref in Preference.objects.filter(user__in=people):
			allergens += pref.allergens
			diets += pref.diets
		allergens += DietaryRestriction.objects.filter(user__in=people).values_list('name', flat=True)
		allergens += Allergy.objects.filter(user__in=people).values_list('name', flat=True)
		diets += DietaryPreference.objects.filter(user__in=people).values_list('name', flat=True)

		for label, key in map(self._label, allergens):
			if key:
				# An allergen we have no list for is matched by its own name
				self.allergens[label] = ALLERGENS.get(key, [key])
		for label, key in map(self._label, diets):
			# "Gluten Free" entered as an allergen or diet means the same thing
			if key in DIETS:
				self.diets[label] = DIETS[key]

	@staticmethod
	def _label(item):
		"""(text to show, lookup key) for a stored preference: a string or {id, value}."""
		if isinstance(item, dict):
			item = item.get('value')
		if not isinstance(item, str):
			return '', ''
		label = ' '.join(item.lower().replace('-', ' ').split())
		return label, ' '.join(words(label))

	def for_recipe(self, recipe):
		if not self.allergens and not self.diets:
			return []
		# name and original_text kept apart so phrases don't join across them
		texts = [words(t) for i in recipe.ingredients.all() for t in (i.name, i.original_text) if t]

		def found(keywords):
			hits = []
			for keyword in dict.fromkeys(keywords):
				for tokens in texts:
					if 'vegan' in tokens and (keyword in MILK or keyword in EGG or keyword in MEAT):
						continue
					if keyword in GLUTEN and _find(tokens, ['gluten', 'free']):
						continue
					if _matches(tokens, keyword):
						hits.append(keyword)
						break
			return hits

		warnings = [f'May contain: {label}' for label, kw in sorted(self.allergens.items()) if found(kw)]
		for label, keywords in sorted(self.diets.items()):
			hits = found(keywords)
			if hits:
				warnings.append(f"Not {label}: {', '.join(hits[:3])}")
		return warnings
