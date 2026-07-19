import { useEffect, useMemo, useState } from 'react'
import { buildFeed, getFeedDefaults } from '../../api/feed'
import { FeedCluster, FeedItem, FeedResponse, SourceId } from '../../types/feed'
import { Skeleton } from '../ui/Skeleton'
import { useToast } from '../ui/Toast'

const SOURCES: { id: SourceId; label: string }[] = [
  { id: 'pubmed', label: 'PubMed' },
  { id: 'preprints', label: 'Preprints (bioRxiv/medRxiv)' },
  { id: 'arxiv', label: 'arXiv q-bio' },
  { id: 'rss', label: 'Wetenschapsnieuws' },
]

const DAY_OPTIONS = [7, 14, 30, 90]

const LS_TOPICS = 'radar.topics'
const LS_SOURCES = 'radar.sources'

function loadTopics(): string[] | null {
  try {
    const raw = localStorage.getItem(LS_TOPICS)
    return raw ? (JSON.parse(raw) as string[]) : null
  } catch {
    return null
  }
}

function loadSources(): SourceId[] | null {
  try {
    const raw = localStorage.getItem(LS_SOURCES)
    return raw ? (JSON.parse(raw) as SourceId[]) : null
  } catch {
    return null
  }
}

export function ScienceRadar() {
  const { notify } = useToast()
  const [topics, setTopics] = useState<string[]>(() => loadTopics() ?? [])
  const [newTopic, setNewTopic] = useState('')
  const [sources, setSources] = useState<SourceId[]>(
    () => loadSources() ?? ['pubmed', 'preprints', 'arxiv', 'rss']
  )
  const [days, setDays] = useState(14)
  const [summarize, setSummarize] = useState(true)

  const [loading, setLoading] = useState(false)
  const [response, setResponse] = useState<FeedResponse | null>(null)

  // Seed topics from backend defaults on first run (nothing persisted yet).
  useEffect(() => {
    if (topics.length === 0) {
      getFeedDefaults()
        .then((d) => setTopics(d.topics))
        .catch(() => notify('Kon standaard-onderwerpen niet laden.', 'error'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist choices.
  useEffect(() => {
    if (topics.length) localStorage.setItem(LS_TOPICS, JSON.stringify(topics))
  }, [topics])
  useEffect(() => {
    localStorage.setItem(LS_SOURCES, JSON.stringify(sources))
  }, [sources])

  const addTopic = () => {
    const t = newTopic.trim()
    if (!t) return
    if (!topics.some((x) => x.toLowerCase() === t.toLowerCase())) setTopics([...topics, t])
    setNewTopic('')
  }
  const removeTopic = (t: string) => setTopics(topics.filter((x) => x !== t))
  const resetTopics = () => {
    getFeedDefaults().then((d) => setTopics(d.topics)).catch(() => {})
  }
  const toggleSource = (id: SourceId) =>
    setSources((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]))

  const refresh = async () => {
    if (topics.length === 0) {
      notify('Voeg minstens één onderwerp toe.', 'error')
      return
    }
    if (sources.length === 0) {
      notify('Selecteer minstens één bron.', 'error')
      return
    }
    setLoading(true)
    try {
      const res = await buildFeed({ topics, sources, days, summarize })
      setResponse(res)
      if (summarize && !res.llm_used) {
        notify('LLM-clustering niet beschikbaar — platte lijst getoond.', 'info')
      }
      if (res.total === 0) notify('Geen recente items gevonden.', 'info')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Ophalen mislukte.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const generatedLabel = useMemo(() => {
    if (!response?.generated_at) return null
    try {
      return new Date(response.generated_at).toLocaleString()
    } catch {
      return response.generated_at
    }
  }, [response])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-slate-100 mb-2">Science Radar</h2>
        <p className="text-gray-600 dark:text-slate-300 max-w-3xl">
          Verzamelt actueel onderzoek en nieuws over jouw onderwerpen uit PubMed, preprints
          (bioRxiv/medRxiv), arXiv q-bio en wetenschapsnieuws. Gemma vat samen en clustert per thema.
        </p>
      </div>

      {/* Controls */}
      <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg shadow-sm p-6 space-y-5">
        {/* Topics */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-gray-700 dark:text-slate-200">Onderwerpen</label>
            <button onClick={resetTopics} className="text-xs text-gray-500 dark:text-slate-400 hover:underline">
              Herstel Tenbio-standaard
            </button>
          </div>
          <div className="flex flex-wrap gap-2 mb-2">
            {topics.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-bio-green-50 dark:bg-bio-green-900/30 text-bio-green-800 dark:text-bio-green-300 text-xs font-medium border border-bio-green-200 dark:border-bio-green-800"
              >
                {t}
                <button
                  onClick={() => removeTopic(t)}
                  className="w-4 h-4 rounded-full hover:bg-bio-green-200 dark:hover:bg-bio-green-800 flex items-center justify-center"
                  aria-label={`Verwijder ${t}`}
                >
                  ×
                </button>
              </span>
            ))}
            {topics.length === 0 && (
              <span className="text-xs text-gray-400">Nog geen onderwerpen — voeg er een toe.</span>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addTopic()}
              placeholder="Eigen zoekterm, bijv. 'CRISPR base editing'"
              className="flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg focus:ring-2 focus:ring-bio-green-500 focus:border-transparent"
            />
            <button
              onClick={addTopic}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-bio-green-600 text-white hover:bg-bio-green-700 transition"
            >
              Voeg toe
            </button>
          </div>
        </div>

        {/* Sources + window */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">Bronnen</label>
            <div className="flex flex-wrap gap-2">
              {SOURCES.map((s) => {
                const active = sources.includes(s.id)
                return (
                  <button
                    key={s.id}
                    onClick={() => toggleSource(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                      active
                        ? 'bg-bio-green-600 text-white border-bio-green-600'
                        : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-300 dark:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {s.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2">Periode</label>
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 dark:bg-slate-900 rounded-lg focus:ring-2 focus:ring-bio-green-500"
              >
                {DAY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    laatste {d} dagen
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-200 pb-2 select-none">
              <input
                type="checkbox"
                checked={summarize}
                onChange={(e) => setSummarize(e.target.checked)}
                className="w-4 h-4"
              />
              Samenvatten + clusteren (Gemma)
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={refresh}
            disabled={loading}
            className="px-5 py-2 bg-bio-green-700 text-white rounded-lg font-medium hover:bg-bio-green-800 disabled:opacity-50 transition"
          >
            {loading ? 'Bezig met verzamelen…' : 'Ververs radar'}
          </button>
          {generatedLabel && !loading && (
            <span className="text-xs text-gray-400">
              Laatst bijgewerkt: {generatedLabel} · {response?.total} items
            </span>
          )}
        </div>
      </div>

      {/* Results */}
      {loading && <RadarSkeleton />}

      {!loading && response && (
        <div className="space-y-6">
          {response.notes.map((n, i) => (
            <div
              key={i}
              className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3 text-sm text-amber-900 dark:text-amber-200"
            >
              {n}
            </div>
          ))}

          {response.clusters.length > 0
            ? response.clusters.map((c, i) => <ClusterBlock key={i} cluster={c} />)
            : response.items.map((it) => <ItemCard key={it.id} item={it} />)}
        </div>
      )}
    </div>
  )
}

function ClusterBlock({ cluster }: { cluster: FeedCluster }) {
  return (
    <div>
      <div className="mb-3">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-slate-100">{cluster.theme}</h3>
        {cluster.whats_new && (
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">{cluster.whats_new}</p>
        )}
      </div>
      <div className="space-y-2">
        {cluster.items.map((it) => (
          <ItemCard key={it.id} item={it} />
        ))}
      </div>
    </div>
  )
}

const TYPE_BADGE: Record<FeedItem['source_type'], string> = {
  paper: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  preprint: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  news: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
}

function ItemCard({ item }: { item: FeedItem }) {
  return (
    <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg p-4 hover:border-bio-green-300 dark:hover:border-bio-green-700 transition">
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${TYPE_BADGE[item.source_type]}`}>
          {item.source}
        </span>
        {item.published && (
          <span className="text-[11px] text-gray-400 dark:text-slate-500">{item.published}</span>
        )}
        {item.topic && (
          <span className="text-[11px] text-gray-400 dark:text-slate-500">· {item.topic}</span>
        )}
      </div>
      <a
        href={item.url ?? '#'}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-gray-900 dark:text-slate-100 hover:text-bio-green-700 dark:hover:text-bio-green-400 transition"
      >
        {item.title}
      </a>
      {item.authors.length > 0 && (
        <div className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 truncate">
          {item.authors.slice(0, 5).join(', ')}
          {item.authors.length > 5 ? ' e.a.' : ''}
        </div>
      )}
      {item.summary && (
        <p className="text-sm text-gray-600 dark:text-slate-300 mt-1.5 line-clamp-3">{item.summary}</p>
      )}
    </div>
  )
}

function RadarSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ))}
    </div>
  )
}
