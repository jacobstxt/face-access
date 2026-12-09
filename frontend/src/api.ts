export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const UNAUTHORIZED_EVENT = 'api:unauthorized'

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, { ...init, headers, credentials: 'same-origin' })

  if (!res.ok) {
    const message = await errorMessage(res)
    if (res.status === 401 && path !== '/api/auth/login') {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }
    throw new ApiError(res.status, message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json()
    if (typeof body.detail === 'string') return body.detail
    if (Array.isArray(body.detail)) return body.detail.map((d: { msg: string }) => d.msg).join('; ')
  } catch {
    return `${res.status} ${res.statusText}`
  }
  return `${res.status} ${res.statusText}`
}

export type Admin = { id: number; username: string }
export type Health = { status: string; model_loaded: boolean }
export type DeviceState = { paused: boolean }

export const MAX_PHOTOS = 5
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024
export const MAX_NAME_LEN = 100
export const MAX_USERNAME_LEN = 50

export type Person = { id: number; name: string; created_at: string; embeddings: number }

export function listPeople() {
  return api<Person[]>('/api/people')
}

export function enrollPerson(name: string, photos: File[]) {
  const body = new FormData()
  body.append('name', name)
  photos.forEach((p) => body.append('photos', p))
  return api<{ id: number; name: string; embeddings: number }>('/api/people', { method: 'POST', body })
}

export function addPhotos(personId: number, photos: File[]) {
  const body = new FormData()
  photos.forEach((p) => body.append('photos', p))
  return api<{ added: number; embeddings: number }>(`/api/people/${personId}/photos`, { method: 'POST', body })
}

export function deletePerson(personId: number) {
  return api(`/api/people/${personId}`, { method: 'DELETE' })
}

export type AccessEvent = {
  id: number
  time: string
  granted: boolean
  person_id: number | null
  person: string | null
  distance: number | null
  det_score: number
  has_frame: boolean
}

export type EventFilters = {
  granted?: boolean
  person_id?: number
  since?: string
  until?: string
}

export function listEvents(filters: EventFilters, limit: number, offset: number) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(key, String(value))
  }
  return api<{ total: number; items: AccessEvent[] }>(`/api/events?${params}`)
}

export function eventFrameUrl(eventId: number) {
  return `/api/events/${eventId}/frame`
}

export function getDevice() {
  return api<DeviceState>('/api/device')
}

export function setPaused(paused: boolean) {
  return api<DeviceState>(paused ? '/api/device/pause' : '/api/device/resume', { method: 'POST' })
}
