from celery import shared_task
import logging
import base64
from datetime import timedelta
from decimal import Decimal
from django.core.files.storage import default_storage
from django.db import transaction
from django.utils import timezone
from django.contrib.auth import get_user_model
from .models import Recipe, TrendingRecipe
from .services import (
    _get_recipe_from_image,
    _get_recipe_from_llm,
    _get_text_from_website,
    extracted_contents,
    extracted_serves,
    fetch_trending_recipes_from_spoonacular,
    get_spoonacular_api_key,
    normalize_spoonacular_recipe_data,
    replace_ingredients,
    save_recipe_contents,
)

logger = logging.getLogger(__name__)
User = get_user_model()


def _get_or_create_trending_user():
    """Get or create a system user for trending recipes."""
    username = 'trending_recipes_system'
    try:
        user = User.objects.get(username=username)
    except User.DoesNotExist:
        # Create a system user (inactive, no password)
        user = User.objects.create_user(
            username=username,
            email='trending@system.local',
            is_active=False,
            is_staff=False,
        )
        logger.info(f"TRENDING_TASK: Created system user for trending recipes: {username}")
    return user


def _apply_extraction(recipe, data, source):
    """Fill a placeholder recipe with extracted data, or delete it if there is none."""
    ingredients, steps, nutrients = extracted_contents(data or {})
    if not data or data.get('is_recipe') is False or not (ingredients or steps):
        reason = (data or {}).get('reason') or 'no content'
        logger.warning(f"Deleting placeholder {recipe.id}: nothing extracted from {source} ({reason})")
        recipe.delete()
        return None

    with transaction.atomic():
        recipe.name = str(data.get('title') or data.get('name') or 'Untitled Recipe')[:255]
        recipe.description = data.get('description') or ''
        recipe.image_url = data.get('image') or recipe.image_url
        recipe.serves = extracted_serves(data)
        recipe.save()
        recipe.steps.all().delete()
        recipe.nutrients.all().delete()
        replace_ingredients(recipe, ingredients)
        save_recipe_contents(recipe, steps=steps, nutrients=nutrients)

    return {'id': recipe.id, 'name': recipe.name, 'status': 'completed'}


def _retry_or_give_up(task, exc, recipe_id, user_id):
    """Retry a failed extraction; delete the placeholder only once retries run out."""
    logger.error(f"Error extracting recipe {recipe_id}: {exc}", exc_info=True)
    if task.request.retries < task.max_retries:
        raise task.retry(exc=exc, countdown=60 * (task.request.retries + 1))
    Recipe.objects.filter(id=recipe_id, user_id=user_id).delete()
    return None


@shared_task(bind=True, max_retries=3)
def process_llm_recipe_extraction(self, recipe_id, url, user_id, llm_user_id=None):
    """Extract a recipe from a URL with the LLM and fill in the placeholder recipe."""
    try:
        recipe = Recipe.objects.filter(id=recipe_id, user_id=user_id).first()
        if not recipe:
            logger.error(f"Recipe {recipe_id} not found")
            return None

        text = _get_text_from_website(url)
        data = _get_recipe_from_llm(text, llm_user_id) if text else None
        return _apply_extraction(recipe, data, url)
    except Exception as e:
        return _retry_or_give_up(self, e, recipe_id, user_id)


@shared_task(bind=True, max_retries=3)
def process_ocr_recipe_extraction(self, recipe_id, image_path, user_id, llm_user_id=None):
    """Extract a recipe from an uploaded image and fill in the placeholder recipe."""
    try:
        recipe = Recipe.objects.filter(id=recipe_id, user_id=user_id).first()
        if not recipe:
            logger.error(f"Recipe {recipe_id} not found")
            return None

        with default_storage.open(image_path, 'rb') as file_obj:
            image_base64 = base64.b64encode(file_obj.read()).decode('utf-8')
        image_format = image_path.split('.')[-1].lower() if '.' in image_path else 'png'

        data = _get_recipe_from_image(image_base64, image_format, llm_user_id)
        # The placeholder already has the uploaded image; don't let the model replace it
        data.pop('image', None)
        return _apply_extraction(recipe, data, image_path)
    except Exception as e:
        return _retry_or_give_up(self, e, recipe_id, user_id)


@shared_task(bind=True, max_retries=3)
def fetch_weekly_trending_recipes(self):
    """
    Celery task to fetch trending recipes from Spoonacular API.
    Runs every Friday at 11pm to get top 10 trending recipes for the past week.
    
    Stores recipes with week identifier (YYYY-WW format) for historical access.
    """
    try:
        logger.info("TRENDING_TASK: Starting weekly trending recipes fetch")
        
        # Get API key
        try:
            api_key = get_spoonacular_api_key()
        except ValueError as e:
            logger.error(f"TRENDING_TASK: {e}")
            return {'status': 'error', 'message': str(e)}
        
        # Calculate current week (ISO week format: YYYY-WW)
        now = timezone.now()
        # Get ISO week number and year
        year, week_num, _ = now.isocalendar()
        week_str = f"{year}-{week_num:02d}"
        
        # Calculate week start date (Monday of the week)
        days_since_monday = now.weekday()  # Monday is 0
        week_start = now.date() - timedelta(days=days_since_monday)
        
        logger.info(f"TRENDING_TASK: Fetching recipes for week {week_str} (start: {week_start})")
        
        # Check if we already have recipes for this week
        existing_count = TrendingRecipe.objects.filter(week=week_str).count()
        if existing_count > 0:
            logger.warning(f"TRENDING_TASK: Recipes for week {week_str} already exist ({existing_count} recipes). Skipping.")
            return {
                'status': 'skipped',
                'message': f'Recipes for week {week_str} already exist',
                'week': week_str,
                'count': existing_count
            }
        
        # Fetch recipes from Spoonacular
        try:
            recipes = fetch_trending_recipes_from_spoonacular(
                api_key, number=10,
                exclude_ids=set(TrendingRecipe.objects.values_list('spoonacular_id', flat=True)),
            )
        except Exception as e:
            logger.error(f"TRENDING_TASK: Failed to fetch from Spoonacular: {e}")
            raise
        
        if not recipes or len(recipes) == 0:
            logger.warning("TRENDING_TASK: No recipes returned from Spoonacular")
            return {'status': 'error', 'message': 'No recipes returned from Spoonacular'}
        
        # Get system user for trending recipes
        trending_user = _get_or_create_trending_user()
        
        # Store recipes in database
        created_count = 0
        for position, recipe_data in enumerate(recipes, 1):
            try:
                recipe_data = recipe_data or {}
                normalized_recipe = recipe_data.get('normalized_recipe') or normalize_spoonacular_recipe_data(recipe_data)
                recipe_data['normalized_recipe'] = normalized_recipe

                spoonacular_id = recipe_data.get('id') or recipe_data.get('spoonacularId')
                if not spoonacular_id:
                    logger.warning(f"TRENDING_TASK: Recipe at position {position} has no ID, skipping")
                    continue

                # Extract recipe information
                title = normalized_recipe.get('name') or recipe_data.get('title') or 'Untitled Recipe'
                description = normalized_recipe.get('description', '') or recipe_data.get('summary', '')
                image_url = normalized_recipe.get('image_url') or recipe_data.get('image', '')
                source_url = normalized_recipe.get('source_url') or recipe_data.get('sourceUrl', '')
                ready_in_minutes = normalized_recipe.get('ready_in_minutes') or recipe_data.get('readyInMinutes')
                serves = normalized_recipe.get('serves')
                
                # Get or create the Recipe record
                # Check if a Recipe already exists for this spoonacular_id (via TrendingRecipe)
                existing_trending = TrendingRecipe.objects.filter(spoonacular_id=spoonacular_id).first()
                if existing_trending and existing_trending.recipe:
                    # Recipe already exists, reuse it
                    recipe = existing_trending.recipe
                    # Update recipe fields
                    recipe.name = title[:255]
                    recipe.description = description
                    recipe.image_url = image_url
                    recipe.source_url = source_url
                    recipe.serves = serves
                    recipe.is_trending = True  # Ensure it's marked as trending
                    recipe.save()
                    
                    recipe.steps.all().delete()
                    recipe.nutrients.all().delete()
                else:
                    # Create new Recipe (system-owned, marked as trending)
                    recipe = Recipe.objects.create(
                        user=trending_user,
                        name=title[:255],
                        description=description,
                        image_url=image_url,
                        source_url=source_url,
                        serves=serves,
                        times_made=0,
                        favorite=False,
                        is_trending=True,  # Mark as trending recipe
                    )
                
                ingredients = []
                for ingredient in normalized_recipe.get('ingredients', []):
                    if not isinstance(ingredient, dict):
                        continue
                    name = str(ingredient.get('name', '')).strip()
                    if not name:
                        continue
                    ingredients.append({
                        'name': name[:500],
                        'quantity': Decimal(str(ingredient.get('quantity', 0))),
                        'unit': str(ingredient.get('unit', '')).strip()[:100],
                        'original_text': str(ingredient.get('original_text', '')).strip()[:500],
                    })

                steps = []
                for step in normalized_recipe.get('steps', []):
                    if not isinstance(step, dict):
                        continue
                    step_description = str(step.get('description', '')).strip()
                    if step_description:
                        steps.append({
                            'description': step_description[:1000],
                            'order': step.get('order', len(steps) + 1),
                        })

                nutrients = []
                for nutrient in normalized_recipe.get('nutrients', []):
                    if not isinstance(nutrient, dict):
                        continue
                    macro = str(nutrient.get('macro', '')).strip()
                    if macro:
                        nutrients.append({'macro': macro[:100], 'mass': Decimal(str(nutrient.get('mass', 0)))})

                # Keeps carts that contain this recipe in sync on refresh
                replace_ingredients(recipe, ingredients)
                save_recipe_contents(recipe, steps=steps, nutrients=nutrients)

                # Create or update TrendingRecipe and link to Recipe
                trending_recipe, created = TrendingRecipe.objects.update_or_create(
                    week=week_str,
                    position=position,
                    defaults={
                        'spoonacular_id': spoonacular_id,
                        'recipe': recipe,  # Link to Recipe (required)
                        'ready_in_minutes': ready_in_minutes,
                        'recipe_data': recipe_data,  # Store full data for historical reference
                        'week_start_date': week_start,
                    }
                )
                
                if created:
                    created_count += 1
                    logger.info(f"TRENDING_TASK: Created trending recipe #{position}: {title} (Recipe ID: {recipe.id})")
                else:
                    logger.info(f"TRENDING_TASK: Updated trending recipe #{position}: {title} (Recipe ID: {recipe.id})")
                    
            except Exception as e:
                logger.error(f"TRENDING_TASK: Error saving recipe at position {position}: {e}", exc_info=True)
                continue
        
        logger.info(f"TRENDING_TASK: Successfully stored {created_count} trending recipes for week {week_str}")
        return {
            'status': 'success',
            'week': week_str,
            'count': created_count,
            'week_start': week_start.isoformat()
        }
        
    except Exception as e:
        logger.error(f"TRENDING_TASK: Unexpected error: {e}", exc_info=True)
        
        # Retry up to max_retries times
        if self.request.retries < self.max_retries:
            logger.info(f"TRENDING_TASK: Retrying (attempt {self.request.retries + 1})")
            raise self.retry(exc=e, countdown=300)  # Retry after 5 minutes
        
        return {'status': 'error', 'message': str(e)}

