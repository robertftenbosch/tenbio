import { useEffect, useRef, useState } from 'react'
import { getKeggGeneSequence } from '../../api/external'
import { useToast } from '../ui/Toast'
import { PredictionPane } from './PredictionPane'
import { StructureCompare, CompareTarget } from './StructureCompare'

export interface GalleryGene {
  id: string
  name: string
}

interface Props {
  genes: GalleryGene[]
}

/**
 * Predict and view every enzyme of a chosen design as a grid — "so this is
 * what my construct looks like" for the whole pathway, not one gene at a time.
 * Each card predicts lazily to avoid firing many GPU jobs at once.
 */
export function PathwayStructureGallery({ genes }: Props) {
  const [startAll, setStartAll] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sequences, setSequences] = useState<Record<string, CompareTarget>>({})
  const [comparing, setComparing] = useState(false)

  const toggleCompare = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else if (next.size < 2) next.add(id)
      return next
    })
  }

  const selectedIds = [...selected]
  const compareLeft = selectedIds[0] ? sequences[selectedIds[0]] ?? null : null
  const compareRight = selectedIds[1] ? sequences[selectedIds[1]] ?? null : null
  const canCompare = !!compareLeft && !!compareRight

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => setStartAll(true)}
          className="px-4 py-2 rounded-lg bg-bio-green-700 text-white font-medium hover:bg-bio-green-800 transition"
        >
          Voorspel alle eiwitten ({genes.length})
        </button>
        <button
          onClick={() => setComparing(true)}
          disabled={!canCompare}
          className="px-4 py-2 rounded-lg border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 font-medium hover:bg-gray-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
          title={canCompare ? 'Vergelijk de 2 geselecteerde eiwitten' : 'Selecteer 2 voorspelde eiwitten'}
        >
          Vergelijk ({selected.size}/2)
        </button>
        <span className="text-xs text-gray-500 dark:text-slate-400">
          Vink 2 kaarten aan om ze naast elkaar te vergelijken.
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {genes.map((gene) => (
          <GeneStructureCard
            key={gene.id}
            gene={gene}
            start={startAll}
            selected={selected.has(gene.id)}
            onToggleCompare={() => toggleCompare(gene.id)}
            onSequenceReady={(seq) =>
              setSequences((prev) => ({ ...prev, [gene.id]: { sequence: seq, name: gene.name } }))
            }
          />
        ))}
      </div>

      <StructureCompare
        open={comparing}
        onClose={() => setComparing(false)}
        left={compareLeft}
        right={compareRight}
      />
    </div>
  )
}

function GeneStructureCard({
  gene,
  start,
  selected,
  onToggleCompare,
  onSequenceReady,
}: {
  gene: GalleryGene
  start: boolean
  selected: boolean
  onToggleCompare: () => void
  onSequenceReady: (seq: string) => void
}) {
  const { notify } = useToast()
  const [sequence, setSequence] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  const begin = async () => {
    if (started.current) return
    started.current = true
    setFetching(true)
    setError(null)
    try {
      const seq = await getKeggGeneSequence(gene.id, 'aaseq')
      if (!seq) {
        const msg = `Geen eiwitsequentie voor ${gene.name}.`
        setError(msg)
        notify(msg, 'error')
        started.current = false
        return
      }
      setSequence(seq)
      onSequenceReady(seq)
    } catch {
      const msg = `Ophalen van sequentie voor ${gene.name} mislukte.`
      setError(msg)
      notify(msg, 'error')
      started.current = false
    } finally {
      setFetching(false)
    }
  }

  useEffect(() => {
    if (start && !started.current) begin()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start])

  return (
    <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <div className="font-medium text-gray-900 dark:text-slate-100 truncate">{gene.name}</div>
          <div className="text-xs font-mono text-bio-green-700 dark:text-bio-green-400 truncate">{gene.id}</div>
        </div>
        <label
          className={`ml-auto shrink-0 flex items-center gap-1.5 text-xs cursor-pointer ${
            sequence ? 'text-gray-600 dark:text-slate-300' : 'text-gray-300 dark:text-slate-600 cursor-not-allowed'
          }`}
          title={sequence ? 'Selecteer om te vergelijken' : 'Beschikbaar zodra de structuur geladen is'}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleCompare}
            disabled={!sequence}
            className="w-4 h-4"
          />
          vergelijk
        </label>
      </div>

      {error && (
        <div className="text-xs text-red-600 dark:text-red-400">{error}</div>
      )}

      {!sequence && !fetching && (
        <button
          onClick={begin}
          className="w-full py-2 rounded-lg border border-bio-green-300 dark:border-bio-green-700 text-bio-green-700 dark:text-bio-green-400 text-sm font-medium hover:bg-bio-green-50 dark:hover:bg-bio-green-900/30 transition"
        >
          Voorspel 3D
        </button>
      )}

      {fetching && (
        <div className="text-xs text-gray-500 dark:text-slate-400 flex items-center gap-2">
          <span className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-gray-300 border-t-bio-green-600" />
          Sequentie ophalen uit KEGG…
        </div>
      )}

      {sequence && (
        <PredictionPane sequence={sequence} name={gene.name} height={260} showSequence={false} compact />
      )}
    </div>
  )
}
