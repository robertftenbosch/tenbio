import { useEffect } from 'react'
import { useStructurePrediction } from '../../hooks/useStructurePrediction'
import { JobStatus } from '../../types/structure'
import { Skeleton } from '../ui/Skeleton'
import { StructureViewer } from './StructureViewer'

interface Props {
  sequence: string
  name: string
  /** Start predicting as soon as the pane mounts. Default true. */
  autoStart?: boolean
  height?: number
  showSequence?: boolean
  compact?: boolean
  /** Notified whenever the job status changes (used by compare/gallery). */
  onJob?: (job: JobStatus | null) => void
}

export function PredictionPane({
  sequence,
  name,
  autoStart = true,
  height = 420,
  showSequence = true,
  compact = false,
  onJob,
}: Props) {
  const { job, submit, submitting, error } = useStructurePrediction()

  useEffect(() => {
    if (autoStart && sequence) submit(sequence, name)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sequence, autoStart])

  useEffect(() => {
    onJob?.(job)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job])

  const status = job?.status
  const running = submitting || status === 'queued' || status === 'running'

  return (
    <div className="space-y-3">
      {/* Status line */}
      <div className="flex items-center gap-3 text-sm">
        {!job && !submitting && (
          <button
            onClick={() => submit(sequence, name)}
            className="px-4 py-2 rounded-lg bg-bio-green-600 text-white font-medium hover:bg-bio-green-700 transition"
          >
            Voorspel structuur
          </button>
        )}
        {status === 'queued' && (
          <StatusDot color="bg-yellow-400" text="In wachtrij — wacht op GPU" />
        )}
        {(submitting || status === 'running') && (
          <span className="flex items-center gap-2 text-gray-700 dark:text-slate-300">
            <span className="animate-spin rounded-full h-4 w-4 border-2 border-gray-300 border-t-bio-green-600" />
            {job?.progress || 'Inferentie draait…'}
          </span>
        )}
        {status === 'completed' && <StatusDot color="bg-green-500" text="Voltooid" />}
        {status === 'failed' && (
          <StatusDot color="bg-red-500" text={`Mislukt: ${job?.error || 'onbekende fout'}`} />
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Confidence chips */}
      {job?.confidence && (
        <div className="flex flex-wrap gap-2">
          {job.confidence.plddt != null && <Chip label="pLDDT" value={job.confidence.plddt.toFixed(1)} />}
          {job.confidence.ptm != null && <Chip label="pTM" value={job.confidence.ptm.toFixed(3)} />}
          {job.confidence.iptm != null && <Chip label="ipTM" value={job.confidence.iptm.toFixed(3)} />}
          {job.confidence.ranking_score != null && (
            <Chip label="Ranking" value={job.confidence.ranking_score.toFixed(3)} />
          )}
        </div>
      )}

      {/* Viewer / skeleton */}
      {status === 'completed' && job?.structure_available ? (
        <StructureViewer
          jobId={job.job_id}
          title={name}
          height={height}
          showSequence={showSequence}
          compact={compact}
        />
      ) : running ? (
        <div className="rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          <Skeleton className="w-full" style={{ height }} />
        </div>
      ) : null}
    </div>
  )
}

function StatusDot({ color, text }: { color: string; text: string }) {
  return (
    <span className="flex items-center gap-2 text-gray-700 dark:text-slate-300">
      <span className={`w-3 h-3 rounded-full ${color}`} />
      {text}
    </span>
  )
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200">
      {label} <span className="font-bold">{value}</span>
    </span>
  )
}
