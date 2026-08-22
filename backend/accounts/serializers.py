from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from rest_framework import serializers

from .models import Follow, Profile

User = get_user_model()


class AuthorSerializer(serializers.ModelSerializer):
    """Minimal user representation embedded in posts and comments."""

    display_name = serializers.CharField(source='profile.display_name', read_only=True)
    avatar = serializers.ImageField(source='profile.avatar', read_only=True)

    class Meta:
        model = User
        fields = ('id', 'username', 'display_name', 'avatar')


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'password')

    def validate_username(self, value):
        # The username doubles as the public @handle and appears in URLs, so it
        # has to stay URL-safe and not collide with our own route names.
        if not value.replace('_', '').isalnum():
            raise serializers.ValidationError(
                'Handles may only contain letters, numbers and underscores.'
            )
        if value.lower() in {'me', 'admin', 'api', 'auth', 'posts', 'timeline', 'comments'}:
            raise serializers.ValidationError('That handle is reserved.')
        # MySQL's default collation is case-insensitive but SQLite's is not, so an
        # explicit iexact check keeps behaviour identical across both databases.
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('That handle is already taken.')
        return value

    def validate_password(self, value):
        validate_password(value)
        return value

    @transaction.atomic
    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class ProfileSerializer(serializers.ModelSerializer):
    """The authenticated user's own profile -- readable and writable."""

    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    post_count = serializers.IntegerField(read_only=True)
    follower_count = serializers.IntegerField(read_only=True)
    following_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Profile
        fields = (
            'username', 'email', 'display_name', 'bio', 'avatar',
            'post_count', 'follower_count', 'following_count', 'created_at',
        )
        read_only_fields = ('created_at',)


class PublicProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    post_count = serializers.IntegerField(read_only=True)
    follower_count = serializers.IntegerField(read_only=True)
    following_count = serializers.IntegerField(read_only=True)
    is_following = serializers.BooleanField(read_only=True)
    is_self = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            'username', 'display_name', 'bio', 'avatar',
            'post_count', 'follower_count', 'following_count',
            'is_following', 'is_self', 'created_at',
        )

    def get_is_self(self, obj):
        request = self.context.get('request')
        return bool(request and request.user.pk == obj.user_id)


class FollowSerializer(serializers.ModelSerializer):
    user = AuthorSerializer(read_only=True)

    class Meta:
        model = Follow
        fields = ('id', 'user', 'created_at')
