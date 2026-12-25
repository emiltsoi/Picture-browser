const COLOR_PROFILE_LABELS: Record<string, string> = {
  sP3C: 'Display P3',
}

export function formatShutterSpeed(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return ''
  }
  if (seconds >= 1) {
    return `${Number(seconds.toFixed(1))}s`
  }
  const denominator = Math.round(1 / seconds)
  if (denominator >= 2 && Math.abs(1 / denominator - seconds) / seconds < 0.05) {
    return `1/${denominator}s`
  }
  return `${Number(seconds.toFixed(1))}s`
}

export function formatAperture(fNumber: number): string {
  if (!Number.isFinite(fNumber) || fNumber <= 0) {
    return ''
  }
  const value = Number.isInteger(fNumber) ? String(fNumber) : String(Number(fNumber.toFixed(1)))
  return `f/${value}`
}

export function formatFocalLength(mm: number, mm35?: number | null): string {
  if (!Number.isFinite(mm) || mm <= 0) {
    return ''
  }
  const base = `${Number(mm.toFixed(1))}mm`
  if (mm35 !== null && mm35 !== undefined && Number.isFinite(mm35) && mm35 > 0 && Math.round(mm35) !== Math.round(mm)) {
    return `${base} (${Math.round(mm35)}mm eq.)`
  }
  return base
}

export function formatExposureBias(ev: number): string {
  if (!Number.isFinite(ev)) {
    return ''
  }
  const rounded = Number(ev.toFixed(1))
  if (rounded === 0) {
    return '0 EV'
  }
  return `${rounded > 0 ? '+' : ''}${rounded} EV`
}

export function formatCameraName(make: string | null, model: string | null): string {
  const cleanMake = make?.trim() ?? ''
  const cleanModel = model?.trim() ?? ''
  if (!cleanMake && !cleanModel) {
    return ''
  }
  if (!cleanMake) {
    return cleanModel
  }
  if (!cleanModel) {
    return cleanMake
  }
  if (cleanModel.toLowerCase().includes(cleanMake.toLowerCase())) {
    return cleanModel
  }
  return `${cleanMake} ${cleanModel}`
}

export function formatColorProfile(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    return ''
  }
  return COLOR_PROFILE_LABELS[trimmed] ?? trimmed
}
