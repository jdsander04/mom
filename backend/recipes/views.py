import logging
import math
import re
import uuid
from difflib import SequenceMatcher

from django.core.exceptions import ValidationError
from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Count, F, Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, OpenApiParameter
from PIL import Image
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response

from core.authentication import BearerTokenAuthentication
from core.error_handlers import (
    APIError, ErrorCodes, handle_not_found_error, handle_permission_denied_error,
    handle_file_upload_error, safe_api_call
)
from core.media_utils import get_storage_url, get_media_url
from users.household import data_user
from .allergens import Warnings
from .models import Recipe, TrendingRecipe
from .services import (
    MAX_DECIMAL, extracted_contents, extracted_serves, is_public_url, parse_serves_value,
    recipe_from_url, replace_ingredients, save_recipe_contents,
)
from .tasks import process_llm_recipe_extraction, process_ocr_recipe_extraction

logger = logging.getLogger(__name__)


MAX_TAGS = 20
MAX_TAG_LENGTH = 30


def _personal_fields(recipe: Recipe, user) -> dict:
    """Favorite, tags and last made date, blank for anyone outside the recipe's household."""
    mine = user is not None and user.is_authenticated and recipe.user_id == data_user(user).id
    return {
        'favorite': mine and recipe.favorite,
        'tags': recipe.tags if mine else [],
        'last_made_at': recipe.last_made_at.isoformat() if mine and recipe.last_made_at else None,
    }


def _recipe_to_dict(recipe: Recipe, user, warnings: Warnings, include_related=True) -> dict:
    """Convert a Recipe model instance to a dictionary for API responses, as seen by `user`."""
    data = {
        'id': recipe.id,
        'name': recipe.name,
        'description': recipe.description,
        'image_url': get_media_url(recipe.image_url),
        'source_url': recipe.source_url,
        'date_added': recipe.date_added.isoformat() if recipe.date_added else None,
        'serves': recipe.serves,
        'times_made': recipe.times_made,
        **_personal_fields(recipe, user),
        'warnings': warnings.for_recipe(recipe),
        'user_id': recipe.user_id,
        'is_trending': recipe.is_trending,
    }

    if include_related:
        data['ingredients'] = [
            {'name': i.name, 'quantity': float(i.quantity), 'unit': i.unit, 'original_text': i.original_text}
            for i in recipe.ingredients.all()
        ]
        data['steps'] = [
            {'description': s.description, 'order': s.order}
            for s in recipe.steps.all().order_by('order')
        ]
        data['nutrients'] = [{'macro': n.macro, 'mass': float(n.mass)} for n in recipe.nutrients.all()]

    return data


def _invalid(field, message):
    return ValidationError({field: [message]})


def _text(value, field, max_length=None) -> str:
    if value is None:
        return ''
    if not isinstance(value, (str, int, float)):
        raise _invalid(field, 'Must be a string.')
    value = str(value)
    if max_length and len(value) > max_length:
        raise _invalid(field, f'Must be at most {max_length} characters.')
    return value


def _dict_list(value, field) -> list:
    if not isinstance(value, list) or not all(isinstance(item, dict) for item in value):
        raise _invalid(field, 'Must be a list of objects.')
    return value


def _clean_ingredients(value) -> list:
    cleaned = []
    for item in _dict_list(value, 'ingredients'):
        quantity = item.get('quantity', 0)
        try:
            quantity = float('nan') if isinstance(quantity, bool) else float(quantity)
        except (TypeError, ValueError, OverflowError):
            quantity = float('nan')
        if not (math.isfinite(quantity) and 0 <= quantity < MAX_DECIMAL):
            raise _invalid('ingredients', 'Quantity must be a non-negative number.')
        cleaned.append({
            'name': _text(item.get('name'), 'ingredients')[:500],
            'quantity': quantity,
            'unit': _text(item.get('unit'), 'ingredients')[:100],
            'original_text': _text(item.get('original_text'), 'ingredients'),
        })
    return cleaned


def _clean_steps(value) -> list:
    return [
        {'description': _text(item.get('description'), 'steps'), 'order': order}
        for order, item in enumerate(_dict_list(value, 'steps'), 1)
    ]


def _clean_tags(data) -> list:
    # Multipart bodies send one `tags` field per tag
    value = data.getlist('tags') if hasattr(data, 'getlist') else data.get('tags', [])
    if not isinstance(value, list) or not all(isinstance(tag, str) for tag in value):
        raise _invalid('tags', 'Must be a list of strings.')
    tags = {}
    for tag in value:
        tag = ' '.join(tag.split())
        if len(tag) > MAX_TAG_LENGTH:
            raise _invalid('tags', f'Each tag must be at most {MAX_TAG_LENGTH} characters.')
        if tag:
            tags.setdefault(tag.lower(), tag)
    if len(tags) > MAX_TAGS:
        raise _invalid('tags', f'At most {MAX_TAGS} tags.')
    return list(tags.values())


def _require_object(data):
    if not hasattr(data, 'get'):
        raise _invalid('body', 'Request body must be an object.')


def _limit_param(request, default) -> int:
    """The `limit` query parameter clamped to 1..100; `default` if missing or not a number."""
    try:
        limit = int(request.GET.get('limit', default))
    except ValueError:
        limit = default
    return max(1, min(limit, 100))


def _missing_field(message, details):
    return APIError(
        error_code=ErrorCodes.MISSING_REQUIRED_FIELD, message=message, details=details
    ).to_response()


def _invalid_url(details):
    return APIError(
        error_code=ErrorCodes.INVALID_RECIPE_URL, message="Invalid URL format", details=details
    ).to_response()


def _created_response(request, recipe, **extra):
    data = _recipe_to_dict(recipe, request.user, Warnings(request.user))
    return Response({**data, **extra}, status=201)


def _processing_response(request, recipe):
    return _created_response(request, recipe, status='processing')


def _create_from_url(request):
    url = _text(request.data.get('url'), 'url').strip()
    if not url:
        return _missing_field("Missing URL parameter", 'When recipe_source is "url", you must provide a "url" field')
    if not is_public_url(url):
        return _invalid_url(f'URL must be a public http:// or https:// address. Received: {url}')

    tags = _clean_tags(request.data)
    data = recipe_from_url(url)
    if data is None:
        # Scraper couldn't handle it: create a placeholder and let the LLM task fill it in
        recipe = Recipe.objects.create(
            user=data_user(request.user),
            tags=tags,
            name='Processing recipe...',
            description='Recipe extraction in progress. Please wait.',
            source_url=url,
        )
        process_llm_recipe_extraction.delay(recipe_id=recipe.id, url=url, user_id=recipe.user_id,
                                                llm_user_id=request.user.id)
        return _processing_response(request, recipe)

    ingredients, steps, nutrients = extracted_contents(data)
    with transaction.atomic():
        recipe = Recipe.objects.create(
            user=data_user(request.user),
            tags=tags,
            name=str(data.get('title') or data.get('name') or 'Untitled Recipe')[:255],
            description=data.get('description') or '',
            image_url=data.get('image') or '',
            source_url=url,
            serves=extracted_serves(data),
        )
        save_recipe_contents(recipe, ingredients, steps, nutrients)
    return _created_response(request, recipe)


def _create_from_file(request):
    file = request.FILES.get('file')
    if not file:
        return _missing_field(
            "Missing file parameter",
            'When recipe_source is "file", you must provide a "file" field containing the image')

    try:
        image = Image.open(file)
        image_format = image.format.lower()
        image.verify()
        file.seek(0)  # verify() consumes the file
    except Exception as e:
        logger.warning(f"Invalid image upload '{file.name}' from user {request.user.id}: {e}")
        return handle_file_upload_error(
            'type', file.name, allowed_types=['PNG', 'JPEG', 'GIF', 'WEBP', 'BMP']
        ).to_response()

    tags = _clean_tags(request.data)

    # Extension comes from the image content, never from the client's file name
    extension = 'jpeg' if image_format == 'mpo' else image_format
    file_name = f"recipe_images/{request.user.id}_{str(uuid.uuid4())[:8]}.{extension}"
    try:
        saved_path = default_storage.save(file_name, file)
        image_url = get_storage_url(saved_path)
    except Exception as e:
        logger.error(f"Failed to save image for user {request.user.id}: {e}")
        return handle_file_upload_error('upload', file.name).to_response()

    recipe = Recipe.objects.create(
        user=data_user(request.user),
        tags=tags,
        name='Processing recipe from image...',
        description='Recipe OCR extraction in progress. Please wait.',
        image_url=image_url,
    )
    process_ocr_recipe_extraction.delay(recipe_id=recipe.id, image_path=saved_path, user_id=recipe.user_id,
                                        llm_user_id=request.user.id)
    return _processing_response(request, recipe)


def _create_explicit(request):
    name = _text(request.data.get('name'), 'name', 255)
    if not name:
        return _missing_field("Missing recipe name", 'When recipe_source is "explicit", you must provide a "name" field')

    # Validate everything before writing anything
    ingredients = _clean_ingredients(request.data.get('ingredients', []))
    steps = _clean_steps(request.data.get('steps', []))
    description = _text(request.data.get('description'), 'description')
    tags = _clean_tags(request.data)
    image_url = _text(request.data.get('image_url'), 'image_url') or None

    with transaction.atomic():
        recipe = Recipe.objects.create(
            user=data_user(request.user),
            tags=tags,
            name=name,
            description=description,
            image_url=image_url,
            serves=parse_serves_value(request.data.get('serves')),
        )
        save_recipe_contents(recipe, ingredients, steps)
    return _created_response(request, recipe)


_CREATORS = {'url': _create_from_url, 'file': _create_from_file, 'explicit': _create_explicit}


@extend_schema(
    methods=['GET'],
    operation_id='recipe_list',
    responses={200: {'description': 'List of recipes'}}
)
@extend_schema(
    methods=['POST'],
    request={
        'application/json': {
            'oneOf': [
                {
                    'type': 'object',
                    'properties': {
                        'recipe_source': {'type': 'string', 'enum': ['url']},
                        'url': {'type': 'string', 'example': 'https://example.com/recipe'}
                    },
                    'required': ['recipe_source', 'url']
                },
                {
                    'type': 'object',
                    'properties': {
                        'recipe_source': {'type': 'string', 'enum': ['explicit']},
                        'name': {'type': 'string', 'example': 'Chocolate Chip Cookies'},
                        'description': {'type': 'string', 'example': 'Classic cookies'},
                        'image_url': {'type': 'string', 'format': 'uri', 'example': '/media/uploads/images/1_437d4f2c.png', 'description': 'Optional image URL for the recipe'},
                        'serves': {'type': 'integer', 'example': 4},
                        'ingredients': {
                            'type': 'array',
                            'items': {
                                'type': 'object',
                                'properties': {
                                    'name': {'type': 'string'},
                                    'quantity': {'type': 'number'},
                                    'unit': {'type': 'string'}
                                }
                            }
                        },
                        'steps': {
                            'type': 'array',
                            'items': {
                                'type': 'object',
                                'properties': {
                                    'description': {'type': 'string'},
                                    'order': {'type': 'integer', 'description': 'Optional step order (defaults to array index + 1)'}
                                }
                            }
                        }
                    },
                    'required': ['recipe_source']
                },
                {
                    'type': 'object',
                    'properties': {
                        'recipe_source': {'type': 'string', 'enum': ['file']},
                        'file': {'type': 'string', 'format': 'binary', 'description': 'Image file containing recipe'}
                    },
                    'required': ['recipe_source', 'file']
                }
            ]
        },
        'multipart/form-data': {
            'type': 'object',
            'properties': {
                'recipe_source': {'type': 'string', 'enum': ['file']},
                'file': {'type': 'string', 'format': 'binary', 'description': 'Image file containing recipe'}
            },
            'required': ['recipe_source', 'file']
        }
    },
    responses={
        201: {
            'description': 'Recipe created successfully (may be a placeholder if processing async)',
            'content': {
                'application/json': {
                    'example': {
                        'id': 1,
                        'name': 'Processing recipe from image...',
                        'description': 'Recipe OCR extraction in progress. Please wait.',
                        'image_url': '/media/recipe_images/1_abc123.png',
                        'status': 'processing',
                        'ingredients': [],
                        'steps': []
                    }
                }
            }
        }
    }
)
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_list(request):
    if request.method == 'GET':
        warnings = Warnings(request.user)
        recipes = Recipe.objects.filter(user=data_user(request.user)).order_by('id').prefetch_related('ingredients')
        return Response({'recipes': [{
            'id': recipe.id,
            'name': recipe.name,
            'image_url': get_media_url(recipe.image_url),
            **_personal_fields(recipe, request.user),
            'times_made': recipe.times_made,
            'warnings': warnings.for_recipe(recipe),
        } for recipe in recipes]})

    _require_object(request.data)
    source = request.data.get('recipe_source')
    if not source:
        return _missing_field("Missing recipe_source parameter", 'Must specify one of: "url", "file", or "explicit"')

    create = _CREATORS.get(str(source))
    if not create:
        return APIError(
            error_code=ErrorCodes.INVALID_FIELD_VALUE,
            message="Invalid recipe_source",
            details=f'recipe_source must be one of: "url", "file", or "explicit". Received: "{source}"'
        ).to_response()
    return create(request)


@extend_schema(
    methods=['GET'],
    operation_id='recipe_detail',
    responses={
        200: {
            'description': 'Recipe details',
            'content': {
                'application/json': {
                    'example': {
                        'id': 1,
                        'name': 'Recipe Name',
                        'description': 'Recipe description',
                        'ingredients': [{'name': 'flour', 'quantity': 2, 'unit': 'cups'}],
                        'steps': [{'description': 'Mix ingredients'}]
                    }
                }
            }
        }
    }
)
@extend_schema(
    methods=['PATCH'],
    request={
        'application/json': {
            'type': 'object',
            'properties': {
                'name': {'type': 'string', 'description': 'Recipe name'},
                'description': {'type': 'string', 'description': 'Recipe description'},
                'serves': {'type': 'integer', 'description': 'Number of servings'},
                'tags': {'type': 'array', 'items': {'type': 'string'}},
                'ingredients': {
                    'type': 'array',
                    'description': 'Updated ingredients list',
                    'items': {
                        'type': 'object',
                        'properties': {
                            'name': {'type': 'string'},
                            'quantity': {'type': 'number'},
                            'unit': {'type': 'string'}
                        }
                    }
                },
                'steps': {
                    'type': 'array',
                    'description': 'Updated cooking steps',
                    'items': {
                        'type': 'object',
                        'properties': {
                            'description': {'type': 'string'}
                        }
                    }
                }
            }
        },
    },
    responses={200: {'description': 'Recipe updated successfully'}}
)
@extend_schema(
    methods=['DELETE'],
    responses={200: {'description': 'Recipe deleted successfully'}}
)
@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_detail(request, recipe_id):
    # GET may read any recipe (popular recipes); PATCH/DELETE only your own, never trending ones
    recipe = Recipe.objects.filter(id=recipe_id).first()
    if not recipe:
        return handle_not_found_error("Recipe", recipe_id).to_response()

    if request.method == 'GET':
        return Response(_recipe_to_dict(recipe, request.user, Warnings(request.user)))

    if recipe.is_trending or recipe.user_id != data_user(request.user).id:
        action = 'modify' if request.method == 'PATCH' else 'delete'
        return handle_permission_denied_error(action, 'recipe').to_response()

    if request.method == 'DELETE':
        recipe.delete()
        return Response(status=204)

    _require_object(request.data)
    name = request.data.get('name')
    description = request.data.get('description')
    favorite = request.data.get('favorite')
    serves = request.data.get('serves')
    ingredients = request.data.get('ingredients')
    steps = request.data.get('steps')

    if name:
        recipe.name = _text(name, 'name', 255)
    if description:
        recipe.description = _text(description, 'description')
    if favorite is not None:
        # Form data sends booleans as strings
        recipe.favorite = str(favorite).lower() not in ('', 'false', '0')
    if serves is not None:
        recipe.serves = parse_serves_value(serves)
    if 'tags' in request.data:
        recipe.tags = _clean_tags(request.data)
    if ingredients is not None:
        ingredients = _clean_ingredients(ingredients)
    if steps is not None:
        steps = _clean_steps(steps)

    with transaction.atomic():
        recipe.save()
        if ingredients is not None:
            replace_ingredients(recipe, ingredients)
        if steps is not None:
            recipe.steps.all().delete()
            save_recipe_contents(recipe, steps=steps)

    return Response({'message': f'Recipe {recipe_id} edited'})

@extend_schema(
    methods=['POST'],
    operation_id='recipe_made',
    responses={
        200: {
            'description': 'Recipe times_made incremented successfully',
            'content': {
                'application/json': {
                    'example': {'message': 'Recipe made count updated', 'times_made': 3}
                }
            }
        }
    }
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_made(request, recipe_id):
    """Increment the times_made counter for a recipe when it's used.
    
    Allows any authenticated user to mark any recipe as made (for popular recipes feature).
    """
    # F() so concurrent requests don't lose increments
    if not Recipe.objects.filter(id=recipe_id).update(times_made=F('times_made') + 1):
        return handle_not_found_error("Recipe", recipe_id).to_response()
    # The date is household history, so only the household that owns the recipe sets it
    Recipe.objects.filter(id=recipe_id, user=data_user(request.user)).update(last_made_at=timezone.now())

    recipe = Recipe.objects.get(id=recipe_id)
    return Response({
        'message': 'Recipe made count updated',
        'times_made': recipe.times_made,
        'last_made_at': _personal_fields(recipe, request.user)['last_made_at'],
    })


@extend_schema(
    methods=['POST'],
    operation_id='recipe_copy',
    responses={
        201: {
            'description': 'Recipe copied successfully',
            'content': {
                'application/json': {
                    'example': {
                        'id': 2,
                        'name': 'Spaghetti Bolognese',
                        'description': 'Hearty meat sauce',
                        'message': 'Recipe copied to your library'
                    }
                }
            }
        }
    }
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_copy(request, recipe_id):
    """Copy a recipe to the current user's library."""
    source_recipe = Recipe.objects.filter(id=recipe_id).first()
    if not source_recipe:
        return handle_not_found_error("Recipe", recipe_id).to_response()

    # Check if user already has this recipe (by name or same recipe)
    # This is optional - we could allow multiple copies if desired
    existing = Recipe.objects.filter(user=data_user(request.user), name=source_recipe.name).first()
    if existing:
        return Response({
            'id': existing.id,
            'name': existing.name,
            'message': 'This recipe is already in your library'
        }, status=200)
    
    with transaction.atomic():
        copied_recipe = Recipe.objects.create(
            user=data_user(request.user),
            name=source_recipe.name,
            description=source_recipe.description,
            image_url=source_recipe.image_url,
            source_url=source_recipe.source_url,
            serves=source_recipe.serves,
        )
        save_recipe_contents(
            copied_recipe,
            source_recipe.ingredients.values('name', 'quantity', 'unit', 'original_text'),
            source_recipe.steps.values('description', 'order'),
            source_recipe.nutrients.values('macro', 'mass'),
        )

    return Response({
        'id': copied_recipe.id,
        'name': copied_recipe.name,
        'message': 'Recipe added to your library'
    }, status=201)


def _levenshtein_distance(s1, s2):
    """Calculate Levenshtein distance between two strings."""
    if len(s1) < len(s2):
        return _levenshtein_distance(s2, s1)
    
    if len(s2) == 0:
        return len(s1)
    
    previous_row = list(range(len(s2) + 1))
    for i, c1 in enumerate(s1):
        current_row = [i + 1]
        for j, c2 in enumerate(s2):
            insertions = previous_row[j + 1] + 1
            deletions = current_row[j] + 1
            substitutions = previous_row[j] + (c1 != c2)
            current_row.append(min(insertions, deletions, substitutions))
        previous_row = current_row
    
    return previous_row[-1]

def _fuzzy_match_score(query_words, text_words, fuzziness):
    """Calculate fuzzy match score between query and text."""
    if fuzziness == 0:
        # Exact matching
        text_lower = ' '.join(text_words).lower()
        query_lower = ' '.join(query_words).lower()
        return 1.0 if query_lower in text_lower else 0.0
    
    elif fuzziness == 1:
        # Word-based matching
        matches = 0
        total_words = len(query_words)
        
        for query_word in query_words:
            for text_word in text_words:
                if query_word.lower() in text_word.lower():
                    matches += 1
                    break
        
        return matches / total_words if total_words > 0 else 0.0
    
    elif fuzziness == 2:
        # Typo-tolerant matching with Levenshtein distance
        matches = 0
        total_words = len(query_words)
        
        for query_word in query_words:
            best_match = 0
            for text_word in text_words:
                # Calculate similarity ratio
                similarity = SequenceMatcher(None, query_word.lower(), text_word.lower()).ratio()
                
                # Also check Levenshtein distance for short words
                if len(query_word) <= 10:
                    distance = _levenshtein_distance(query_word.lower(), text_word.lower())
                    max_len = max(len(query_word), len(text_word))
                    levenshtein_similarity = 1 - (distance / max_len) if max_len > 0 else 0
                    similarity = max(similarity, levenshtein_similarity)
                
                # A partly typed word ("pan") should find "pancakes"
                if len(query_word) >= 3 and query_word.lower() in text_word.lower():
                    similarity = 1.0

                best_match = max(best_match, similarity)
            
            # Consider it a match if similarity is above threshold
            if best_match >= 0.6:  # 60% similarity threshold
                matches += best_match
        
        return matches / total_words if total_words > 0 else 0.0
    
    return 0.0


@extend_schema(
    methods=['GET'],
    operation_id='recipe_search',
    parameters=[
        OpenApiParameter(
            name='q',
            type=OpenApiTypes.STR,
            location=OpenApiParameter.QUERY,
            description='Search query for recipe name and description',
            required=True
        ),
        OpenApiParameter(
            name='limit',
            type=OpenApiTypes.INT,
            location=OpenApiParameter.QUERY,
            description='Maximum number of results to return (default: 50)',
            required=False
        ),
        OpenApiParameter(
            name='fuzziness',
            type=OpenApiTypes.INT,
            location=OpenApiParameter.QUERY,
            description='Fuzziness level: 0=exact, 1=word-based, 2=typo-tolerant (default: 2)',
            required=False
        )
    ],
    responses={
        200: {
            'description': 'Search results with relevance scores',
            'content': {
                'application/json': {
                    'example': {
                        'results': [
                            {
                                'id': 1,
                                'name': 'Chocolate Chip Cookies',
                                'description': 'Classic homemade cookies',
                                'image_url': 'https://example.com/image.jpg',
                                'times_made': 5,
                                'score': 0.95
                            }
                        ],
                        'total': 1,
                        'query': 'chocolate',
                        'fuzziness': 2
                    }
                }
            }
        }
    }
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_search(request):
    """Enhanced fuzzy text search for recipes by name and description."""
    query = request.GET.get('q', '').strip()
    limit = _limit_param(request, 50)
    try:
        fuzziness = int(request.GET.get('fuzziness', 2))
    except ValueError:
        fuzziness = None  # rejected below

    if not query:
        return APIError(
            error_code=ErrorCodes.MISSING_REQUIRED_FIELD,
            message="Missing search query",
            details="The 'q' parameter is required to search for recipes."
        ).to_response()
    
    # Validate fuzziness level
    if fuzziness not in [0, 1, 2]:
        return APIError(
            error_code=ErrorCodes.INVALID_FIELD_VALUE,
            message="Invalid fuzziness level",
            details="Fuzziness must be 0 (exact), 1 (word-based), or 2 (typo-tolerant)."
        ).to_response()
    
    query_words = re.findall(r'\b\w+\b', query.lower())
    scored_recipes = []
    for recipe in Recipe.objects.filter(user=data_user(request.user)).prefetch_related('ingredients'):
        text_words = re.findall(r'\b\w+\b', f"{recipe.name} {recipe.description}".lower())
        score = _fuzzy_match_score(query_words, text_words, fuzziness)
        if score > 0:
            scored_recipes.append((recipe, score))

    # Sort by score (descending), then by times_made, then by date_added
    scored_recipes.sort(key=lambda x: (-x[1], -x[0].times_made, -x[0].date_added.timestamp()))

    results = []
    warnings = Warnings(request.user)
    for recipe, score in scored_recipes[:limit]:
        data = _recipe_to_dict(recipe, request.user, warnings, include_related=False)
        del data['serves']
        results.append({**data, 'score': round(score, 3)})

    return Response({
        'results': results,
        'total': len(results),
        'query': query,
        'fuzziness': fuzziness
    })


@extend_schema(
    methods=['GET'],
    operation_id='recipe_popular',
    parameters=[
        OpenApiParameter(
            name='limit',
            type=OpenApiTypes.INT,
            location=OpenApiParameter.QUERY,
            description='Maximum number of recipes to return (default: 10, max: 100)',
            required=False
        )
    ],
    responses={
        200: {
            'description': 'Globally popular recipes sorted by times_made',
            'content': {
                'application/json': {
                    'example': {
                        'results': [
                            {
                                'id': 1,
                                'name': 'Spaghetti Bolognese',
                                'description': 'Hearty meat sauce',
                                'image_url': 'https://example.com/spag.jpg',
                                'source_url': 'https://example.com/recipe',
                                'date_added': '2025-10-31T12:00:00Z',
                                'times_made': 42,
                                'serves': 4
                            }
                        ],
                        'total': 1
                    }
                }
            }
        }
    }
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
@authentication_classes([BearerTokenAuthentication])
@safe_api_call
def recipe_popular(request):
    """Return globally popular recipes ordered by times_made (desc), then date_added (desc).
    Only returns recipes with unique source_urls, keeping the oldest recipe for each source_url.
    """
    limit = _limit_param(request, 10)
    warnings = Warnings(request.user)

    # Prefer trending recipes if available
    latest_trending = TrendingRecipe.objects.order_by('-week').first()
    if latest_trending:
        trending = TrendingRecipe.objects.filter(
            week=latest_trending.week
        ).select_related('recipe').order_by('position')[:limit]
        results = [_recipe_to_dict(t.recipe, request.user, warnings, include_related=False) for t in trending]
        return Response({'results': results, 'total': len(results)})

    # Fallback: most made, keeping only the oldest recipe for each source_url
    has_source = Q(source_url__isnull=False) & ~Q(source_url='')
    oldest_per_source = (
        Recipe.objects.filter(has_source)
        .order_by('source_url', 'date_added', 'id')
        .distinct('source_url')
        .values('id')
    )
    recipes = Recipe.objects.filter(
        Q(id__in=oldest_per_source) | ~has_source
    ).order_by('-times_made', '-date_added')[:limit]

    results = []
    for recipe in recipes:
        data = _recipe_to_dict(recipe, request.user, warnings, include_related=False)
        del data['favorite']
        results.append(data)

    return Response({'results': results, 'total': len(results)})


@extend_schema(
    methods=['GET'],
    operation_id='trending_recipes_list',
    summary='Get trending recipes',
    description='Get trending recipes for a specific week. If no week is provided, returns the most recent week.',
    parameters=[
        OpenApiParameter(
            name='week',
            type=OpenApiTypes.STR,
            location=OpenApiParameter.QUERY,
            required=False,
            description='Week in format YYYY-WW (e.g., "2025-01"). If not provided, returns most recent week.',
        ),
    ],
    responses={
        200: {
            'description': 'List of trending recipes for the specified week',
            'content': {
                'application/json': {
                    'schema': {
                        'type': 'object',
                        'properties': {
                            'week': {'type': 'string', 'example': '2025-01'},
                            'week_start_date': {'type': 'string', 'format': 'date', 'example': '2025-01-06'},
                            'recipes': {
                                'type': 'array',
                                'items': {
                                    'type': 'object',
                                    'properties': {
                                        'id': {'type': 'integer'},
                                        'spoonacular_id': {'type': 'integer'},
                                        'title': {'type': 'string'},
                                        'description': {'type': 'string'},
                                        'image_url': {'type': 'string'},
                                        'source_url': {'type': 'string'},
                                        'ready_in_minutes': {'type': 'integer'},
                                        'servings': {'type': 'integer'},
                                        'position': {'type': 'integer'},
                                        'recipe_data': {'type': 'object'},
                                    }
                                }
                            },
                            'count': {'type': 'integer'},
                        }
                    }
                }
            }
        },
        404: {'description': 'No trending recipes found for the specified week'},
    }
)
@api_view(['GET'])
@permission_classes([AllowAny])
def trending_recipes_list(request):
    """
    Get trending recipes for a specific week.
    If no week is provided, returns the most recent week available.
    """
    week = request.query_params.get('week')
    if not week:
        latest = TrendingRecipe.objects.order_by('-week').first()
        if not latest:
            return Response({'error': 'No trending recipes available'}, status=404)
        week = latest.week

    trending = list(
        TrendingRecipe.objects.filter(week=week).select_related('recipe').order_by('position')
    )
    if not trending:
        return Response({'error': f'No trending recipes found for week {week}'}, status=404)

    warnings = Warnings(request.user)
    recipes_data = [
        {
            **_recipe_to_dict(t.recipe, request.user, warnings),
            'spoonacular_id': t.spoonacular_id,
            'ready_in_minutes': t.ready_in_minutes,
            'position': t.position,
            'recipe_data': t.recipe_data,  # Full Spoonacular data for reference
            'created_at': t.created_at.isoformat() if t.created_at else None,
        }
        for t in trending
    ]
    week_start_date = trending[0].week_start_date

    return Response({
        'week': week,
        'week_start_date': week_start_date.isoformat() if week_start_date else None,
        'recipes': recipes_data,
        'count': len(recipes_data),
    })


@extend_schema(
    methods=['GET'],
    operation_id='trending_recipes_weeks',
    summary='List available weeks with trending recipes',
    description='Get a list of all weeks that have trending recipes available.',
    responses={
        200: {
            'description': 'List of available weeks',
            'content': {
                'application/json': {
                    'schema': {
                        'type': 'object',
                        'properties': {
                            'weeks': {
                                'type': 'array',
                                'items': {
                                    'type': 'object',
                                    'properties': {
                                        'week': {'type': 'string', 'example': '2025-01'},
                                        'week_start_date': {'type': 'string', 'format': 'date', 'example': '2025-01-06'},
                                        'recipe_count': {'type': 'integer', 'example': 10},
                                    }
                                }
                            },
                            'count': {'type': 'integer'},
                        }
                    }
                }
            }
        },
    }
)
@api_view(['GET'])
@permission_classes([AllowAny])
def trending_recipes_weeks(request):
    """
    Get a list of all weeks that have trending recipes available.
    """
    # Get distinct weeks with recipe counts
    weeks_data = TrendingRecipe.objects.values('week', 'week_start_date').annotate(
        recipe_count=Count('id')
    ).order_by('-week')
    
    weeks_list = []
    for week_info in weeks_data:
        weeks_list.append({
            'week': week_info['week'],
            'week_start_date': week_info['week_start_date'].isoformat() if week_info['week_start_date'] else None,
            'recipe_count': week_info['recipe_count'],
        })
    
    return Response({
        'weeks': weeks_list,
        'count': len(weeks_list),
    })

