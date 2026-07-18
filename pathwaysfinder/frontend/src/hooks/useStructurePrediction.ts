import { useCallback, useEffect, useRef, useState } from 'react'
import { submitPrediction, getJobStatus } from '../api/structure'
import { JobStatus } from '../types/structure'

const DEFAULT_MODEL = 'protenix_base_default_v1.0.0'

/**
 * Session cache: an identical protein sequence + model maps to the job that
 * already predicted it, so re-opening the same gene reuses the result instead
 * of burning another GPU run. Complements the backend dedupe on /predict.
 */
const jobCache = new Map<string, string>()

function cacheKey(model: string, sequence: string): string {
  return `${model}::${sequence}`
}

interface Options {
  modelName?: string
  numSamples?: number
}

/**
 * Submit a single-protein structure prediction and poll it to completion.
 * Reused by the inline preview modal, the pathway gallery, and compare view.
 */
export function useStructurePrediction(opts?: Options) {
  const modelName = opts?.modelName ?? DEFAULT_MODEL
  const numSamples = opts?.numSamples ?? 5

  const [job, setJob] = useState<JobStatus | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<number | null>(null)

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  useEffect(() => stopPolling, [stopPolling])

  const poll = useCallback(
    (jobId: string) => {
      stopPolling()
      pollRef.current = window.setInterval(async () => {
        try {
          const status = await getJobStatus(jobId)
          setJob(status)
          if (status.status === 'completed' || status.status === 'failed') stopPolling()
        } catch {
          /* transient — keep polling */
        }
      }, 5000)
    },
    [stopPolling]
  )

  const submit = useCallback(
    async (sequence: string, name: string) => {
      setError(null)
      const key = cacheKey(modelName, sequence)

      // Reuse a cached job if it still resolves.
      const cached = jobCache.get(key)
      if (cached) {
        try {
          const status = await getJobStatus(cached)
          setJob(status)
          if (status.status !== 'completed' && status.status !== 'failed') poll(cached)
          return
        } catch {
          jobCache.delete(key)
        }
      }

      setSubmitting(true)
      try {
        const resp = await submitPrediction({
          name,
          chains: [{ type: 'protein', sequence, count: 1 }],
          model_name: modelName,
          num_samples: numSamples,
        })
        jobCache.set(key, resp.job_id)
        const status = await getJobStatus(resp.job_id)
        setJob(status)
        poll(resp.job_id)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Voorspelling mislukt.')
      } finally {
        setSubmitting(false)
      }
    },
    [modelName, numSamples, poll]
  )

  const reset = useCallback(() => {
    stopPolling()
    setJob(null)
    setError(null)
  }, [stopPolling])

  return { job, submit, reset, submitting, error }
}
