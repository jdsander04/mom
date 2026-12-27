from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema
from datetime import datetime
from users.household import data_user
from .models import MealPlan
from .serializers import MealPlanSerializer

MEAL_FIELDS = ('breakfast', 'lunch', 'dinner', 'snacks')


def _meals_from(data):
    """Return the meal lists present in the body, or None if the body is invalid."""
    if not isinstance(data, dict):
        return None
    meals = {key: data[key] for key in MEAL_FIELDS if key in data}
    if not all(isinstance(value, list) for value in meals.values()):
        return None
    return meals

@extend_schema(
    methods=['GET'],
    operation_id='meal_plan_list',
    responses={200: {'description': 'List of meal plans'}}
)
@extend_schema(
    methods=['DELETE'],
    operation_id='meal_plan_delete_all',
    responses={200: {'description': 'All meal plans deleted successfully'}}
)
@api_view(['GET', 'DELETE'])
@permission_classes([IsAuthenticated])
def meal_plan_list(request, userid):
    if request.method == 'GET':
        meal_plans = MealPlan.objects.filter(user=data_user(request.user))
        serializer = MealPlanSerializer(meal_plans, many=True)
        return Response({'meal_plans': serializer.data})
    elif request.method == 'DELETE':
        MealPlan.objects.filter(user=data_user(request.user)).delete()
        return Response({'message': 'All meal plans deleted successfully'})

@extend_schema(
    methods=['GET'],
    operation_id='meal_plan_detail',
    responses={200: {'description': 'Meal plan details'}}
)
@extend_schema(
    methods=['POST'],
    request={
        'application/json': {
            'type': 'object',
            'properties': {
                'breakfast': {'type': 'array', 'description': 'Breakfast items'},
                'lunch': {'type': 'array', 'description': 'Lunch items'},
                'dinner': {'type': 'array', 'description': 'Dinner items'},
                'snacks': {'type': 'array', 'description': 'Snack items'}
            }
        }
    },
    responses={201: {'description': 'Meal plan created successfully'}}
)
@extend_schema(
    methods=['PATCH'],
    request={
        'application/json': {
            'type': 'object',
            'properties': {
                'breakfast': {'type': 'array', 'description': 'Breakfast items'},
                'lunch': {'type': 'array', 'description': 'Lunch items'},
                'dinner': {'type': 'array', 'description': 'Dinner items'},
                'snacks': {'type': 'array', 'description': 'Snack items'}
            }
        }
    },
    responses={200: {'description': 'Meal plan updated successfully'}}
)
@extend_schema(
    methods=['DELETE'],
    operation_id='meal_plan_delete',
    responses={200: {'description': 'Meal plan deleted successfully'}}
)
@api_view(['GET', 'POST', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def meal_plan_detail(request, userid, date):
    try:
        day = datetime.strptime(date, '%Y-%m-%d').date()
    except ValueError:
        return Response({'error': 'Invalid date, expected YYYY-MM-DD'}, status=400)

    if request.method in ('POST', 'PATCH'):
        meals = _meals_from(request.data)
        if meals is None:
            return Response({'error': 'Invalid data'}, status=400)

    if request.method == 'POST':
        meal_plan, _ = MealPlan.objects.update_or_create(user=data_user(request.user), date=day, defaults=meals)
        return Response(MealPlanSerializer(meal_plan).data, status=201)

    meal_plan = MealPlan.objects.filter(user=data_user(request.user), date=day).first()
    if meal_plan is None:
        return Response({'error': 'Meal plan not found'}, status=404)

    if request.method == 'GET':
        return Response(MealPlanSerializer(meal_plan).data)

    if request.method == 'PATCH':
        for key, value in meals.items():
            setattr(meal_plan, key, value)
        meal_plan.save()
        return Response({'message': f'Meal plan for {date} updated'})

    meal_plan.delete()
    return Response({'message': f'Meal plan for {date} deleted'})
