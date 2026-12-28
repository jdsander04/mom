from django.utils import timezone
from rest_framework.authentication import TokenAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission

from users.models import API_KEY_PREFIX, ApiKey, OAuthGrant

OAUTH_ACCESS_PREFIX = 'moat_'


class BearerTokenAuthentication(TokenAuthentication):
    """A login token, an API key (`mom_...`), or a connected app's access token (`moat_...`)."""
    keyword = 'Bearer'

    def authenticate_credentials(self, key):
        if key.startswith(OAUTH_ACCESS_PREFIX):
            grant = OAuthGrant.objects.select_related('user').filter(
                access_hash=ApiKey.hash(key), access_expires_at__gt=timezone.now()).first()
            if grant is None or not grant.user.is_active:
                raise AuthenticationFailed('Invalid or expired token.')
            return grant.user, grant
        if not key.startswith(API_KEY_PREFIX):
            return super().authenticate_credentials(key)
        api_key = ApiKey.objects.select_related('user').filter(key_hash=ApiKey.hash(key)).first()
        if api_key is None or not api_key.user.is_active:
            raise AuthenticationFailed('Invalid API key.')
        ApiKey.objects.filter(pk=api_key.pk).update(last_used_at=timezone.now())
        return api_key.user, api_key


class NotApiKey(BasePermission):
    """For account, key, household and password endpoints."""
    message = 'API keys cannot use this endpoint.'

    def has_permission(self, request, view):
        parts = get_authorization_header(request).split()
        agent = (API_KEY_PREFIX.encode(), OAUTH_ACCESS_PREFIX.encode())
        return not (len(parts) == 2 and parts[1].startswith(agent))
