var COMPRESS_MODE = {
  AUTO: 'auto',
  QUALITY: 'quality',
  DIMENSION: 'dimension'
}

var COMPRESS_QUALITY = {
  MIN: 0.5,
  MAX: 0.92,
  INITIAL: 0.92,
  AUTO_MIN: 0.85
}

var COMPRESS_DIMENSION = {
  MIN: 1440,
  THRESHOLD: 2
}

var DEFAULT = {
  TARGET_SIZE: '1MB',
  EPSILON: '-50KB',
  MODE: COMPRESS_MODE.AUTO,
  TIMEOUT: 3000
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB'
  } else if (bytes >= 1024) {
    return (bytes / 1024).toFixed(2) + ' KB'
  } else {
    return bytes + ' B'
  }
}

var compress = (function () {
  function parseSize(sizeStr) {
    if (!sizeStr) return null
    sizeStr = sizeStr.trim().toUpperCase()
    var match = sizeStr.match(/^(\d+(?:\.\d+)?)\s*(MB|KB|B)?$/)
    if (!match) return null

    var value = parseFloat(match[1])
    var unit = match[2] || 'B'

    switch (unit) {
      case 'MB':
        return value * 1024 * 1024
      case 'KB':
        return value * 1024
      case 'B':
        return value
      default:
        return value
    }
  }

  function parseTargetRange(targetSizeStr, epsilonStr) {
    var targetSize = parseSize(targetSizeStr)
    var epsilonStr_clean = epsilonStr
      ? epsilonStr.replace(/^[+-]/, '')
      : epsilonStr
    var epsilon = parseSize(epsilonStr_clean) || 0
    var dir = epsilonStr ? epsilonStr.trim().charAt(0) : '-'

    if (dir === '-') {
      return [targetSize - epsilon, targetSize]
    } else if (dir === '+') {
      return [targetSize, targetSize + epsilon]
    } else {
      return [targetSize - epsilon, targetSize + epsilon]
    }
  }

  function checkInRange(actualSize, range) {
    var min = range[0]
    var max = range[1]
    if (actualSize < min) return -1
    if (actualSize > max) return 1
    return 0
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image()
      img.onload = function () {
        resolve(img)
      }
      img.onerror = reject
      img.src = URL.createObjectURL(file)
    })
  }

  function compressImage(img, quality, width, height) {
    var canvas = document.createElement('canvas')
    var ctx = canvas.getContext('2d')

    if (width && height) {
      canvas.width = width
      canvas.height = height
      ctx.drawImage(img, 0, 0, width, height)
    } else {
      canvas.width = img.width
      canvas.height = img.height
      ctx.drawImage(img, 0, 0)
    }

    return new Promise(function (resolve) {
      canvas.toBlob(
        function (blob) {
          resolve(blob)
        },
        'image/jpeg',
        quality
      )
    })
  }

  function binarySearchQuality(img, opts, targetRange, startTime) {
    return function (minQ, maxQ) {
      var left = minQ
      var right = maxQ
      var bestBlob = null
      var bestSize = Infinity
      var bestQuality = maxQ

      return new Promise(function (resolve, reject) {
        function step() {
          if (right - left > 0.01) {
            if (Date.now() - startTime > opts.timeout) {
              reject(new Error('压缩超时'))
              return
            }

            var mid = (left + right) / 2
            compressImage(img, mid).then(function (blob) {
              var size = blob.size
              var result = checkInRange(size, targetRange)

              if (result === 0) {
                resolve({ blob: blob, quality: mid })
                return
              }

              if (result > 0) {
                right = mid
              } else {
                left = mid
              }

              if (!bestBlob || size < bestSize) {
                bestBlob = blob
                bestSize = size
                bestQuality = mid
              }

              step()
            })
          } else {
            if (!bestBlob || checkInRange(bestSize, targetRange) !== 0) {
              compressImage(img, bestQuality).then(function (finalBlob) {
                resolve({ blob: finalBlob, quality: bestQuality })
              })
            } else {
              resolve({ blob: bestBlob, quality: bestQuality })
            }
          }
        }
        step()
      })
    }
  }

  function qualityCompress(img, opts, targetRange, startTime) {
    return new Promise(function (resolve) {
      compressImage(img, opts.initialQuality).then(function (initialBlob) {
        var initialResult = checkInRange(initialBlob.size, targetRange)

        if (initialResult === 0) {
          resolve({
            blob: initialBlob,
            quality: opts.initialQuality,
            method: 'quality'
          })
          return
        }

        var searchFn = binarySearchQuality(img, opts, targetRange, startTime)
        searchFn(opts.qualityMin, opts.qualityMax).then(function (result) {
          result.method = 'quality'
          resolve(result)
        })
      })
    })
  }

  function dimensionCompress(img, opts, targetRange, startTime) {
    return new Promise(function (resolve) {
      compressImage(img, opts.initialQuality).then(function (initialBlob) {
        var initialResult = checkInRange(initialBlob.size, targetRange)

        if (initialResult === 0) {
          resolve({
            blob: initialBlob,
            quality: opts.initialQuality,
            method: 'quality'
          })
          return
        }

        var width = img.width
        var height = img.height
        var maxDim = Math.max(width, height)
        var minDim = opts.minDimension

        if (maxDim <= minDim) {
          resolve({
            blob: initialBlob,
            quality: opts.initialQuality,
            method: 'quality'
          })
          return
        }

        var currentQuality = opts.initialQuality
        var bestBlob = initialBlob
        var bestSize = initialBlob.size
        var bestDimension = maxDim

        var left = minDim
        var right = maxDim

        function step() {
          if (right - left > opts.dimensionThreshold) {
            if (Date.now() - startTime > opts.timeout) {
              resolve({
                blob: bestBlob,
                quality: currentQuality,
                method: 'dimension'
              })
              return
            }

            var mid = Math.floor((left + right) / 2)
            var ratio = mid / maxDim
            var newWidth = Math.round(width * ratio)
            var newHeight = Math.round(height * ratio)

            compressImage(img, currentQuality, newWidth, newHeight).then(
              function (blob) {
                var size = blob.size
                var result = checkInRange(size, targetRange)

                if (result === 0) {
                  resolve({
                    blob: blob,
                    quality: currentQuality,
                    width: newWidth,
                    height: newHeight,
                    method: 'dimension'
                  })
                  return
                }

                if (result > 0) {
                  right = mid
                } else {
                  left = mid
                }

                if (size < bestSize) {
                  bestBlob = blob
                  bestSize = size
                  bestDimension = mid
                }

                step()
              }
            )
          } else {
            resolve({
              blob: bestBlob,
              quality: currentQuality,
              width: Math.round(width * (bestDimension / maxDim)),
              height: Math.round(height * (bestDimension / maxDim)),
              method: 'dimension'
            })
          }
        }
        step()
      })
    })
  }

  function autoCompress(img, opts, targetRange, startTime) {
    return new Promise(function (resolve) {
      compressImage(img, opts.initialQuality).then(function (initialBlob) {
        var initialResult = checkInRange(initialBlob.size, targetRange)

        if (initialResult === 0) {
          resolve({
            blob: initialBlob,
            quality: opts.initialQuality,
            method: 'quality'
          })
          return
        }

        var searchFn = binarySearchQuality(img, opts, targetRange, startTime)
        searchFn(COMPRESS_QUALITY.AUTO_MIN, opts.initialQuality)
          .then(function (result) {
            resolve(result)
          })
          .catch(function (e) {
            dimensionCompress(img, opts, targetRange, startTime).then(resolve)
          })
      })
    })
  }

  return function (file, options) {
    options = options || {}
    var opts = {
      targetSize: parseSize(options.targetSize || DEFAULT.TARGET_SIZE),
      epsilon:
        parseSize((options.epsilon || DEFAULT.EPSILON).replace(/^[+-]/, '')) ||
        0,
      epsilonDir: (options.epsilon || DEFAULT.EPSILON).trim().charAt(0) || '-',
      mode: options.mode || DEFAULT.MODE,
      timeout: options.timeout || DEFAULT.TIMEOUT,
      minDimension: options.minDimension || COMPRESS_DIMENSION.MIN,
      dimensionThreshold:
        options.dimensionThreshold || COMPRESS_DIMENSION.THRESHOLD,
      qualityMin: options.qualityMin || COMPRESS_QUALITY.MIN,
      qualityMax: options.qualityMax || COMPRESS_QUALITY.MAX,
      initialQuality: options.initialQuality || COMPRESS_QUALITY.INITIAL
    }

    var targetRange
    if (opts.epsilonDir === '-') {
      targetRange = [opts.targetSize - opts.epsilon, opts.targetSize]
    } else if (opts.epsilonDir === '+') {
      targetRange = [opts.targetSize, opts.targetSize + opts.epsilon]
    } else {
      targetRange = [
        opts.targetSize - opts.epsilon,
        opts.targetSize + opts.epsilon
      ]
    }
    console.log('opts: ', opts)

    var startTime = Date.now()

    return new Promise(function (resolve, reject) {
      loadImage(file)
        .then(function (img) {
          var originalSize = file.size
          var originalWidth = img.width
          var originalHeight = img.height

          var compressFn
          switch (opts.mode) {
            case COMPRESS_MODE.QUALITY:
              compressFn = qualityCompress
              break
            case COMPRESS_MODE.DIMENSION:
              compressFn = dimensionCompress
              break
            default:
              compressFn = autoCompress
          }

          compressFn(img, opts, targetRange, startTime)
            .then(function (result) {
              var compressedBlob = result.blob
              var compressedSize = compressedBlob.size

              if (result.width && result.height) {
                resolve({
                  filePath: file.name,
                  size: compressedSize,
                  width: result.width,
                  height: result.height,
                  originalSize: originalSize,
                  originalWidth: originalWidth,
                  originalHeight: originalHeight,
                  blob: function () {
                    return compressedBlob
                  },
                  base64: function () {
                    return new Promise(function (resolve) {
                      var reader = new FileReader()
                      reader.onload = function () {
                        resolve(reader.result)
                      }
                      reader.readAsDataURL(compressedBlob)
                    })
                  }
                })
              } else {
                loadImage(compressedBlob).then(function (resultImg) {
                  resolve({
                    filePath: file.name,
                    size: compressedSize,
                    width: resultImg.width,
                    height: resultImg.height,
                    originalSize: originalSize,
                    originalWidth: originalWidth,
                    originalHeight: originalHeight,
                    blob: function () {
                      return compressedBlob
                    },
                    base64: function () {
                      return new Promise(function (resolve) {
                        var reader = new FileReader()
                        reader.onload = function () {
                          resolve(reader.result)
                        }
                        reader.readAsDataURL(compressedBlob)
                      })
                    }
                  })
                })
              }
            })
            .catch(reject)
        })
        .catch(reject)
    })
  }
})()
