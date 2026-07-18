import { Modal } from '../ui/Modal'
import { PredictionPane } from './PredictionPane'

interface Props {
  open: boolean
  onClose: () => void
  sequence: string
  name: string
  /** Optional: hand off to the full Structure Predictor tab. */
  onOpenFull?: (sequence: string, name: string) => void
}

export function StructurePreviewModal({ open, onClose, sequence, name, onOpenFull }: Props) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      widthClass="max-w-5xl"
      title={
        <div className="flex items-center gap-3">
          <span className="truncate">3D-preview — {name}</span>
          {onOpenFull && (
            <button
              onClick={() => {
                onOpenFull(sequence, name)
                onClose()
              }}
              className="shrink-0 text-xs font-medium px-2.5 py-1 rounded-md border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 transition"
            >
              Open in Structure Predictor →
            </button>
          )}
        </div>
      }
    >
      {open && <PredictionPane sequence={sequence} name={name} height={440} />}
    </Modal>
  )
}
