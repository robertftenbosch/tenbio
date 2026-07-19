import { useState, type ReactNode } from 'react'
import { PartsList } from './components/PartsLibrary/PartsList'
import { SearchFilter, FilterOptions } from './components/PartsLibrary/SearchFilter'
import { UnifiedSearch } from './components/UnifiedSearch/UnifiedSearch'
import { PathwayDesigner } from './components/PathwayCanvas/PathwayDesigner'
import { CodonOptimizer } from './components/CodonOptimizer/CodonOptimizer'
import { StructurePredictor } from './components/StructurePredictor/StructurePredictor'
import { AIDesigner } from './components/AIDesigner/AIDesigner'
import { ScienceRadar } from './components/ScienceRadar/ScienceRadar'
import { Part } from './types/parts'

type Tab = 'library' | 'search' | 'ai' | 'designer' | 'optimizer' | 'structure' | 'radar'

const TABS: { id: Tab; label: string; hint: string; icon: ReactNode }[] = [
  { id: 'library', label: 'Parts Library', hint: 'Lokale genetische onderdelen', icon: <IconLibrary /> },
  { id: 'search', label: 'Search Databases', hint: 'KEGG · UniProt · iGEM', icon: <IconSearch /> },
  { id: 'ai', label: 'AI Designer', hint: 'Doel → pathway via LLM', icon: <IconSpark /> },
  { id: 'designer', label: 'Pathway Designer', hint: 'Construct op canvas', icon: <IconFlow /> },
  { id: 'optimizer', label: 'Codon Optimizer', hint: 'Optimaliseer per host', icon: <IconTune /> },
  { id: 'structure', label: '3D Structure', hint: 'Voorspel & bekijk 3D', icon: <IconCube /> },
  { id: 'radar', label: 'Science Radar', hint: 'Actueel onderzoek & nieuws', icon: <IconRadar /> },
]

function App() {
  const [activeTab, setActiveTab] = useState<Tab>('library')
  const [filters, setFilters] = useState<FilterOptions>({
    search: '',
    type: '',
    organism: '',
  })
  const [structureSequence, setStructureSequence] = useState<string | undefined>()
  const [structureName, setStructureName] = useState<string | undefined>()
  const [pendingDesignerParts, setPendingDesignerParts] = useState<Part[]>([])

  const navigateToStructure = (sequence: string, name?: string) => {
    setStructureSequence(sequence)
    setStructureName(name)
    setActiveTab('structure')
  }

  const handleAIDesignHandoff = (parts: Part[]) => {
    setPendingDesignerParts(parts)
    setActiveTab('designer')
  }

  const activeMeta = TABS.find((t) => t.id === activeTab)!

  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-gray-900 dark:text-slate-100">
      {/* Header */}
      <header className="bg-gradient-to-br from-bio-green-800 via-bio-green-700 to-emerald-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex items-center gap-4">
          <Logo />
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Tenbio</h1>
            <p className="text-bio-green-100 text-sm sm:text-base">
              Metabolic Pathway Designer — van doel naar bouwbaar construct
            </p>
          </div>
          <button
            onClick={toggleTheme}
            title={dark ? 'Lichte modus' : 'Donkere modus'}
            aria-label="Thema wisselen"
            className="ml-auto shrink-0 w-10 h-10 rounded-xl bg-white/15 ring-1 ring-white/25 flex items-center justify-center hover:bg-white/25 transition-colors"
          >
            {dark ? <IconSun /> : <IconMoon />}
          </button>
        </div>
      </header>

      {/* Sticky tab bar */}
      <div className="sticky top-0 z-30 bg-white/90 dark:bg-slate-800/90 backdrop-blur border-b border-gray-200 dark:border-slate-700 shadow-sm">
        <nav className="max-w-7xl mx-auto px-2 sm:px-4 flex gap-1 overflow-x-auto no-scrollbar">
          {TABS.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`group relative flex items-center gap-2 px-3 sm:px-4 py-3 whitespace-nowrap text-sm font-medium transition-colors ${
                  active
                    ? 'text-bio-green-700 dark:text-bio-green-400'
                    : 'text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span
                  className={`transition-colors ${active ? 'text-bio-green-600' : 'text-gray-400 group-hover:text-gray-600'}`}
                >
                  {tab.icon}
                </span>
                {tab.label}
                <span
                  className={`absolute left-2 right-2 -bottom-px h-0.5 rounded-full transition-all ${
                    active ? 'bg-bio-green-600' : 'bg-transparent'
                  }`}
                />
              </button>
            )
          })}
        </nav>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Section heading derived from the active tab */}
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-bio-green-600">
            {activeMeta.icon}
            <span>{activeMeta.hint}</span>
          </div>
        </div>

        {activeTab === 'library' && (
          <>
            <SearchFilter filters={filters} onFilterChange={setFilters} />
            <PartsList filters={filters} onPredictStructure={navigateToStructure} />
          </>
        )}
        {activeTab === 'search' && (
          <>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-slate-100 mb-2">Search Databases</h2>
            <p className="text-gray-600 dark:text-slate-300 mb-6">
              Zoek over lokale parts, KEGG-pathways, UniProt-eiwitten en iGEM BioBricks.
            </p>
            <UnifiedSearch onPredictStructure={navigateToStructure} />
          </>
        )}
        {activeTab === 'ai' && (
          <AIDesigner onUseDesign={handleAIDesignHandoff} onPredictStructure={navigateToStructure} />
        )}
        {activeTab === 'designer' && (
          <PathwayDesigner
            injectedImportedParts={pendingDesignerParts}
            onInjectedConsumed={() => setPendingDesignerParts([])}
          />
        )}
        {activeTab === 'optimizer' && <CodonOptimizer />}
        {activeTab === 'structure' && (
          <StructurePredictor initialSequence={structureSequence} initialName={structureName} />
        )}
        {activeTab === 'radar' && <ScienceRadar />}
      </main>

      <footer className="border-t border-gray-200 dark:border-slate-700 mt-12">
        <div className="max-w-7xl mx-auto px-4 py-6 text-center text-gray-400 dark:text-slate-500 text-sm">
          Tenbio — Metabolic Pathway Designer for Synthetic Biology
        </div>
      </footer>
    </div>
  )
}

/* -------------------------------- Logo -------------------------------- */

function Logo() {
  return (
    <div className="shrink-0 w-11 h-11 rounded-xl bg-white/15 ring-1 ring-white/25 flex items-center justify-center">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7 3c0 4 10 6 10 9s-10 5-10 9M17 3c0 4-10 6-10 9s10 5 10 9"
          stroke="white"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M8.5 6.5h7M8 12h8M8.5 17.5h7" stroke="white" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
      </svg>
    </div>
  )
}

/* ------------------------------ Tab icons ----------------------------- */

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function IconLibrary() {
  return (
    <svg {...iconProps}>
      <path d="M4 5v14M8 5v14" />
      <rect x="11" y="5" width="9" height="14" rx="1" />
    </svg>
  )
}
function IconSearch() {
  return (
    <svg {...iconProps}>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  )
}
function IconSpark() {
  return (
    <svg {...iconProps}>
      <path d="M12 3l1.8 4.8L18 9.5l-4.2 1.7L12 16l-1.8-4.8L6 9.5l4.2-1.7L12 3z" />
      <path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z" />
    </svg>
  )
}
function IconFlow() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="9" width="6" height="6" rx="1" />
      <rect x="15" y="4" width="6" height="6" rx="1" />
      <rect x="15" y="14" width="6" height="6" rx="1" />
      <path d="M9 12h3M12 12V7h3M12 12v5h3" />
    </svg>
  )
}
function IconTune() {
  return (
    <svg {...iconProps}>
      <path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="8" cy="12" r="2" />
      <circle cx="14" cy="18" r="2" />
    </svg>
  )
}
function IconCube() {
  return (
    <svg {...iconProps}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 21v-9M12 12l8-4.5M12 12L4 7.5" />
    </svg>
  )
}

function IconSun() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}
function IconMoon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}

function IconRadar() {
  return (
    <svg {...iconProps}>
      <path d="M12 12l6-3.5" />
      <path d="M20.5 12a8.5 8.5 0 1 1-4.2-7.3" />
      <path d="M17 12a5 5 0 1 1-2.5-4.3" />
      <circle cx="12" cy="12" r="1" />
    </svg>
  )
}

export default App
