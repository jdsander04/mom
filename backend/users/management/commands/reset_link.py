from django.core.management.base import BaseCommand, CommandError

from users.account import reset_url
from users.models import User


class Command(BaseCommand):
	help = 'Print a password reset link for a user (for when email is not configured).'

	def add_arguments(self, parser):
		parser.add_argument('username')

	def handle(self, *args, **options):
		user = User.objects.filter(username=options['username'], is_active=True).first()
		if user is None:
			raise CommandError(f"No active user named '{options['username']}'")
		self.stdout.write(reset_url(user))
