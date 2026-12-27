"""Merge cart items into a shopping list. Pure functions, no Django."""
import re

VOLUME = {  # millilitres
	'tsp': 4.92892, 'tbsp': 14.7868, 'fl oz': 29.5735, 'cup': 236.588, 'pint': 473.176,
	'quart': 946.353, 'gallon': 3785.41, 'ml': 1.0, 'l': 1000.0,
}
WEIGHT = {'oz': 28.3495, 'lb': 453.592, 'g': 1.0, 'kg': 1000.0}  # grams

UNIT_ALIASES = {
	'teaspoon': 'tsp', 'tablespoon': 'tbsp', 'tbs': 'tbsp', 'tbl': 'tbsp', 'tblsp': 'tbsp',
	'fluid ounce': 'fl oz', 'fluid oz': 'fl oz', 'floz': 'fl oz', 'c': 'cup', 'pt': 'pint', 'qt': 'quart',
	'gal': 'gallon', 'milliliter': 'ml', 'millilitre': 'ml', 'liter': 'l', 'litre': 'l',
	'ounce': 'oz', 'pound': 'lb', 'gram': 'g', 'gm': 'g', 'kilogram': 'kg', 'kilo': 'kg',
	'': 'each', 'whole': 'each',
}

IRREGULAR = {
	'leaves': 'leaf', 'halves': 'half', 'loaves': 'loaf', 'cookies': 'cookie', 'pies': 'pie',
	'brownies': 'brownie', 'chilies': 'chili', 'chiles': 'chile',
}


def singular(word):
	if word in IRREGULAR:
		return IRREGULAR[word]
	if len(word) > 4 and word.endswith('ies'):
		return word[:-3] + 'y'
	if len(word) > 3 and word.endswith(('oes', 'ches', 'shes', 'sses', 'xes')):
		return word[:-2]
	if len(word) > 2 and word.endswith('s') and not word.endswith(('ss', 'us', 'is')):
		return word[:-1]
	return word


def words(text):
	"""Lower-case singular words of `text`."""
	return [singular(w) for w in re.findall(r'[^\W_]+', text.lower())]


def display_name(name):
	"""Map ingredient variations to what you would actually buy."""
	lower = ' '.join(name.lower().split())
	if 'egg yolk' in lower or lower == 'egg':
		return 'eggs'
	if lower == 'pepper':
		return 'black pepper'
	return lower


def name_key(name):
	return ' '.join(words(display_name(name)))


def normalize_unit(unit):
	unit = (unit or '').strip().rstrip('.')
	if unit == 'T':  # by convention T is a tablespoon, t a teaspoon
		return 'tbsp'
	if unit == 't':
		return 'tsp'
	unit = ' '.join(unit.lower().replace('_', ' ').replace('.', ' ').split())
	if unit in VOLUME or unit in WEIGHT:
		return unit
	if unit == 'lbs':
		return 'lb'
	unit = ' '.join(singular(w) for w in unit.split())
	return UNIT_ALIASES.get(unit, unit)


# The match nearest the end of the name wins ("chicken broth" is broth), then the longest
AISLES = {
	'Frozen': ['frozen', 'ice cream'],
	'Produce': [
		'apple', 'avocado', 'banana', 'basil', 'bean sprout', 'bell pepper', 'berry', 'blueberry', 'broccoli',
		'cabbage', 'carrot', 'cauliflower', 'celery', 'chile', 'chili', 'cilantro', 'corn', 'cucumber', 'dill',
		'eggplant', 'garlic', 'garlic clove', 'ginger', 'grape', 'green bean', 'green onion', 'herb', 'jalapeno', 'kale', 'leek',
		'lemon', 'lettuce', 'lime', 'mango', 'mint', 'mushroom', 'onion', 'orange', 'parsley', 'peach', 'pear',
		'pineapple', 'potato', 'pumpkin', 'raspberry', 'rosemary', 'scallion', 'shallot', 'spinach', 'squash',
		'strawberry', 'thyme', 'tomato', 'zucchini',
	],
	'Meat & Seafood': [
		'bacon', 'beef', 'breast', 'chicken', 'chorizo', 'cod', 'crab', 'duck', 'fish', 'ham', 'lamb', 'lobster',
		'meat', 'mussel', 'pork', 'prawn', 'prosciutto', 'salami', 'salmon', 'sausage', 'scallop', 'shrimp',
		'steak', 'thigh', 'tuna', 'turkey', 'veal', 'wing',
	],
	'Dairy & Eggs': [
		'butter', 'buttermilk', 'cheddar', 'cheese', 'cream', 'egg', 'eggs', 'feta', 'ghee', 'half and half',
		'milk', 'mozzarella', 'parmesan', 'ricotta', 'yogurt', 'tofu',
	],
	'Bakery': ['bagel', 'baguette', 'bread', 'bun', 'croissant', 'pita', 'roll', 'tortilla'],
	'Spices & Baking': [
		'allspice', 'baking powder', 'baking soda', 'black pepper', 'cardamom', 'cayenne', 'chili powder',
		'chocolate', 'chocolate chip', 'cinnamon', 'clove', 'cocoa', 'coriander', 'cumin', 'extract', 'flake',
		'flour', 'nutmeg', 'oregano', 'paprika', 'peppercorn', 'powder', 'salt', 'seasoning', 'sugar',
		'turmeric', 'vanilla', 'yeast',
	],
	'Canned & Jarred': [
		'bean', 'broth', 'coconut milk', 'jam', 'mayonnaise', 'mustard', 'olive', 'paste', 'pickle',
		'salsa', 'sauce', 'soup', 'stock', 'tomato paste', 'tomato sauce', 'tuna can',
	],
	'Pantry': [
		'almond', 'cereal', 'chickpea', 'couscous', 'honey', 'lentil', 'noodle', 'nut', 'oat', 'oil', 'pasta',
		'peanut butter', 'pecan', 'quinoa', 'raisin', 'rice', 'seed', 'spaghetti', 'syrup', 'vinegar', 'walnut',
	],
	'Beverages': ['beer', 'coffee', 'juice', 'soda', 'tea', 'water', 'wine'],
}
_AISLE_WORDS = [(aisle, words(k)) for aisle, keywords in AISLES.items() for k in keywords]


def aisle(name):
	tokens = words(display_name(name))
	if 'frozen' in tokens:
		return 'Frozen'
	best, found = (0, 0), 'Other'
	for label, keyword in _AISLE_WORDS:
		n = len(keyword)
		for i in range(len(tokens) - n + 1):
			if tokens[i:i + n] == keyword and (i + n, n) > best:
				best, found = (i + n, n), label
	return found


def merge(items):
	"""Merge dicts of {id, name, quantity, unit, checked} into shopping list rows.

	Volumes merge with volumes and weights with weights; any other unit only with itself.
	A row is checked only when everything in it is.
	"""
	groups = {}
	for item in items:
		unit = normalize_unit(item['unit'])
		table = VOLUME if unit in VOLUME else WEIGHT if unit in WEIGHT else None
		kind = 'volume' if table is VOLUME else 'weight' if table is WEIGHT else unit
		group = groups.setdefault((name_key(item['name']), kind), {
			'name': display_name(item['name']), 'table': table, 'amounts': [], 'checked': True, 'item_ids': [],
		})
		group['amounts'].append((float(item['quantity']), unit))
		group['checked'] = group['checked'] and item['checked']
		group['item_ids'].append(item['id'])

	rows = []
	for group in groups.values():
		table = group['table']
		units = {unit for _, unit in group['amounts']}
		if len(units) == 1:
			unit = units.pop()
			quantity = sum(q for q, _ in group['amounts'])
		else:
			total = sum(q * table[u] for q, u in group['amounts'])
			# The largest unit already in use that keeps the number at 1 or more
			ordered = sorted(units, key=table.get)
			unit = next((u for u in reversed(ordered) if total / table[u] >= 0.999), ordered[0])
			quantity = total / table[unit]
		rows.append({
			'name': group['name'], 'quantity': round(quantity, 3), 'unit': unit, 'aisle': aisle(group['name']),
			'checked': group['checked'], 'item_ids': group['item_ids'],
		})
	return sorted(rows, key=lambda r: (r['aisle'], r['name'], r['unit']))
