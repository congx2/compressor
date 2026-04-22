const COMPRESS_MODE = {
  QUALITY: 'quality',
  DIMENSION: 'dimension',
  AUTO: 'auto'
}

const DEFAULT_OPTIONS = {
  targetSize: '1MB',
  epsilon: '-50KB',
  mode: COMPRESS_MODE.AUTO,
  minQuality: 0.6,
  maxQuality: 1,
  minWidth: null,
  minHeight: null,
  mimeType: 'image/jpeg',
  timeout: 3000,
  base: 1000,
  debug: false
}

const INITIAL_QUALITY = 0.92
const AUTO_MID_QUALITY = 0.85
const QUALITY_EPSILON = 0.01
const DIMENSION_EPSILON = 2
const DEFAULT_MIN_WIDTH = 1440

const buildTargetRange = (targetSize, epsilon, base) => {
  const target = parse(targetSize, base)
  const eStr = String(epsilon).trim()
  const firstChar = eStr[0]
  const sign = firstChar === '-' || firstChar === '+' ? firstChar : ''
  const eps = parse(sign ? eStr.slice(1) : eStr, base)
  if (sign === '-') {
    return { target, range: [target - eps, target] }
  }
  if (sign === '+') {
    return { target, range: [target, target + eps] }
  }
  return { target, range: [target - eps, target + eps] }
}

const noop = () => {}

const normalizeOptions = (options) => {
  const opts = { ...DEFAULT_OPTIONS, ...(options || {}) }
  opts.base = opts.base === 1024 ? 1024 : 1000
  const { target, range } = buildTargetRange(
    opts.targetSize,
    opts.epsilon,
    opts.base
  )
  opts.target = target
  opts.range = range
  opts.fmt = (bytes) => stringify(bytes, { base: opts.base })
  opts.deadline = Date.now() + opts.timeout
  opts.log = opts.debug ? console.log.bind(console) : noop
  opts.warn = opts.debug ? console.warn.bind(console) : noop
  return opts
}

const checkSize = (size, range) => {
  if (size < range[0]) {
    return -1
  }
  if (size > range[1]) {
    return 1
  }
  return 0
}

const isBetter = (candidate, best, target) => {
  if (!best) {
    return true
  }
  const cDist = Math.abs(candidate.size - target)
  const bDist = Math.abs(best.blob.size - target)
  if (cDist !== bDist) {
    return cDist < bDist
  }
  return candidate.size <= target && best.blob.size > target
}

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (e) => {
      URL.revokeObjectURL(url)
      reject(e)
    }
    img.src = url
  })

const drawToBlob = (img, width, height, quality, mimeType) =>
  new Promise((resolve) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, width, height)
    canvas.toBlob(
      (blob) => {
        canvas.width = 0
        canvas.height = 0
        resolve(blob)
      },
      mimeType,
      quality
    )
  })

const searchByQuality = async (img, opts, minQ, maxQ) => {
  opts.log(
    '[compress] 质量二分开始 range=[%s, %s]',
    minQ.toFixed(3),
    maxQ.toFixed(3)
  )
  let left = minQ
  let right = maxQ
  let best = null
  let steps = 0

  while (right - left > QUALITY_EPSILON) {
    if (Date.now() > opts.deadline) {
      opts.warn('[compress] 质量二分超时')
      break
    }
    const mid = (left + right) / 2
    const blob = await drawToBlob(
      img,
      img.width,
      img.height,
      mid,
      opts.mimeType
    )
    steps++
    opts.log(
      '[compress]   q=%s size=%s',
      mid.toFixed(3),
      opts.fmt(blob.size)
    )
    if (isBetter(blob, best, opts.target)) {
      best = {
        blob,
        quality: mid,
        width: img.width,
        height: img.height
      }
    }
    const cmp = checkSize(blob.size, opts.range)
    if (cmp === 0) {
      opts.log(
        '[compress] 质量命中 q=%s 用时 %d 步',
        mid.toFixed(3),
        steps
      )
      return { ...best, hit: true }
    }
    if (cmp > 0) {
      right = mid
    } else {
      left = mid
    }
  }

  const hit = !!best && checkSize(best.blob.size, opts.range) === 0
  opts.log(
    '[compress] 质量二分结束 hit=%s best q=%s size=%s',
    hit,
    best ? best.quality.toFixed(3) : '-',
    best ? opts.fmt(best.blob.size) : '-'
  )
  return { ...best, hit }
}

const searchByDimension = async (img, opts, quality) => {
  const useWidth = opts.minWidth != null || opts.minHeight == null
  const primary = useWidth ? img.width : img.height
  const minPrimary = useWidth
    ? opts.minWidth || DEFAULT_MIN_WIDTH
    : opts.minHeight
  const ratio = useWidth ? img.height / img.width : img.width / img.height

  let left = Math.min(minPrimary, primary)
  let right = primary
  let best = null

  const attempt = async (p) => {
    const w = useWidth ? p : Math.round(p * ratio)
    const h = useWidth ? Math.round(p * ratio) : p
    const blob = await drawToBlob(img, w, h, quality, opts.mimeType)
    return {
      blob,
      quality,
      width: w,
      height: h
    }
  }

  opts.log(
    '[compress] 尺寸二分开始 axis=%s q=%s range=[%d, %d]',
    useWidth ? 'width' : 'height',
    quality.toFixed(3),
    left,
    right
  )

  let steps = 0
  while (right - left > DIMENSION_EPSILON) {
    if (Date.now() > opts.deadline) {
      opts.warn('[compress] 尺寸二分超时')
      break
    }
    const mid = Math.round((left + right) / 2)
    const result = await attempt(mid)
    steps++
    opts.log(
      '[compress]   %s=%d size=%s',
      useWidth ? 'w' : 'h',
      mid,
      opts.fmt(result.blob.size)
    )
    if (isBetter(result.blob, best, opts.target)) {
      best = result
    }
    const cmp = checkSize(result.blob.size, opts.range)
    if (cmp === 0) {
      opts.log(
        '[compress] 尺寸命中 %dx%d 用时 %d 步',
        result.width,
        result.height,
        steps
      )
      return { ...best, hit: true }
    }
    if (cmp > 0) {
      right = mid
    } else {
      left = mid
    }
  }

  const hit = !!best && checkSize(best.blob.size, opts.range) === 0
  opts.log(
    '[compress] 尺寸二分结束 hit=%s best %dx%d size=%s',
    hit,
    best ? best.width : 0,
    best ? best.height : 0,
    best ? opts.fmt(best.blob.size) : '-'
  )
  return { ...best, hit }
}

const doInitialCompress = async (img, opts) => {
  const initial = await drawToBlob(
    img,
    img.width,
    img.height,
    INITIAL_QUALITY,
    opts.mimeType
  )
  opts.log('[compress] 初次 q=0.92 size=%s', opts.fmt(initial.size))
  if (checkSize(initial.size, opts.range) <= 0) {
    opts.log('[compress] 初次压缩命中，直接返回')
    return {
      blob: initial,
      quality: INITIAL_QUALITY,
      width: img.width,
      height: img.height,
      hit: true
    }
  }
  return null
}

const qualityCompress = async (img, opts) => {
  const initial = await doInitialCompress(img, opts)
  if (initial) {
    return initial
  }
  return searchByQuality(img, opts, opts.minQuality, opts.maxQuality)
}

const dimensionCompress = async (img, opts) => {
  const initial = await doInitialCompress(img, opts)
  if (initial) {
    return initial
  }
  return searchByDimension(img, opts, INITIAL_QUALITY)
}

const autoCompress = async (img, opts) => {
  const initial = await doInitialCompress(img, opts)
  if (initial) {
    return initial
  }

  const highQ = await searchByQuality(
    img,
    opts,
    AUTO_MID_QUALITY,
    INITIAL_QUALITY
  )
  if (highQ.hit) {
    return highQ
  }

  const dim = await searchByDimension(img, opts, AUTO_MID_QUALITY)
  if (dim.hit) {
    return dim
  }

  return searchByQuality(img, opts, opts.minQuality, AUTO_MID_QUALITY)
}

const buildResult = (file, compressed, originalWidth, originalHeight) => {
  const blob = compressed.blob
  let cachedUrl = null
  return {
    filename: file.name,
    mimeType: blob.type,
    size: blob.size,
    width: compressed.width,
    height: compressed.height,
    quality: compressed.quality,
    hit: !!compressed.hit,
    original: {
      size: file.size,
      width: originalWidth,
      height: originalHeight,
      mimeType: file.type
    },
    blob: () => blob,
    base64: () =>
      new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(blob)
      }),
    url: () => {
      if (!cachedUrl) {
        cachedUrl = URL.createObjectURL(blob)
      }
      return cachedUrl
    }
  }
}

const compress = async (file, options) => {
  const opts = normalizeOptions(options)
  const t0 = Date.now()

  opts.log(
    '[compress] 开始 mode=%s size=%s target=[%s, %s] timeout=%dms base=%d',
    opts.mode,
    opts.fmt(file.size),
    opts.fmt(opts.range[0]),
    opts.fmt(opts.range[1]),
    opts.timeout,
    opts.base
  )

  const img = await loadImage(file)
  opts.log('[compress] 原图 %dx%d', img.width, img.height)

  if (file.size <= opts.range[1]) {
    opts.log('[compress] 原文件已小于上界，无需压缩')
    return buildResult(
      file,
      {
        blob: file,
        quality: 1,
        width: img.width,
        height: img.height,
        hit: true
      },
      img.width,
      img.height
    )
  }

  let result
  if (opts.mode === COMPRESS_MODE.QUALITY) {
    result = await qualityCompress(img, opts)
  } else if (opts.mode === COMPRESS_MODE.DIMENSION) {
    result = await dimensionCompress(img, opts)
  } else {
    result = await autoCompress(img, opts)
  }

  if (!result || !result.blob) {
    throw new Error('压缩超时')
  }

  opts.log(
    '[compress] 结束 hit=%s size=%s q=%s %dx%d 用时 %dms',
    !!result.hit,
    opts.fmt(result.blob.size),
    result.quality.toFixed(3),
    result.width,
    result.height,
    Date.now() - t0
  )

  return buildResult(file, result, img.width, img.height)
}
