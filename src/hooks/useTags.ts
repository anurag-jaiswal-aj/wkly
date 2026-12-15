import { useContext } from 'react'
import { TagsContext, TagsContextValue } from '@/contexts/tagsContextObject'

export function useTags(): TagsContextValue {
  const ctx = useContext(TagsContext)
  if (!ctx) {
    throw new Error('useTags must be used within a TagsProvider')
  }
  return ctx
}
