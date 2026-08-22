"""Flutterer API routes.

    POST    /api/auth/register/                 create an account
    POST    /api/auth/login/                    access + refresh tokens
    POST    /api/auth/refresh/                  rotate the access token
    GET     /api/me/                            own profile
    PATCH   /api/me/                            edit display name, bio, avatar
    GET     /api/users/<username>/              public profile
    GET     /api/users/<username>/posts/        that user's posts
    POST    /api/users/<username>/follow/       follow
    DELETE  /api/users/<username>/follow/       unfollow
    GET     /api/posts/                         global feed
    POST    /api/posts/                         create a post
    GET     /api/posts/<pk>/                    post detail
    PATCH   /api/posts/<pk>/                    edit own post
    DELETE  /api/posts/<pk>/                    delete own post
    POST    /api/posts/<pk>/like/               like
    DELETE  /api/posts/<pk>/like/               unlike
    GET     /api/posts/<pk>/comments/           list comments
    POST    /api/posts/<pk>/comments/           add a comment
    DELETE  /api/comments/<pk>/                 delete own comment
    GET     /api/timeline/                      posts from people you follow
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path

from accounts import views as account_views
from posts import views as post_views

urlpatterns = [
    path('admin/', admin.site.urls),

    path('api/auth/register/', account_views.RegisterView.as_view(), name='register'),
    path('api/auth/login/', account_views.LoginView.as_view(), name='login'),
    path('api/auth/refresh/', account_views.RefreshView.as_view(), name='refresh'),

    path('api/me/', account_views.MeView.as_view(), name='me'),

    # The <str:username> converter excludes '/', so these cannot swallow the
    # routes above; 'me' is also blocked as a handle at registration.
    path(
        'api/users/<str:username>/',
        account_views.PublicProfileView.as_view(),
        name='public-profile',
    ),
    path(
        'api/users/<str:username>/posts/',
        post_views.UserPostsView.as_view(),
        name='user-posts',
    ),
    path(
        'api/users/<str:username>/follow/',
        account_views.FollowView.as_view(),
        name='follow',
    ),

    path('api/posts/', post_views.PostListCreateView.as_view(), name='post-list'),
    path('api/posts/<int:pk>/', post_views.PostDetailView.as_view(), name='post-detail'),
    path('api/posts/<int:pk>/like/', post_views.PostLikeView.as_view(), name='post-like'),
    path(
        'api/posts/<int:pk>/comments/',
        post_views.CommentListCreateView.as_view(),
        name='post-comments',
    ),

    path(
        'api/comments/<int:pk>/',
        post_views.CommentDetailView.as_view(),
        name='comment-detail',
    ),

    path('api/timeline/', post_views.TimelineView.as_view(), name='timeline'),
]

if settings.DEBUG:
    # Django serves uploaded media only in development. In production nginx
    # serves it, and after the S3 phase the files are not on the box at all.
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
