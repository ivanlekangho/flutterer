from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from accounts.serializers import AuthorSerializer

from .models import Comment, Post

MAX_IMAGE_BYTES = 5 * 1024 * 1024


def validate_image_size(image):
    if image and image.size > MAX_IMAGE_BYTES:
        raise serializers.ValidationError('Images must be 5 MB or smaller.')
    return image


class PostSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    body = serializers.CharField(
        max_length=settings.POST_BODY_MAX_LENGTH,
        trim_whitespace=True,
        allow_blank=False,
    )
    image = serializers.ImageField(
        required=False, allow_null=True, validators=[validate_image_size]
    )
    # Populated by PostQuerySet.for_viewer(). The getattr fallbacks cover the
    # response to a create/update, where the fresh instance has no annotations.
    like_count = serializers.SerializerMethodField()
    comment_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    is_author = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = (
            'id', 'author', 'body', 'image', 'created_at', 'edited_at',
            'like_count', 'comment_count', 'is_liked', 'is_author',
        )
        read_only_fields = ('created_at', 'edited_at')

    def get_like_count(self, obj):
        # `or` would be wrong here: an annotated count of 0 is falsy, so every
        # unliked post would fall through and hit the database again.
        count = getattr(obj, 'like_count', None)
        return obj.likes.count() if count is None else count

    def get_comment_count(self, obj):
        count = getattr(obj, 'comment_count', None)
        return obj.comments.count() if count is None else count

    def get_is_liked(self, obj):
        annotated = getattr(obj, 'is_liked', None)
        if annotated is not None:
            return annotated
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return obj.likes.filter(user=request.user).exists()

    def get_is_author(self, obj):
        request = self.context.get('request')
        return bool(request and request.user.pk == obj.author_id)

    def create(self, validated_data):
        validated_data['author'] = self.context['request'].user
        return super().create(validated_data)

    def update(self, instance, validated_data):
        instance = super().update(instance, validated_data)
        Post.objects.filter(pk=instance.pk).update(edited_at=timezone.now())
        instance.refresh_from_db(fields=['edited_at'])
        return instance


class CommentSerializer(serializers.ModelSerializer):
    author = AuthorSerializer(read_only=True)
    body = serializers.CharField(
        max_length=settings.COMMENT_BODY_MAX_LENGTH,
        trim_whitespace=True,
        allow_blank=False,
    )
    is_author = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = ('id', 'post', 'author', 'body', 'created_at', 'is_author')
        read_only_fields = ('post', 'created_at')

    def get_is_author(self, obj):
        request = self.context.get('request')
        return bool(request and request.user.pk == obj.author_id)
