from django.conf import settings
from django.db import models
from django.db.models import Count, Exists, OuterRef, Subquery
from django.db.models.functions import Coalesce


class PostQuerySet(models.QuerySet):
    def for_viewer(self, user):
        """Attach everything a feed card needs, in one query.

        Rendering a post needs the author, their profile, a like count, a comment
        count, and whether *this* viewer liked it. Done naively that is five
        queries per post -- a 20-post feed becomes 100+ round trips.

        The counts are correlated subqueries rather than ``annotate(Count(...))``
        twice over. Two Count aggregates in one query join both child tables at
        once, so rows multiply: a post with 3 likes and 4 comments reports 12 of
        each. ``distinct=True`` corrects the number but keeps the fan-out and
        makes the database de-duplicate a needlessly large intermediate result.
        Subqueries never join, so each count is computed independently.
        """
        like_count = Subquery(
            Like.objects.filter(post=OuterRef('pk'))
            .order_by()
            .values('post')
            .annotate(c=Count('id'))
            .values('c')[:1]
        )
        comment_count = Subquery(
            Comment.objects.filter(post=OuterRef('pk'))
            .order_by()
            .values('post')
            .annotate(c=Count('id'))
            .values('c')[:1]
        )
        viewer_like = Like.objects.filter(post=OuterRef('pk'), user_id=user.pk)

        return (
            self.select_related('author', 'author__profile')
            .annotate(
                # Coalesce because a post with zero likes yields no subquery row,
                # which would surface as null instead of 0.
                like_count=Coalesce(like_count, 0),
                comment_count=Coalesce(comment_count, 0),
                is_liked=Exists(viewer_like),
            )
        )


class Post(models.Model):
    objects = PostQuerySet.as_manager()

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='posts',
    )
    # CharField, not TextField: MySQL ignores max_length on TEXT columns, so a
    # CharField gives us varchar(500) and the length cap is enforced by the
    # database as well as the serializer.
    body = models.CharField(max_length=settings.POST_BODY_MAX_LENGTH)
    image = models.ImageField(upload_to='posts/%Y/%m/', blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Set explicitly on update rather than with auto_now, so "never edited"
    # stays distinguishable from "edited" instead of always looking touched.
    edited_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-id']
        indexes = [
            models.Index(fields=['author', '-id'], name='post_author_recent_idx'),
        ]

    def __str__(self):
        return f'@{self.author.username}: {self.body[:40]}'


class Comment(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='comments')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='comments',
    )
    body = models.CharField(max_length=settings.COMMENT_BODY_MAX_LENGTH)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']
        indexes = [
            models.Index(fields=['post', 'id'], name='comment_post_idx'),
        ]

    def __str__(self):
        return f'@{self.author.username} on post {self.post_id}'


class Like(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='likes')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='likes',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['post', 'user'], name='unique_post_like'),
        ]

    def __str__(self):
        return f'@{self.user.username} likes post {self.post_id}'
