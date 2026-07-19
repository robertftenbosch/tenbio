import { FeedDefaults, FeedRequest, FeedResponse } from '../types/feed'

const API_BASE = '/api/v1/feed'

export async function getFeedDefaults(): Promise<FeedDefaults> {
  const response = await fetch(`${API_BASE}/defaults`)
  if (!response.ok) throw new Error('Kon standaard-onderwerpen niet laden.')
  return response.json()
}

export async function buildFeed(request: FeedRequest): Promise<FeedResponse> {
  const response = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({ detail: 'Feed-service fout' }))
    throw new Error(data.detail || 'Kon de feed niet ophalen.')
  }
  return response.json()
}
