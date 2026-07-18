import { useState, useMemo } from 'react'
import { GeneRef, PathwayCandidatesResponse, ReactionStep } from '../../types/design'
import { Part } from '../../types/parts'
import { getKeggGeneSequence } from '../../api/external'
import { StructurePreviewModal } from '../StructurePredictor/StructurePreviewModal'
import { PathwayStructureGallery } from '../StructurePredictor/PathwayStructureGallery'

interface Props {
  result: PathwayCandidatesResponse
  /**
   * Called when the user picks a route. Receives synthetic Parts (one per
   * candidate gene from the selected reactions) that the parent can hand
   * off to the Pathway Designer canvas as importedParts.
   */
  onUseDesign: (parts: Part[]) => void
  /**
   * Called to preview a candidate gene's protein in the 3D Structure
   * Predictor. Receives the fetched amino-acid sequence and a name.
   */
  onPredictStructure?: (sequence: string, name?: string) => void
}

const DEPTH_COLORS: Record<number, string> = {
  0: 'border-bio-green-400 bg-bio-green-50',
  1: 'border-blue-400 bg-blue-50',
  2: 'border-purple-400 bg-purple-50',
  3: 'border-amber-400 bg-amber-50',
  4: 'border-pink-400 bg-pink-50',
}


function geneToPart(gene: GeneRef, host: string): Part {
  // Synthetic Part record. The Pathway Designer accepts importedParts
  // that match the Part shape; the sequence stays empty until the user
  // patches it via PUT /api/v1/parts/{id} or fetches from KEGG.
  const now = new Date().toISOString()
  return {
    id: `kegg-${gene.id}`,
    name: gene.name || gene.id,
    type: 'gene',
    description:
      [gene.definition, gene.ec_number ? `EC ${gene.ec_number}` : null]
        .filter(Boolean)
        .join(' — ') || null,
    sequence: '',
    organism: gene.organism || host,
    source: 'kegg',
    created_at: now,
    updated_at: null,
  }
}


function ReactionRow({
  step,
  selected,
  onToggle,
  onView3D,
  busyGene,
}: {
  step: ReactionStep
  selected: boolean
  onToggle: () => void
  onView3D?: (gene: GeneRef) => void
  busyGene: string | null
}) {
  const depthClass = DEPTH_COLORS[step.depth] ?? DEPTH_COLORS[0]
  const hasGenes = step.candidate_genes.length > 0
  return (
    <div
      className={`border rounded-lg p-4 transition ${depthClass} ${
        selected ? 'ring-2 ring-bio-green-500' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-medium text-gray-500">
              depth {step.depth}
            </span>
            <a
              href={`https://www.kegg.jp/entry/${step.reaction_id.replace(
                'rn:',
                ''
              )}`}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-mono text-bio-green-700 hover:underline"
            >
              {step.reaction_id}
            </a>
            {step.reaction_name && (
              <span className="text-sm text-gray-700 truncate">
                {step.reaction_name}
              </span>
            )}
          </div>
          {step.equation && (
            <div className="text-xs text-gray-600 font-mono mb-2 break-all">
              {step.equation}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 mb-2">
            {step.ec_numbers.map((ec) => (
              <span
                key={ec}
                className="px-1.5 py-0.5 text-xs bg-white border border-gray-300 rounded text-gray-700"
              >
                EC {ec}
              </span>
            ))}
          </div>
          {hasGenes ? (
            <div className="space-y-1">
              {step.candidate_genes.map((gene) => (
                <div
                  key={gene.id}
                  className="text-xs flex items-center gap-2"
                >
                  <span className="font-mono text-bio-green-700">
                    {gene.id}
                  </span>
                  <span className="font-medium text-gray-900">
                    {gene.name}
                  </span>
                  {gene.definition && (
                    <span className="text-gray-600 truncate">
                      {gene.definition}
                    </span>
                  )}
                  {onView3D && (
                    <button
                      type="button"
                      onClick={() => onView3D(gene)}
                      disabled={busyGene === gene.id}
                      title="Voorspel en bekijk het eiwit in 3D"
                      className="ml-auto shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-bio-green-300 bg-white text-bio-green-700 hover:bg-bio-green-50 disabled:opacity-50 disabled:cursor-wait transition-colors"
                    >
                      {busyGene === gene.id ? (
                        <span className="inline-block w-3 h-3 rounded-full border border-bio-green-400 border-t-transparent animate-spin" />
                      ) : (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
                          <path d="M12 21v-9M12 12l8-4.5M12 12L4 7.5" />
                        </svg>
                      )}
                      3D
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-gray-500 italic">
              No host gene annotated for these EC numbers — would need to
              transplant from a different organism.
            </div>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-gray-700 shrink-0 cursor-pointer">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            disabled={!hasGenes}
            className="w-4 h-4"
          />
          select
        </label>
      </div>
    </div>
  )
}


export function PathwayResult({ result, onUseDesign, onPredictStructure }: Props) {
  const [busyGene, setBusyGene] = useState<string | null>(null)
  const [geneError, setGeneError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ sequence: string; name: string } | null>(null)
  const [showGallery, setShowGallery] = useState(false)

  const handleView3D = async (gene: GeneRef) => {
    setBusyGene(gene.id)
    setGeneError(null)
    try {
      const seq = await getKeggGeneSequence(gene.id, 'aaseq')
      if (!seq) {
        setGeneError(`Geen eiwitsequentie gevonden voor ${gene.name || gene.id} in KEGG.`)
        return
      }
      // Inline 3D preview instead of switching tabs (item 2).
      setPreview({ sequence: seq, name: gene.name || gene.id })
    } catch {
      setGeneError(`Ophalen van de sequentie voor ${gene.name || gene.id} mislukte.`)
    } finally {
      setBusyGene(null)
    }
  }

  const [selected, setSelected] = useState<Set<string>>(() => {
    // Default: pre-select all depth=0 reactions that have at least one gene.
    return new Set(
      result.reactions
        .filter((r) => r.depth === 0 && r.candidate_genes.length > 0)
        .map((r) => r.reaction_id)
    )
  })

  const toggle = (reactionId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(reactionId)) next.delete(reactionId)
      else next.add(reactionId)
      return next
    })
  }

  const groupedByDepth = useMemo(() => {
    const groups: Record<number, ReactionStep[]> = {}
    for (const r of result.reactions) {
      ;(groups[r.depth] ??= []).push(r)
    }
    return groups
  }, [result.reactions])

  const selectedGenes: { gene: GeneRef; host: string }[] = useMemo(() => {
    const genes: { gene: GeneRef; host: string }[] = []
    const seen = new Set<string>()
    for (const r of result.reactions) {
      if (!selected.has(r.reaction_id)) continue
      for (const g of r.candidate_genes) {
        if (seen.has(g.id)) continue
        seen.add(g.id)
        genes.push({ gene: g, host: result.host })
      }
    }
    return genes
  }, [result, selected])

  const handleUseDesign = () => {
    const parts = selectedGenes.map(({ gene, host }) => geneToPart(gene, host))
    onUseDesign(parts)
  }

  if (result.reactions.length === 0) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
        <div className="text-amber-800 font-medium mb-1">
          No KEGG reactions found within the search bounds.
        </div>
        {result.notes.length > 0 && (
          <ul className="text-sm text-amber-900 list-disc list-inside space-y-1 mt-2">
            {result.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-gray-500 mb-1">
            Candidate pathway
          </div>
          <h3 className="text-lg font-semibold text-gray-900">
            Producing {result.target.name || result.target.id} in {result.host}
          </h3>
          <div className="text-sm text-gray-600">
            {result.reactions.length} reaction
            {result.reactions.length === 1 ? '' : 's'} · BFS depth{' '}
            {result.max_depth_used}
          </div>
        </div>
        <button
          type="button"
          onClick={handleUseDesign}
          disabled={selectedGenes.length === 0}
          className="px-4 py-2 bg-bio-green-700 text-white rounded-lg font-medium hover:bg-bio-green-800 disabled:bg-gray-300 disabled:cursor-not-allowed transition"
        >
          Use this design ({selectedGenes.length}{' '}
          gene{selectedGenes.length === 1 ? '' : 's'})
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setShowGallery((s) => !s)}
          disabled={selectedGenes.length === 0}
          className="px-4 py-2 rounded-lg border border-bio-green-300 text-bio-green-700 font-medium hover:bg-bio-green-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          {showGallery ? 'Verberg 3D-galerij' : `Bekijk alle eiwitten in 3D (${selectedGenes.length})`}
        </button>
        <span className="text-xs text-gray-500">
          Of klik op <span className="font-medium text-bio-green-700">3D</span> naast een enkel gen
          voor een directe preview.
        </span>
      </div>

      {showGallery && selectedGenes.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-gray-50/60 dark:bg-slate-900/40 p-4">
          <PathwayStructureGallery
            genes={selectedGenes.map(({ gene }) => ({ id: gene.id, name: gene.name || gene.id }))}
          />
        </div>
      )}

      {geneError && (
        <div className="bg-red-50 border border-red-200 rounded p-3 text-xs text-red-700">
          {geneError}
        </div>
      )}

      {result.notes.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-900">
          <div className="font-medium mb-1">Search notes</div>
          <ul className="list-disc list-inside space-y-0.5">
            {result.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      {Object.entries(groupedByDepth)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([depth, steps]) => (
          <div key={depth}>
            <div className="text-xs font-medium text-gray-600 mb-2">
              Depth {depth}{' '}
              {Number(depth) === 0 ? '— direct producers of target' : ''}
            </div>
            <div className="space-y-2">
              {steps.map((step) => (
                <ReactionRow
                  key={step.reaction_id}
                  step={step}
                  selected={selected.has(step.reaction_id)}
                  onToggle={() => toggle(step.reaction_id)}
                  onView3D={handleView3D}
                  busyGene={busyGene}
                />
              ))}
            </div>
          </div>
        ))}

      <StructurePreviewModal
        open={!!preview}
        onClose={() => setPreview(null)}
        sequence={preview?.sequence ?? ''}
        name={preview?.name ?? ''}
        onOpenFull={onPredictStructure ? (seq, nm) => onPredictStructure(seq, nm) : undefined}
      />
    </div>
  )
}
