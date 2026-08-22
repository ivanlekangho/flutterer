from django.urls import reverse
from rest_framework import status

from accounts.models import Follow
from accounts.tests import ApiTestCase

from .models import Comment, Like, Post


class PostCrudTests(ApiTestCase):
    def test_create_read_update_delete(self):
        mira = self.make_user('mira')
        self.auth(mira)

        response = self.client.post(
            reverse('post-list'), {'body': 'first flutter'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['author']['username'], 'mira')
        self.assertEqual(response.data['like_count'], 0)
        self.assertIsNone(response.data['edited_at'])
        post_id = response.data['id']

        detail = reverse('post-detail', kwargs={'pk': post_id})
        response = self.client.get(detail)
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        response = self.client.patch(detail, {'body': 'edited'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['body'], 'edited')
        self.assertIsNotNone(response.data['edited_at'])

        response = self.client.delete(detail)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(Post.objects.count(), 0)

    def test_body_length_and_blank_rejected(self):
        self.auth(self.make_user('mira'))
        for body in ['x' * 501, '', '   ']:
            response = self.client.post(
                reverse('post-list'), {'body': body}, format='json'
            )
            self.assertEqual(
                response.status_code, status.HTTP_400_BAD_REQUEST, msg=repr(body)
            )

    def test_cannot_edit_or_delete_another_users_post(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        post = Post.objects.create(author=theo, body='theo post')
        self.auth(mira)

        detail = reverse('post-detail', kwargs={'pk': post.pk})
        self.assertEqual(
            self.client.patch(detail, {'body': 'hijacked'}, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(detail).status_code, status.HTTP_403_FORBIDDEN
        )
        post.refresh_from_db()
        self.assertEqual(post.body, 'theo post')

    def test_put_is_not_allowed(self):
        mira = self.make_user('mira')
        post = Post.objects.create(author=mira, body='hi')
        self.auth(mira)
        response = self.client.put(
            reverse('post-detail', kwargs={'pk': post.pk}),
            {'body': 'replaced'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)


class LikeTests(ApiTestCase):
    def test_like_and_unlike(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        post = Post.objects.create(author=theo, body='like me')
        self.auth(mira)
        url = reverse('post-like', kwargs={'pk': post.pk})

        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['like_count'], 1)

        # Second like is a no-op, not a duplicate row or a toggle-off.
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(Like.objects.count(), 1)

        response = self.client.delete(url)
        self.assertEqual(response.data['like_count'], 0)
        self.assertEqual(Like.objects.count(), 0)

    def test_is_liked_is_per_viewer(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        post = Post.objects.create(author=theo, body='hello')
        Like.objects.create(post=post, user=mira)

        self.auth(mira)
        response = self.client.get(reverse('post-list'))
        self.assertTrue(response.data['results'][0]['is_liked'])

        self.client.credentials()
        self.auth(theo)
        response = self.client.get(reverse('post-list'))
        self.assertFalse(response.data['results'][0]['is_liked'])
        self.assertEqual(response.data['results'][0]['like_count'], 1)


class CommentTests(ApiTestCase):
    def test_list_create_delete(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        post = Post.objects.create(author=theo, body='discuss')
        self.auth(mira)

        url = reverse('post-comments', kwargs={'pk': post.pk})
        response = self.client.post(url, {'body': 'nice one'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        comment_id = response.data['id']

        response = self.client.get(url)
        self.assertEqual(len(response.data['results']), 1)
        self.assertEqual(response.data['results'][0]['author']['username'], 'mira')

        # The comment count on the post reflects the new comment.
        response = self.client.get(reverse('post-detail', kwargs={'pk': post.pk}))
        self.assertEqual(response.data['comment_count'], 1)

        response = self.client.delete(
            reverse('comment-detail', kwargs={'pk': comment_id})
        )
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(Comment.objects.count(), 0)

    def test_cannot_delete_another_users_comment(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        post = Post.objects.create(author=theo, body='discuss')
        comment = Comment.objects.create(post=post, author=theo, body='mine')
        self.auth(mira)
        response = self.client.delete(
            reverse('comment-detail', kwargs={'pk': comment.pk})
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_comment_on_missing_post_returns_404(self):
        self.auth(self.make_user('mira'))
        response = self.client.post(
            reverse('post-comments', kwargs={'pk': 9999}),
            {'body': 'hello'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class FeedTests(ApiTestCase):
    def test_global_feed_is_newest_first_and_includes_everyone(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        Post.objects.create(author=mira, body='older')
        Post.objects.create(author=theo, body='newer')
        self.auth(mira)

        response = self.client.get(reverse('post-list'))
        bodies = [row['body'] for row in response.data['results']]
        self.assertEqual(bodies, ['newer', 'older'])

    def test_timeline_shows_followed_users_and_self_only(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        stranger = self.make_user('stranger')
        Follow.objects.create(follower=mira, following=theo)

        Post.objects.create(author=mira, body='mine')
        Post.objects.create(author=theo, body='followed')
        Post.objects.create(author=stranger, body='unfollowed')

        self.auth(mira)
        response = self.client.get(reverse('timeline'))
        bodies = {row['body'] for row in response.data['results']}
        self.assertEqual(bodies, {'mine', 'followed'})

    def test_user_posts_route_is_scoped_to_that_author(self):
        mira = self.make_user('mira')
        theo = self.make_user('theo')
        Post.objects.create(author=mira, body='mine')
        Post.objects.create(author=theo, body='theirs')
        self.auth(mira)

        response = self.client.get(
            reverse('user-posts', kwargs={'username': 'theo'})
        )
        bodies = [row['body'] for row in response.data['results']]
        self.assertEqual(bodies, ['theirs'])

    def test_cursor_pagination_walks_without_duplicates(self):
        mira = self.make_user('mira')
        for n in range(25):
            Post.objects.create(author=mira, body=f'post {n}')
        self.auth(mira)

        response = self.client.get(reverse('post-list'), {'page_size': 10})
        seen = [row['id'] for row in response.data['results']]
        self.assertEqual(len(seen), 10)

        while response.data['next']:
            response = self.client.get(response.data['next'])
            seen.extend(row['id'] for row in response.data['results'])

        self.assertEqual(len(seen), 25)
        self.assertEqual(len(set(seen)), 25)

    def test_feed_query_count_does_not_grow_with_post_count(self):
        """The N+1 guard.

        A naive feed issues author, profile, like-count, comment-count and
        is-liked lookups per post. If that regresses, this test fails loudly
        instead of the app just getting slower in production.
        """
        mira = self.make_user('mira')
        authors = [self.make_user(f'user{n}') for n in range(5)]
        for n, author in enumerate(authors):
            post = Post.objects.create(author=author, body=f'post {n}')
            Like.objects.create(post=post, user=mira)
            Comment.objects.create(post=post, author=mira, body='hi')
        self.auth(mira)

        with self.assertNumQueries(2):
            self.client.get(reverse('post-list'), {'page_size': 1})

        with self.assertNumQueries(2):
            self.client.get(reverse('post-list'), {'page_size': 20})

    def test_counts_are_not_inflated_by_join_fan_out(self):
        """Guards the specific bug that two Count() annotations would cause.

        With 3 likes and 4 comments on one post, joining both child tables in a
        single query yields 12 rows, so a naive Count reports 12 of each. The
        correlated subqueries must report 3 and 4.
        """
        mira = self.make_user('mira')
        post = Post.objects.create(author=mira, body='popular')
        for n in range(3):
            Like.objects.create(post=post, user=self.make_user(f'liker{n}'))
        for n in range(4):
            Comment.objects.create(
                post=post, author=self.make_user(f'commenter{n}'), body=f'c{n}'
            )
        self.auth(mira)

        row = self.client.get(reverse('post-list')).data['results'][0]
        self.assertEqual(row['like_count'], 3)
        self.assertEqual(row['comment_count'], 4)
