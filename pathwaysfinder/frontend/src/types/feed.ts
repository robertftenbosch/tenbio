// Mirror of pathwaysfinder/api/app/schemas/feed.py.

export type SourceId = 'pubmed' | 'preprints' | 'arxiv' | 'rss'

export interface FeedItem {
  id: string
  source: string
  source_type: 'paper' | 'preprint' | 'news'
  title: string
  authors: string[]
  summary: string | null
  url: string | null
  published: string | null
  topic: string | null
}

export interface FeedCluster {
  theme: string
  whats_new: string
  items: FeedItem[]
}

export interface FeedRequest {
  topics: string[]
  sources: SourceId[]
  days: number
  limit_per_source?: number
  summarize: boolean
}

export interface FeedResponse {
  generated_at: string
  total: number
  llm_used: boolean
  clusters: FeedCluster[]
  items: FeedItem[]
  notes: string[]
}

export interface FeedDefaults {
  topics: string[]
  sources: SourceId[]
}
