import { Modal } from '../ui/Modal'
import { PredictionPane } from './PredictionPane'

export interface CompareTarget {
  sequence: string
  name: string
}

interface Props {
  open: boolean
  onClose: () => void
  left: CompareTarget | null
  right: CompareTarget | null
}

export function StructureCompare({ open, onClose, left, right }: Props) {
  return (
    <Modal open={open} onClose={onClose} widthClass="max-w-7xl" title="Structuren vergelijken">
      {open && left && right && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <div className="text-sm font-medium text-gray-700 dark:text-slate-200 mb-2 truncate">
              {left.name}
            </div>
            <PredictionPane sequence={left.sequence} name={left.name} height={360} showSequence={false} compact />
          </div>
          <div>
            <div className="text-sm font-medium text-gray-700 dark:text-slate-200 mb-2 truncate">
              {right.name}
            </div>
            <PredictionPane sequence={right.sequence} name={right.name} height={360} showSequence={false} compact />
          </div>
        </div>
      )}
    </Modal>
  )
}
