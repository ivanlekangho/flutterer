from rest_framework.pagination import CursorPagination


class FluttererCursorPagination(CursorPagination):
    """Cursor pagination for reverse-chronological lists.

    Ordering is by descending primary key rather than ``-created_at`` on purpose.
    DRF builds the cursor from a single ordering field, so a non-unique field
    (two posts sharing a timestamp) can drop or duplicate a row at a page
    boundary. The auto-increment PK is unique and monotonic, so for our
    insert-only feed it gives the same visual ordering with no ties.
    """

    ordering = '-id'
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 50


class AscendingCursorPagination(FluttererCursorPagination):
    """Oldest-first ordering, for comment threads."""

    ordering = 'id'
