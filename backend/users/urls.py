from django.urls import path
from . import account, chatgpt, household, oauth
from .views import ProfileImageView, ProfileImageFileView

urlpatterns = [
    path('household/', household.household, name='household'),
    path('household/invite/', household.household_invite, name='household_invite'),
    path('household/join/', household.household_join, name='household_join'),
    path('household/leave/', household.household_leave, name='household_leave'),
    path('household/members/<int:user_id>/', household.household_member, name='household_member'),
    path('chatgpt/', chatgpt.account_view, name='chatgpt'),
    path('chatgpt/start/', chatgpt.start_view, name='chatgpt_start'),
    path('chatgpt/finish/', chatgpt.finish_view, name='chatgpt_finish'),
    path('oauth/approve/', oauth.approve, name='oauth_approve'),
    path('oauth/grants/', oauth.grants, name='oauth_grants'),
    path('oauth/grants/<int:grant_id>/', oauth.grant_detail, name='oauth_grant_detail'),
    path('oauth/whoami/', oauth.whoami, name='oauth_whoami'),
    path('api-keys/', account.api_keys, name='api_keys'),
    path('api-keys/<int:key_id>/', account.api_key_detail, name='api_key_detail'),
    path('auth/password-reset/', account.password_reset, name='password_reset'),
    path('auth/password-reset/confirm/', account.password_reset_confirm, name='password_reset_confirm'),
    path('users/me/profile-image/', ProfileImageView.as_view(), name='profile-image'),
    path('users/me/profile-image/file/', ProfileImageFileView.as_view(), name='profile-image-file'),
]


