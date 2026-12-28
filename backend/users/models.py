import hashlib
import secrets

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.conf import settings

def get_default_storage():
    """Lazy import of default storage to avoid import-time evaluation"""
    from django.core.files.storage import default_storage
    return default_storage

# Create your models here.
class User(AbstractUser):
    # Explicitly use default storage to ensure MinIO is used when enabled
    # storage=None uses DEFAULT_FILE_STORAGE from settings
    profile_image = models.FileField(
        upload_to='profile-images/',
        blank=True,
        null=True,
        storage=None  # None means use DEFAULT_FILE_STORAGE from settings (S3Boto3Storage when MinIO enabled)
    )
    # Set while this user is a member of someone else's household
    household_owner = models.ForeignKey(
        'self', null=True, blank=True, on_delete=models.SET_NULL, related_name='household_members')
    invite_code = models.CharField(max_length=32, null=True, blank=True, unique=True)

    @property
    def profile_image_url(self):
        if self.profile_image:
            try:
                # Use media_utils to convert S3 URLs to Django media URLs
                from core.media_utils import get_media_url
                url = self.profile_image.url
                return get_media_url(url)
            except Exception:
                return None
        return None


API_KEY_PREFIX = 'mom_'


class ApiKey(models.Model):
    """A long-lived credential for agents. Only its hash is stored."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    key_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)

    @staticmethod
    def hash(key):
        # The key is 256 random bits, so a fast unsalted hash is enough
        return hashlib.sha256(key.encode()).hexdigest()

    @classmethod
    def create(cls, user, name):
        key = API_KEY_PREFIX + secrets.token_urlsafe(32)
        return cls.objects.create(user=user, name=name, key_hash=cls.hash(key)), key


class ChatGPTAccount(models.Model):
	"""A person's Sign in with ChatGPT. Tokens are stored encrypted (users/chatgpt.py)."""
	user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	client_id = models.CharField(max_length=200, blank=True, default='')
	email = models.CharField(max_length=254, blank=True, default='')
	access_token = models.TextField(blank=True, default='')
	refresh_token = models.TextField(blank=True, default='')
	expires_at = models.DateTimeField(null=True, blank=True)
	last_error = models.CharField(max_length=300, blank=True, default='')
	# Only during a sign-in
	state = models.CharField(max_length=64, blank=True, default='')
	nonce = models.CharField(max_length=64, blank=True, default='')
	verifier = models.TextField(blank=True, default='')


class OAuthClient(models.Model):
	"""An app that registered to ask for access, such as ChatGPT."""
	client_id = models.CharField(max_length=64, unique=True)
	name = models.CharField(max_length=100)
	redirect_uris = models.JSONField()
	created_at = models.DateTimeField(auto_now_add=True)


class OAuthGrant(models.Model):
	"""One app a user allowed. Codes and tokens are stored hashed (ApiKey.hash)."""
	user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
	client = models.ForeignKey(OAuthClient, on_delete=models.CASCADE)
	redirect_uri = models.CharField(max_length=500)
	code_challenge = models.CharField(max_length=128)
	code_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
	code_expires_at = models.DateTimeField(null=True, blank=True)
	access_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
	access_expires_at = models.DateTimeField(null=True, blank=True)
	refresh_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
	refresh_expires_at = models.DateTimeField(null=True, blank=True)
	created_at = models.DateTimeField(auto_now_add=True)
