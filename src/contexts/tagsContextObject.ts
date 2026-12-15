import { createContext } from 'react'
import { Tag } from '@/types'

export interface TagsContextValue {
  tags: Tag[]
  deletedTagIds: ReadonlySet<string>
  loading: boolean
  hasLoaded: boolean
  error: string | null
  createTag: (name: string, color: string) => Promise<{ data: Tag | null; error: unknown }>
  updateTag: (id: string, updates: Partial<Tag>) => Promise<{ data: Tag | null; error: unknown }>
  deleteTag: (id: string) => Promise<{ error: unknown }>
  addTagToTask: (taskId: string, tagId: string) => Promise<{ error: unknown }>
  removeTagFromTask: (taskId: string, tagId: string) => Promise<{ error: unknown }>
  getTaskTags: (taskId: string) => Promise<{ data: Tag[] | null; error: unknown }>
  refetch: () => Promise<void>
}

export const TagsContext = createContext<TagsContextValue | undefined>(undefined)
