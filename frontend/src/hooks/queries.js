import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { api } from '../lib/api'

/* Query keys are namespaced so a like can invalidate or patch every list the
   post appears in -- global feed, timeline, and profile -- with one predicate. */
export const keys = {
  posts: ['posts'],
  feed: (mode) => ['posts', 'feed', mode],
  userPosts: (username) => ['posts', 'user', username],
  post: (id) => ['posts', 'detail', String(id)],
  comments: (id) => ['comments', String(id)],
  profile: (username) => ['profile', username],
  me: ['profile', 'me'],
}

/** DRF returns an absolute `next` URL, so we follow it verbatim. */
async function fetchPage(url, params) {
  const { data } = url ? await api.get(url) : await api.get(params.path, { params: params.query })
  return data
}

function infiniteFeedOptions(path, key) {
  return {
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage(pageParam, { path, query: {} }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
  }
}

export function useFeed(mode) {
  const path = mode === 'following' ? '/timeline/' : '/posts/'
  return useInfiniteQuery(infiniteFeedOptions(path, keys.feed(mode)))
}

export function useUserPosts(username) {
  return useInfiniteQuery({
    ...infiniteFeedOptions(`/users/${username}/posts/`, keys.userPosts(username)),
    enabled: Boolean(username),
  })
}

export function usePost(id) {
  return useQuery({
    queryKey: keys.post(id),
    queryFn: async () => (await api.get(`/posts/${id}/`)).data,
    enabled: Boolean(id),
  })
}

export function useComments(postId) {
  return useInfiniteQuery({
    queryKey: keys.comments(postId),
    queryFn: ({ pageParam }) =>
      fetchPage(pageParam, { path: `/posts/${postId}/comments/`, query: {} }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled: Boolean(postId),
  })
}

export function useProfile(username) {
  return useQuery({
    queryKey: keys.profile(username),
    queryFn: async () => (await api.get(`/users/${username}/`)).data,
    enabled: Boolean(username),
  })
}

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => (await api.get('/me/')).data,
  })
}

export function useCreatePost() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ body, image }) => {
      // Only reach for FormData when there is a file; JSON keeps the common
      // text-only path simple and readable in the network tab.
      if (image) {
        const form = new FormData()
        form.append('body', body)
        form.append('image', image)
        return (await api.post('/posts/', form)).data
      }
      return (await api.post('/posts/', { body })).data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.posts })
      queryClient.invalidateQueries({ queryKey: keys.me })
    },
  })
}

export function useUpdatePost() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, body }) => (await api.patch(`/posts/${id}/`, { body })).data,
    onSuccess: (updated) => {
      queryClient.setQueryData(keys.post(updated.id), updated)
      queryClient.invalidateQueries({ queryKey: keys.posts })
    },
  })
}

export function useDeletePost() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id) => {
      await api.delete(`/posts/${id}/`)
      return id
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.posts })
      queryClient.invalidateQueries({ queryKey: keys.me })
    },
  })
}

/** Apply `updater` to one post wherever it is cached: any list page, or detail. */
function patchPostEverywhere(queryClient, postId, updater) {
  queryClient.setQueriesData({ queryKey: keys.posts }, (old) => {
    if (!old) return old
    if (old.pages) {
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          results: page.results.map((post) => (post.id === postId ? updater(post) : post)),
        })),
      }
    }
    return old.id === postId ? updater(old) : old
  })
}

export function useToggleLike() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, isLiked }) => {
      const request = isLiked ? api.delete(`/posts/${id}/like/`) : api.post(`/posts/${id}/like/`)
      return (await request).data
    },
    // Optimistic: a heart that waits for a round trip feels broken.
    onMutate: async ({ id, isLiked }) => {
      await queryClient.cancelQueries({ queryKey: keys.posts })
      const snapshot = queryClient.getQueriesData({ queryKey: keys.posts })
      patchPostEverywhere(queryClient, id, (post) => ({
        ...post,
        is_liked: !isLiked,
        like_count: post.like_count + (isLiked ? -1 : 1),
      }))
      return { snapshot }
    },
    onError: (_error, _variables, context) => {
      // Roll every touched cache entry back to exactly what it was.
      context?.snapshot?.forEach(([key, data]) => queryClient.setQueryData(key, data))
    },
    onSuccess: (data, { id }) => {
      // Trust the server's count over our arithmetic -- it accounts for likes
      // from other users that arrived while we were optimistic.
      patchPostEverywhere(queryClient, id, (post) => ({
        ...post,
        is_liked: data.liked,
        like_count: data.like_count,
      }))
    },
  })
}

export function useCreateComment(postId) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body) => (await api.post(`/posts/${postId}/comments/`, { body })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.comments(postId) })
      patchPostEverywhere(queryClient, Number(postId), (post) => ({
        ...post,
        comment_count: post.comment_count + 1,
      }))
    },
  })
}

export function useDeleteComment(postId) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (commentId) => {
      await api.delete(`/comments/${commentId}/`)
      return commentId
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.comments(postId) })
      patchPostEverywhere(queryClient, Number(postId), (post) => ({
        ...post,
        comment_count: Math.max(0, post.comment_count - 1),
      }))
    },
  })
}

export function useToggleFollow(username) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (isFollowing) => {
      const request = isFollowing
        ? api.delete(`/users/${username}/follow/`)
        : api.post(`/users/${username}/follow/`)
      return (await request).data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: keys.profile(username) })
      // The timeline's contents depend on who you follow, so it must refetch.
      queryClient.invalidateQueries({ queryKey: keys.posts })
      queryClient.invalidateQueries({ queryKey: keys.me })
    },
  })
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ display_name, bio, avatar }) => {
      if (avatar) {
        const form = new FormData()
        form.append('display_name', display_name ?? '')
        form.append('bio', bio ?? '')
        form.append('avatar', avatar)
        return (await api.patch('/me/', form)).data
      }
      return (await api.patch('/me/', { display_name, bio })).data
    },
    onSuccess: (data) => {
      queryClient.setQueryData(keys.me, data)
      queryClient.invalidateQueries({ queryKey: keys.profile(data.username) })
      queryClient.invalidateQueries({ queryKey: keys.posts })
    },
  })
}
