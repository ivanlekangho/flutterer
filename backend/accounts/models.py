from django.conf import settings
from django.db import models
from django.db.models import Count, Exists, OuterRef, Subquery
from django.db.models.functions import Coalesce
from django.db.models.signals import post_save
from django.dispatch import receiver


def _count_subquery(queryset, group_by):
    """Correlated count that avoids multi-join row fan-out."""
    return Coalesce(
        Subquery(
            queryset.order_by().values(group_by).annotate(c=Count('id')).values('c')[:1]
        ),
        0,
    )


class ProfileQuerySet(models.QuerySet):
    def with_stats(self, viewer=None):
        from posts.models import Post

        return (
            self.select_related('user')
            .annotate(
                post_count=_count_subquery(
                    Post.objects.filter(author=OuterRef('user_id')), 'author'
                ),
                follower_count=_count_subquery(
                    Follow.objects.filter(following=OuterRef('user_id')), 'following'
                ),
                following_count=_count_subquery(
                    Follow.objects.filter(follower=OuterRef('user_id')), 'follower'
                ),
                is_following=Exists(
                    Follow.objects.filter(
                        follower_id=viewer.pk if viewer else None,
                        following=OuterRef('user_id'),
                    )
                ),
            )
        )


class Profile(models.Model):
    """Extra user fields kept out of auth.User.

    Django's built-in User stays the identity record, and ``user.username`` is
    also the public @handle -- one unique, already-indexed source of truth for
    login, profile URLs, and mentions.
    """

    objects = ProfileQuerySet.as_manager()

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile',
    )
    display_name = models.CharField(max_length=50, blank=True)
    bio = models.CharField(max_length=160, blank=True)
    avatar = models.ImageField(upload_to='avatars/%Y/%m/', blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'@{self.user.username}'


class Follow(models.Model):
    follower = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='following',
    )
    following = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='followers',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            # Enforced by the database, not just the serializer: a retried or
            # concurrent follow request can't create a duplicate row.
            models.UniqueConstraint(
                fields=['follower', 'following'],
                name='unique_follow_pair',
            ),
            models.CheckConstraint(
                condition=~models.Q(follower=models.F('following')),
                name='no_self_follow',
            ),
        ]
        indexes = [
            models.Index(fields=['follower', 'following'], name='follow_pair_idx'),
        ]

    def __str__(self):
        return f'@{self.follower.username} -> @{self.following.username}'


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_profile_for_new_user(sender, instance, created, **kwargs):
    """Guarantee every User has a Profile.

    A signal rather than explicit creation in the register serializer, because
    users also arrive via createsuperuser and the admin. The tradeoff is that
    the behaviour is implicit -- nothing in the register flow shows the Profile
    being made -- but the invariant holds for every code path.
    """
    if created:
        Profile.objects.get_or_create(user=instance)
