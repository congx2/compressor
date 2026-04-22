const BYTES_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']

const parse = (input, base) => {
  const b = base === 1000 ? 1000 : 1024
  if (typeof input === 'number') {
    if (Number.isFinite(input) && input >= 0) {
      return Math.ceil(input)
    }
    return NaN
  }
  if (typeof input !== 'string') {
    return NaN
  }
  const str = input.trim().toUpperCase()
  const reg = /^(\d+(?:\.\d+)?)\s*([KMGTPEZY]?B)?$/
  const match = reg.exec(str)
  if (!match) {
    return NaN
  }

  const value = parseFloat(match[1])
  const unit = match[2] || 'B'
  const index = BYTES_UNITS.indexOf(unit)
  if (index < 0) {
    return NaN
  }

  return value * Math.pow(b, index)
}

const stringify = (bytes, options) => {
  const opts = options || {}
  let fallback = opts.fallback
  if (fallback === undefined) {
    fallback = 'invalid bytes'
  } else if (typeof fallback !== 'string') {
    fallback = String(fallback)
  }
  const base = opts.base === 1000 ? 1000 : 1024
  const num = Math.ceil(parseFloat(bytes))
  if (Number.isNaN(num) || !Number.isFinite(num) || num < 0) {
    return fallback
  }
  if (num === 0) {
    return '0B'
  }

  const index = Math.min(
    Math.floor(Math.log(num) / Math.log(base)),
    BYTES_UNITS.length - 1
  )
  const value = num / Math.pow(base, index)
  const rounded = Math.round(value * 100) / 100

  return rounded + BYTES_UNITS[index]
}
