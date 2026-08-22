from rest_framework import permissions


class IsAuthorOrReadOnly(permissions.BasePermission):
    """Anyone authenticated may read; only the author may modify or delete.

    Enforced in ``has_object_permission`` rather than by filtering the queryset,
    so editing someone else's post returns 403 (you asked for something you may
    not have) instead of 404 (it does not exist). The 404 variant is better at
    hiding what exists; here the content is public anyway, so the clearer
    status wins.
    """

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return obj.author_id == request.user.pk
