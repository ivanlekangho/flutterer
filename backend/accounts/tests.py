from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Follow, Profile

User = get_user_model()


class ApiTestCase(APITestCase):
    def setUp(self):
        # Throttle counters live in the cache, which is process-wide and
        # survives between tests. Without this, later tests trip the 20/hour
        # auth limit and fail for reasons unrelated to what they assert.
        cache.clear()

    def make_user(self, username, password='sturdy-passphrase-42'):
        return User.objects.create_user(username=username, password=password)

    def auth(self, user):
        response = self.client.post(
            reverse('login'),
            {'username': user.username, 'password': 'sturdy-passphrase-42'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.client.credentials(
            HTTP_AUTHORIZATION=f'Bearer {response.data["access"]}'
        )
        return response.data


class RegistrationTests(ApiTestCase):
    def test_register_creates_user_and_profile(self):
        response = self.client.post(
            reverse('register'),
            {'username': 'mira', 'email': 'mira@example.com',
             'password': 'sturdy-passphrase-42'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('password', response.data)
        self.assertTrue(Profile.objects.filter(user__username='mira').exists())

    def test_weak_password_rejected(self):
        response = self.client.post(
            reverse('register'),
            {'username': 'mira', 'password': '123'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_handle_collision_is_case_insensitive(self):
        self.make_user('mira')
        response = self.client.post(
            reverse('register'),
            {'username': 'MIRA', 'password': 'sturdy-passphrase-42'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_reserved_handle_rejected(self):
        response = self.client.post(
            reverse('register'),
            {'username': 'me', 'password': 'sturdy-passphrase-42'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class TokenTests(ApiTestCase):
    def test_login_returns_pair_and_user(self):
        user = self.make_user('mira')
        data = self.auth(user)
        self.assertIn('access', data)
        self.assertIn('refresh', data)
        self.assertEqual(data['user']['username'], 'mira')

    def test_refresh_rotates_and_blacklists_old_token(self):
        user = self.make_user('mira')
        login = self.client.post(
            reverse('login'),
            {'username': 'mira', 'password': 'sturdy-passphrase-42'},
            format='json',
        )
        original_refresh = login.data['refresh']

        first = self.client.post(
            reverse('refresh'), {'refresh': original_refresh}, format='json'
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertIn('refresh', first.data)
        self.assertNotEqual(first.data['refresh'], original_refresh)

        # Replaying the original token must fail now that it is blacklisted.
        replay = self.client.post(
            reverse('refresh'), {'refresh': original_refresh}, format='json'
        )
        self.assertEqual(replay.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_protected_route_requires_token(self):
        response = self.client.get(reverse('me'))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ProfileTests(ApiTestCase):
    def test_get_and_patch_own_profile(self):
        user = self.make_user('mira')
        self.auth(user)

        response = self.client.get(reverse('me'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['username'], 'mira')
        self.assertEqual(response.data['follower_count'], 0)

        response = self.client.patch(
            reverse('me'), {'bio': 'building things', 'display_name': 'Mira'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['bio'], 'building things')

    def test_public_profile_reports_follow_state(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        self.auth(mira)

        url = reverse('public-profile', kwargs={'username': 'theo'})
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data['is_following'])
        self.assertFalse(response.data['is_self'])

        Follow.objects.create(follower=mira, following=theo)
        response = self.client.get(url)
        self.assertTrue(response.data['is_following'])

    def test_unknown_profile_returns_404(self):
        self.auth(self.make_user('mira'))
        response = self.client.get(
            reverse('public-profile', kwargs={'username': 'nobody'})
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class FollowTests(ApiTestCase):
    def test_follow_then_unfollow(self):
        mira = self.make_user('mira')
        self.make_user('theo')
        self.auth(mira)
        url = reverse('follow', kwargs={'username': 'theo'})

        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Follow.objects.count(), 1)

        # Repeating the request is safe and does not duplicate the row.
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(Follow.objects.count(), 1)

        response = self.client.delete(url)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(Follow.objects.count(), 0)

        # DELETE stays idempotent when nothing is there to remove.
        response = self.client.delete(url)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_cannot_follow_self(self):
        mira = self.make_user('mira')
        self.auth(mira)
        response = self.client.post(
            reverse('follow', kwargs={'username': 'mira'})
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Follow.objects.count(), 0)
