import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getStructureUrl } from '../../api/structure'

interface StructureViewerProps {
  jobId: string
  /** Optional label shown in the toolbar (e.g. the prediction name). */
  title?: string
  /** Viewer height in px when not fullscreen. Default 460. */
  height?: number
  /** Show the interactive amino-acid sequence strip below the viewer. */
  showSequence?: boolean
  /** Compact mode trims toolbar labels for small (gallery) tiles. */
  compact?: boolean
}

type Representation = 'cartoon' | 'surface' | 'stick' | 'sphere' | 'ballstick' | 'line'
type ColorMode = 'confidence' | 'spectrum' | 'chain' | 'secondary' | 'element'

interface StructureStats {
  atoms: number
  residues: number
  chains: number
}

interface ResidueInfo {
  chain: string
  resi: number
  resn: string
  code: string
  plddt: number | null
}

const AA3TO1: Record<string, string> = {
  ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E', GLY: 'G',
  HIS: 'H', ILE: 'I', LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F', PRO: 'P', SER: 'S',
  THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
}

const REPRESENTATIONS: { id: Representation; label: string }[] = [
  { id: 'cartoon', label: 'Cartoon' },
  { id: 'surface', label: 'Surface' },
  { id: 'stick', label: 'Stick' },
  { id: 'ballstick', label: 'Ball & Stick' },
  { id: 'sphere', label: 'Spheres' },
  { id: 'line', label: 'Wire' },
]

const COLOR_MODES: { id: ColorMode; label: string }[] = [
  { id: 'confidence', label: 'Confidence' },
  { id: 'spectrum', label: 'Rainbow (N→C)' },
  { id: 'chain', label: 'By chain' },
  { id: 'secondary', label: 'Structure' },
  { id: 'element', label: 'Element' },
]

const HIGHLIGHT = '#f43f5e'

/** How long to wait for the 3Dmol CDN global to appear before giving up. */
const DMOL_WAIT_MS = 6000

function get3Dmol(): any | null {
  return (window as any).$3Dmol ?? null
}

/** pLDDT ramp colour for the sequence strip (matches the 3D 'confidence' mode). */
function plddtColor(v: number | null): string {
  if (v == null) return '#cbd5e1'
  if (v >= 90) return '#0053D6'
  if (v >= 70) return '#65CBF3'
  if (v >= 50) return '#FFDB13'
  return '#FF7D45'
}

/** Resolve the colour part of a 3Dmol style for a given colour mode. */
function colorSpec(mode: ColorMode): Record<string, unknown> {
  switch (mode) {
    case 'confidence':
      return { colorscheme: { prop: 'b', gradient: 'rwb', min: 0, max: 100 } }
    case 'spectrum':
      return { color: 'spectrum' }
    case 'chain':
      return { colorscheme: 'chain' }
    case 'secondary':
      return { colorscheme: 'ssJmol' }
    case 'element':
      return {}
  }
}

export function StructureViewer({
  jobId,
  title,
  height = 460,
  showSequence = true,
  compact = false,
}: StructureViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<any>(null)

  const [representation, setRepresentation] = useState<Representation>('cartoon')
  const [colorMode, setColorMode] = useState<ColorMode>('confidence')
  const [spinning, setSpinning] = useState(false)
  const [darkBg, setDarkBg] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<StructureStats | null>(null)
  const [residues, setResidues] = useState<ResidueInfo[]>([])

  const representationRef = useRef(representation)
  const colorModeRef = useRef(colorMode)
  const darkBgRef = useRef(darkBg)
  representationRef.current = representation
  colorModeRef.current = colorMode
  darkBgRef.current = darkBg

  const applyStyle = useCallback((rep: Representation, mode: ColorMode) => {
    const viewer = viewerRef.current
    const $3Dmol = get3Dmol()
    if (!viewer || !$3Dmol) return

    viewer.removeAllSurfaces()
    viewer.setStyle({}, {})

    const c = colorSpec(mode)
    switch (rep) {
      case 'cartoon':
        viewer.setStyle({}, { cartoon: { ...c } })
        break
      case 'stick':
        viewer.setStyle({}, { stick: { radius: 0.15, ...c } })
        break
      case 'sphere':
        viewer.setStyle({}, { sphere: { scale: 0.32, ...c } })
        break
      case 'ballstick':
        viewer.setStyle({}, { stick: { radius: 0.13, ...c }, sphere: { scale: 0.28, ...c } })
        break
      case 'line':
        viewer.setStyle({}, { line: { ...c } })
        break
      case 'surface':
        viewer.setStyle({}, { cartoon: { ...c, opacity: 0.55 } })
        viewer.addSurface($3Dmol.SurfaceType.VDW, { opacity: 0.78, ...c }, {})
        break
    }
    viewer.render()
  }, [])

  const highlightResidue = useCallback((chain: string, resi: number) => {
    const viewer = viewerRef.current
    if (!viewer) return
    applyStyle(representationRef.current, colorModeRef.current)
    viewer.addStyle(
      { chain, resi },
      { stick: { radius: 0.3, color: HIGHLIGHT }, sphere: { scale: 0.45, color: HIGHLIGHT } }
    )
    viewer.render()
  }, [applyStyle])

  const clearHighlight = useCallback(() => {
    applyStyle(representationRef.current, colorModeRef.current)
  }, [applyStyle])

  const zoomResidue = useCallback((chain: string, resi: number) => {
    const viewer = viewerRef.current
    if (!viewer) return
    viewer.zoomTo({ chain, resi })
    viewer.render()
  }, [])

  // Load 3Dmol + structure. Runs once per jobId.
  useEffect(() => {
    let cancelled = false
    const startedAt = Date.now()

    const waitFor3Dmol = (): Promise<any> =>
      new Promise((resolve, reject) => {
        const tick = () => {
          const lib = get3Dmol()
          if (lib) return resolve(lib)
          if (Date.now() - startedAt > DMOL_WAIT_MS) {
            return reject(
              new Error('3Dmol.js kon niet geladen worden. Controleer de <script>-tag in index.html.')
            )
          }
          window.setTimeout(tick, 100)
        }
        tick()
      })

    const load = async () => {
      setLoading(true)
      setError(null)
      setStats(null)
      setResidues([])
      try {
        const $3Dmol = await waitFor3Dmol()
        if (cancelled || !containerRef.current) return

        const viewer = $3Dmol.createViewer(containerRef.current, {
          backgroundColor: darkBgRef.current ? '#0b1220' : '#f8fafc',
          antialias: true,
        })
        viewerRef.current = viewer

        const response = await fetch(getStructureUrl(jobId))
        if (!response.ok) throw new Error('Structuur kon niet gedownload worden.')
        const cifData = await response.text()
        if (cancelled) return

        const model = viewer.addModel(cifData, 'cif')

        // Structure stats + residue list for the sequence strip.
        try {
          const atoms: any[] = model.selectedAtoms({})
          const chains = new Set<string>()
          const seen = new Set<string>()
          const resList: ResidueInfo[] = []
          for (const a of atoms) {
            chains.add(a.chain)
            const key = `${a.chain}:${a.resi}`
            if (!seen.has(key)) {
              seen.add(key)
              const resn = (a.resn || '').toUpperCase()
              resList.push({
                chain: a.chain,
                resi: a.resi,
                resn,
                code: AA3TO1[resn] ?? 'X',
                plddt: typeof a.b === 'number' ? a.b : null,
              })
            }
          }
          setStats({ atoms: atoms.length, residues: resList.length, chains: chains.size })
          setResidues(resList)
        } catch {
          /* best-effort */
        }

        // Hover labels: residue id + pLDDT.
        try {
          viewer.setHoverable(
            {},
            true,
            (atom: any) => {
              if (!atom) return
              if (!atom.__label) {
                const plddt = typeof atom.b === 'number' ? `  ·  pLDDT ${atom.b.toFixed(0)}` : ''
                atom.__label = viewer.addLabel(
                  `${atom.resn}${atom.resi} (${atom.chain})${plddt}`,
                  {
                    position: atom,
                    backgroundColor: '#0f172a',
                    backgroundOpacity: 0.85,
                    fontColor: 'white',
                    fontSize: 11,
                  }
                )
                viewer.render()
              }
            },
            (atom: any) => {
              if (atom && atom.__label) {
                viewer.removeLabel(atom.__label)
                delete atom.__label
                viewer.render()
              }
            }
          )
        } catch {
          /* hover is a nice-to-have */
        }

        applyStyle(representationRef.current, colorModeRef.current)
        viewer.zoomTo()
        viewer.render()
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Structuur kon niet geladen worden.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
      const viewer = viewerRef.current
      if (viewer) {
        try {
          viewer.spin(false)
          viewer.clear()
        } catch {
          /* already torn down */
        }
        viewerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])

  useEffect(() => {
    if (!loading && !error) applyStyle(representation, colorMode)
  }, [representation, colorMode, loading, error, applyStyle])

  useEffect(() => {
    const viewer = viewerRef.current
    if (viewer) viewer.spin(spinning ? 'y' : false)
  }, [spinning])

  useEffect(() => {
    const viewer = viewerRef.current
    if (viewer) {
      viewer.setBackgroundColor(darkBg ? '#0b1220' : '#f8fafc')
      viewer.render()
    }
  }, [darkBg])

  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === containerRef.current?.parentElement
      setFullscreen(active)
      const viewer = viewerRef.current
      if (viewer) {
        window.setTimeout(() => {
          viewer.resize()
          viewer.render()
        }, 60)
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const resetView = () => {
    const viewer = viewerRef.current
    if (viewer) {
      viewer.zoomTo()
      viewer.render()
    }
  }

  const toggleFullscreen = () => {
    const shell = containerRef.current?.parentElement
    if (!shell) return
    if (document.fullscreenElement) document.exitFullscreen()
    else shell.requestFullscreen?.()
  }

  const screenshot = () => {
    const viewer = viewerRef.current
    if (!viewer) return
    const uri: string = viewer.pngURI()
    const a = document.createElement('a')
    a.href = uri
    a.download = `${title ? title.replace(/\s+/g, '_') : jobId}.png`
    a.click()
  }

  return (
    <div className="rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-800 shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 bg-gray-50 dark:bg-slate-900/60 border-b border-gray-200 dark:border-slate-700">
        <ControlGroup label={compact ? '' : 'Weergave'}>
          {REPRESENTATIONS.map((r) => (
            <SegBtn key={r.id} active={representation === r.id} onClick={() => setRepresentation(r.id)}>
              {r.label}
            </SegBtn>
          ))}
        </ControlGroup>

        <ControlGroup label={compact ? '' : 'Kleur'}>
          {COLOR_MODES.map((m) => (
            <SegBtn key={m.id} active={colorMode === m.id} onClick={() => setColorMode(m.id)}>
              {m.label}
            </SegBtn>
          ))}
        </ControlGroup>

        <div className="ml-auto flex items-center gap-1.5">
          <IconBtn active={spinning} onClick={() => setSpinning((s) => !s)} title="Auto-draaien">
            Spin
          </IconBtn>
          <IconBtn active={darkBg} onClick={() => setDarkBg((d) => !d)} title="Achtergrond">
            {darkBg ? 'Licht' : 'Donker'}
          </IconBtn>
          <IconBtn onClick={resetView} title="Camera resetten">
            Reset
          </IconBtn>
          <IconBtn onClick={screenshot} title="PNG opslaan">
            PNG
          </IconBtn>
          <IconBtn onClick={toggleFullscreen} title="Volledig scherm">
            {fullscreen ? 'Verlaat' : 'Full'}
          </IconBtn>
          <a
            href={getStructureUrl(jobId)}
            download={`${jobId}.cif`}
            className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border border-gray-300 dark:border-slate-600 rounded-md hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
          >
            CIF
          </a>
        </div>
      </div>

      {/* Viewer area */}
      <div
        className="relative bg-slate-50 dark:bg-slate-950"
        style={{ height: fullscreen ? 'calc(100vh - 96px)' : height }}
      >
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-50/90 dark:bg-slate-950/90 z-10">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-gray-300 border-t-bio-green-600" />
            <span className="ml-3 text-gray-600 dark:text-slate-300 text-sm">Structuur laden…</span>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-50 dark:bg-slate-950 z-10 px-6">
            <div className="text-center max-w-md">
              <div className="mx-auto mb-2 w-9 h-9 rounded-full bg-red-100 flex items-center justify-center text-red-600 text-lg">
                !
              </div>
              <p className="text-red-600 text-sm font-medium">{error}</p>
            </div>
          </div>
        )}
        <div ref={containerRef} className="w-full h-full" style={{ position: 'relative' }} />
      </div>

      {/* Sequence strip (item 3) */}
      {showSequence && residues.length > 0 && (
        <SequenceStrip
          residues={residues}
          onHover={highlightResidue}
          onLeave={clearHighlight}
          onClick={zoomResidue}
        />
      )}

      {/* Info bar: stats + adaptive legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2 bg-gray-50 dark:bg-slate-900/60 border-t border-gray-200 dark:border-slate-700 text-xs">
        {stats && (
          <div className="flex items-center gap-3 text-gray-500 dark:text-slate-400">
            {title && <span className="font-medium text-gray-700 dark:text-slate-200">{title}</span>}
            <span>{stats.chains} keten{stats.chains === 1 ? '' : 's'}</span>
            <span>{stats.residues} residuen</span>
            <span>{stats.atoms} atomen</span>
          </div>
        )}
        <div className="ml-auto">
          <Legend mode={colorMode} />
        </div>
      </div>
    </div>
  )
}

/* --------------------------- Sequence strip --------------------------- */

function SequenceStrip({
  residues,
  onHover,
  onLeave,
  onClick,
}: {
  residues: ResidueInfo[]
  onHover: (chain: string, resi: number) => void
  onLeave: () => void
  onClick: (chain: string, resi: number) => void
}) {
  // Group residues per chain so multi-chain complexes read cleanly.
  const byChain = new Map<string, ResidueInfo[]>()
  for (const r of residues) {
    if (!byChain.has(r.chain)) byChain.set(r.chain, [])
    byChain.get(r.chain)!.push(r)
  }

  return (
    <div className="px-3 py-2 bg-white dark:bg-slate-800 border-t border-gray-200 dark:border-slate-700">
      <div className="text-[11px] font-medium uppercase tracking-wide text-gray-400 dark:text-slate-500 mb-1">
        Sequentie · hover = markeer in 3D, klik = zoom
      </div>
      <div className="max-h-24 overflow-y-auto space-y-1" onMouseLeave={onLeave}>
        {[...byChain.entries()].map(([chain, list]) => (
          <div key={chain} className="flex items-start gap-2">
            <span className="text-[11px] font-mono text-gray-400 dark:text-slate-500 pt-0.5 shrink-0">
              {chain}
            </span>
            <div className="font-mono text-[13px] leading-5 tracking-wide break-all">
              {list.map((r) => (
                <span
                  key={`${r.chain}:${r.resi}`}
                  onMouseEnter={() => onHover(r.chain, r.resi)}
                  onClick={() => onClick(r.chain, r.resi)}
                  title={`${r.resn}${r.resi}${r.plddt != null ? ` · pLDDT ${r.plddt.toFixed(0)}` : ''}`}
                  className="cursor-pointer hover:bg-rose-200 dark:hover:bg-rose-500/40 rounded-sm"
                  style={{ color: plddtColor(r.plddt) }}
                >
                  {r.code}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------- Legend ------------------------------- */

function Legend({ mode }: { mode: ColorMode }) {
  if (mode === 'confidence') {
    return (
      <div className="flex items-center gap-3 text-gray-500 dark:text-slate-400">
        <span className="font-medium text-gray-600 dark:text-slate-300">Vertrouwen (pLDDT):</span>
        <LegendChip color="#0053D6" label="Zeer hoog >90" />
        <LegendChip color="#65CBF3" label="Hoog 70–90" />
        <LegendChip color="#FFDB13" label="Laag 50–70" />
        <LegendChip color="#FF7D45" label="Zeer laag <50" />
      </div>
    )
  }
  if (mode === 'spectrum') {
    return (
      <div className="flex items-center gap-2 text-gray-500 dark:text-slate-400">
        <span className="font-medium text-gray-600 dark:text-slate-300">N-terminus</span>
        <span
          className="inline-block h-2.5 w-28 rounded"
          style={{ background: 'linear-gradient(90deg,#2b6cff,#00c2a8,#8ede4b,#ffd21e,#ff5a3c)' }}
        />
        <span className="font-medium text-gray-600 dark:text-slate-300">C-terminus</span>
      </div>
    )
  }
  if (mode === 'secondary') {
    return (
      <div className="flex items-center gap-3 text-gray-500 dark:text-slate-400">
        <span className="font-medium text-gray-600 dark:text-slate-300">Secundaire structuur:</span>
        <LegendChip color="#ff5050" label="Helix" />
        <LegendChip color="#ffd700" label="Sheet" />
        <LegendChip color="#b0b0b0" label="Coil" />
      </div>
    )
  }
  if (mode === 'chain') {
    return <span className="text-gray-500 dark:text-slate-400">Elke eiwitketen krijgt een eigen kleur.</span>
  }
  return <span className="text-gray-500 dark:text-slate-400">Standaard kleuring per element (C/N/O/S…).</span>
}

function LegendChip({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: color }} />
      {label}
    </span>
  )
}

/* ------------------------------ Controls ------------------------------ */

function ControlGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      {label && (
        <span className="text-[11px] font-medium uppercase tracking-wide text-gray-400 dark:text-slate-500">
          {label}
        </span>
      )}
      <div className="flex items-center gap-1 rounded-lg bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-600 p-0.5">
        {children}
      </div>
    </div>
  )
}

function SegBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
        active
          ? 'bg-bio-green-600 text-white shadow-sm'
          : 'text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700'
      }`}
    >
      {children}
    </button>
  )
}

function IconBtn({
  active,
  onClick,
  title,
  children,
}: {
  active?: boolean
  onClick: () => void
  title: string
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
        active
          ? 'bg-bio-green-600 text-white border-bio-green-600'
          : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-300 dark:border-slate-600 hover:bg-gray-100 dark:hover:bg-slate-700'
      }`}
    >
      {children}
    </button>
  )
}
