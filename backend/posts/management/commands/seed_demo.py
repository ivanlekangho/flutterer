"""Populate the local database with believable demo content.

Frontend work needs a feed that already has posts, likes, comments and follow
relationships, so the UI can be built against realistic data instead of an
empty state. Idempotent: safe to run repeatedly.
"""

import random

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from accounts.models import Follow
from posts.models import Comment, Like, Post

User = get_user_model()

DEMO_PASSWORD = 'flutterer-demo-42'

PEOPLE = [
    ('mira', 'Mira', 'building small things on purpose'),
    ('theo', 'Theo', 'coffee, compilers, long walks'),
    ('juno', 'Juno', 'reading the docs so you do not have to'),
    ('wren', 'Wren', 'plants and pull requests'),
    ('sage', 'Sage', 'mostly lurking'),
]

BODIES = [
    'shipped the timeline toggle. took four tries.',
    'the bug was a trailing slash. it is always a trailing slash.',
    'spent an hour picking a pink. worth it.',
    'cursor pagination finally clicked for me today.',
    'reminder that the database is allowed to enforce your rules too.',
    'wrote a test that fails loudly instead of getting slowly slower.',
    'my n+1 query problem was really an n+5 query problem.',
    'deploying on a friday, purely for the character development.',
    'good morning to everyone except my own migration history.',
    'turns out you can just read the source.',
    'refactored something nobody will notice. deeply satisfying.',
    'the feed is real now. it has other people in it.',
    'named a variable correctly on the first try. peaked.',
    'the migration ran clean and i do not trust it.',
    'today i learned my index was on the wrong column.',
    'every timezone bug is the same bug wearing a hat.',
    'wrote documentation. for myself. in three months.',
    'the api returned exactly what i asked for, which was the problem.',
    'nothing humbles you like reading code you wrote in march.',
    'finally understand what select_related actually does.',
    'shipped it. told no one. perfect launch.',
    'my css works and i am afraid to touch it.',
    'the error message was right and i was wrong.',
    'two tabs open: the docs, and the same docs from 2019.',
]

COMMENTS = [
    'this is very real',
    'congrats!',
    'how long did that take?',
    'stealing this approach',
    'ha, felt this one',
    'please write that up',
]


class Command(BaseCommand):
    help = 'Create demo users, posts, likes, comments and follows.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--posts', type=int, default=24, help='Total posts to create.'
        )

    @transaction.atomic
    def handle(self, *args, **options):
        # Seeded RNG so repeat runs produce the same fixture rather than drifting.
        rng = random.Random(20260822)

        users = []
        for username, display_name, bio in PEOPLE:
            user, created = User.objects.get_or_create(username=username)
            if created:
                user.set_password(DEMO_PASSWORD)
                user.save(update_fields=['password'])
            profile = user.profile
            profile.display_name = display_name
            profile.bio = bio
            profile.save(update_fields=['display_name', 'bio'])
            users.append(user)

        follow_count = 0
        for follower in users:
            for following in rng.sample(users, k=3):
                if follower.pk == following.pk:
                    continue
                _, created = Follow.objects.get_or_create(
                    follower=follower, following=following
                )
                follow_count += int(created)

        existing = Post.objects.count()
        wanted = options['posts']
        created_posts = []
        for n in range(max(0, wanted - existing)):
            post = Post.objects.create(
                author=rng.choice(users),
                body=BODIES[n % len(BODIES)],
            )
            created_posts.append(post)

        like_count = comment_count = 0
        for post in created_posts:
            for user in rng.sample(users, k=rng.randint(0, len(users))):
                _, created = Like.objects.get_or_create(post=post, user=user)
                like_count += int(created)
            for _ in range(rng.randint(0, 3)):
                Comment.objects.create(
                    post=post,
                    author=rng.choice(users),
                    body=rng.choice(COMMENTS),
                )
                comment_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded {len(users)} users, {len(created_posts)} posts, '
                f'{like_count} likes, {comment_count} comments, '
                f'{follow_count} follows.\n'
                f'Log in as any of: {", ".join(u.username for u in users)} '
                f'(password: {DEMO_PASSWORD})'
            )
        )
