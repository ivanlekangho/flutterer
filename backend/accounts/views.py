from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .models import Follow, Profile
from .serializers import (
    ProfileSerializer,
    PublicProfileSerializer,
    RegisterSerializer,
)

User = get_user_model()


class FluttererTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Return the signed-in user alongside the token pair.

    Saves the frontend a second request on every login just to learn who it
    logged in as.
    """

    def validate(self, attrs):
        data = super().validate(attrs)
        profile = getattr(self.user, 'profile', None)
        data['user'] = {
            'username': self.user.username,
            'display_name': profile.display_name if profile else '',
            'avatar': profile.avatar.url if profile and profile.avatar else None,
        }
        return data


class LoginView(TokenObtainPairView):
    serializer_class = FluttererTokenObtainPairSerializer
    throttle_scope = 'auth'


class RefreshView(TokenRefreshView):
    """Exchange a refresh token for a new access token.

    ROTATE_REFRESH_TOKENS is on, so the response also carries a *new* refresh
    token and blacklists the old one. The client must persist that new token --
    if it keeps replaying the original, the second refresh fails with 401 and
    the user gets logged out mid-session.
    """

    throttle_scope = 'auth'


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = (AllowAny,)
    throttle_scope = 'auth'


class MeView(generics.RetrieveUpdateAPIView):
    """GET/PATCH the authenticated user's own profile."""

    serializer_class = ProfileSerializer
    permission_classes = (IsAuthenticated,)

    def get_object(self):
        return get_object_or_404(
            Profile.objects.with_stats(self.request.user),
            user=self.request.user,
        )


class PublicProfileView(generics.RetrieveAPIView):
    serializer_class = PublicProfileSerializer
    permission_classes = (IsAuthenticated,)
    lookup_field = 'user__username'
    lookup_url_kwarg = 'username'

    def get_queryset(self):
        return Profile.objects.with_stats(self.request.user)


class FollowView(APIView):
    """POST to follow, DELETE to unfollow.

    Two explicit verbs instead of one toggle endpoint. A toggle cannot be safely
    retried -- a dropped response followed by a retry silently reverses the
    intended state -- while POST and DELETE are each idempotent.
    """

    permission_classes = (IsAuthenticated,)
    throttle_scope = 'write'

    def post(self, request, username):
        target = get_object_or_404(User, username=username)
        if target.pk == request.user.pk:
            return Response(
                {'detail': 'You cannot follow yourself.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            _, created = Follow.objects.get_or_create(
                follower=request.user, following=target
            )
        except IntegrityError:
            # Two concurrent follow requests: the unique constraint rejected the
            # loser. The desired end state already holds, so report success.
            created = False
        return Response(
            {'following': True},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, username):
        target = get_object_or_404(User, username=username)
        Follow.objects.filter(follower=request.user, following=target).delete()
        # 204 whether or not a row existed -- DELETE should be idempotent.
        return Response(status=status.HTTP_204_NO_CONTENT)
