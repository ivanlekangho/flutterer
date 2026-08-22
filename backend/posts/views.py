from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Follow
from config.pagination import AscendingCursorPagination
from config.permissions import IsAuthorOrReadOnly

from .models import Comment, Like, Post
from .serializers import CommentSerializer, PostSerializer

User = get_user_model()


class PostListCreateView(generics.ListCreateAPIView):
    """GET the global feed (every post, newest first) / POST a new post."""

    serializer_class = PostSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        return Post.objects.for_viewer(self.request.user)

    def get_throttles(self):
        # Only rate-limit writes; reading the feed happens constantly.
        self.throttle_scope = 'write' if self.request.method == 'POST' else None
        return super().get_throttles()


class TimelineView(generics.ListAPIView):
    """GET posts from the people you follow, plus your own.

    Including your own posts is deliberate: a new user who follows nobody would
    otherwise land on a permanently empty timeline and assume the app is broken.
    """

    serializer_class = PostSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        followed = Follow.objects.filter(follower=self.request.user).values('following_id')
        return Post.objects.for_viewer(self.request.user).filter(
            Q(author_id__in=followed) | Q(author=self.request.user)
        )


class UserPostsView(generics.ListAPIView):
    """GET a single user's posts."""

    serializer_class = PostSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        author = get_object_or_404(User, username=self.kwargs['username'])
        return Post.objects.for_viewer(self.request.user).filter(author=author)


class PostDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PostSerializer
    permission_classes = (IsAuthenticated, IsAuthorOrReadOnly)
    http_method_names = ('get', 'patch', 'delete', 'head', 'options')

    def get_queryset(self):
        return Post.objects.for_viewer(self.request.user)


class PostLikeView(APIView):
    """POST to like, DELETE to unlike. Returns the fresh count either way."""

    permission_classes = (IsAuthenticated,)
    throttle_scope = 'write'

    def post(self, request, pk):
        post = get_object_or_404(Post, pk=pk)
        try:
            _, created = Like.objects.get_or_create(post=post, user=request.user)
        except IntegrityError:
            created = False
        return Response(
            {'liked': True, 'like_count': post.likes.count()},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        post = get_object_or_404(Post, pk=pk)
        Like.objects.filter(post=post, user=request.user).delete()
        return Response(
            {'liked': False, 'like_count': post.likes.count()},
            status=status.HTTP_200_OK,
        )


class CommentListCreateView(generics.ListCreateAPIView):
    serializer_class = CommentSerializer
    permission_classes = (IsAuthenticated,)
    # Comments read oldest-first, unlike the feed.
    pagination_class = AscendingCursorPagination

    def get_queryset(self):
        post = get_object_or_404(Post, pk=self.kwargs['pk'])
        return Comment.objects.filter(post=post).select_related(
            'author', 'author__profile'
        )

    def perform_create(self, serializer):
        post = get_object_or_404(Post, pk=self.kwargs['pk'])
        serializer.save(author=self.request.user, post=post)

    def get_throttles(self):
        self.throttle_scope = 'write' if self.request.method == 'POST' else None
        return super().get_throttles()


class CommentDetailView(generics.DestroyAPIView):
    """DELETE your own comment. Editing comments is intentionally unsupported."""

    serializer_class = CommentSerializer
    permission_classes = (IsAuthenticated, IsAuthorOrReadOnly)
    queryset = Comment.objects.all()
