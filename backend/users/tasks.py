from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail

from .account import reset_url
from .models import User


@shared_task(ignore_result=True)
def send_password_reset(email):
	if not settings.EMAIL_HOST:
		return
	for user in User.objects.filter(email__iexact=email, is_active=True):
		if user.has_usable_password():
			send_mail(
				'Reset your password',
				f'Hi {user.username},\n\nUse this link to choose a new password:\n{reset_url(user)}\n\n'
				'If you did not ask for this, you can ignore this email.\n',
				None,
				[user.email],
			)
