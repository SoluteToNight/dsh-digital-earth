/**
 * format.js — authored module of the Digital Earth client half.
 *
 * Motion-move target of the v1.x client.js monolith: the artifact is rebuilt with
 * `npm run build:client` and client.js is never edited by hand.
 */
import { t } from './i18n.js'

    //#region helpers ----------------------------------------------------------

    const message = (error) => (error instanceof Error ? error.message : String(error))
    // Tool results are model-facing: never leak a process token that guards a
    // local file route. Two shapes reach this page:
    //   - this plugin's own 16-char base64url token in `/api/3dviewer/(tiles|files)/`;
    //   - a sibling plugin's long token anywhere under its `/api/<plugin>/` prefix
    //     (a layer loaded through the extension service keeps that URL verbatim,
    //     and `earth_scene status` / `list` / `load` echo it back).
    // Long opaque segments are replaced by `<token>`; route ids keep their shape
    // so ordinary links (`.../outputs/<runid>/file.png`, UUIDs, timestamps) stay
    // readable. No sibling route prefix is hardcoded here on purpose.
    const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    // `run_…`, `layer-…`: an id is a SHORT lowercase word plus a machine-id
    // suffix (a UUID or >=16 hex), nothing more. "Any lowercase segment with a
    // separator" would exempt real tokens too — `randomBytes(n).toString('base64url')`
    // starts lowercase and carries `-`/`_`; measured ~3% of 43-char tokens.
    // A mixed-case / base64 payload stays opaque even behind a word prefix.
    const ID_SEGMENT = /^[a-z][a-z0-9]{0,15}[_-](?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{16,})$/
    const HEX_TOKEN_SEGMENT = /^[0-9a-fA-F]{32,}$/
    const B64URL_TOKEN_SEGMENT = /^[A-Za-z0-9_-]{32,}$/
    const looksLikeToken = (segment) =>
      HEX_TOKEN_SEGMENT.test(segment) ||
      (B64URL_TOKEN_SEGMENT.test(segment) && !UUID_SEGMENT.test(segment) && !ID_SEGMENT.test(segment))
    const redactApiPath = (value) => {
      const marker = '/api/'
      const start = value.indexOf(marker)
      if (start < 0) return value
      const head = value.slice(0, start + marker.length)
      const rest = value.slice(start + marker.length)
      // Only path segments are inspected: a query/hash suffix is kept verbatim.
      const suffixAt = rest.search(/[?#]/)
      const path = suffixAt < 0 ? rest : rest.slice(0, suffixAt)
      const suffix = suffixAt < 0 ? '' : rest.slice(suffixAt)
      // segments[0] is the plugin name itself; tokens sit in the later segments.
      const redacted = path
        .split('/')
        .map((segment, index) => (index > 0 && looksLikeToken(segment) ? '<token>' : segment))
      return head + redacted.join('/') + suffix
    }
    const redactUrl = (value) =>
      typeof value === 'string'
        ? redactApiPath(value.replace(/\/api\/3dviewer\/(tiles|files)\/[^/]+\//g, '/api/3dviewer/$1/<token>/'))
        : value
    const b64url = (value) => {
      const bytes = new TextEncoder().encode(value)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }
    const formatValue = (value) => {
      const text = typeof value === 'string' ? value : JSON.stringify(value) ?? String(value)
      return text.length > 200 ? `${text.slice(0, 200)}…` : text
    }
    const formatBytes = (value) => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '–'
      if (value >= 1 << 30) return `${(value / (1 << 30)).toFixed(2)} GB`
      if (value >= 1 << 20) return `${(value / (1 << 20)).toFixed(1)} MB`
      if (value >= 1 << 10) return `${(value / 1024).toFixed(0)} KB`
      return `${value} B`
    }
    const formatCount = (value) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '–'
      if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`
      if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`
      return String(value)
    }
    const formatDistance = (meters) =>
      meters >= 1000 ? `${(meters / 1000).toFixed(3)} km` : `${meters.toFixed(2)} m`
    const formatArea = (squareMeters) =>
      squareMeters >= 1e6
        ? `${(squareMeters / 1e6).toFixed(3)} km²`
        : squareMeters >= 1e4
          ? `${(squareMeters / 1e4).toFixed(2)} ${t('unit.hectare')}`
          : `${squareMeters.toFixed(1)} m²`
    const formatHeight = (meters) =>
      Math.abs(meters) >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters.toFixed(1)} m`

    /** Escape user/scene text for the self-contained report HTML. */
    const escapeHtml = (value) =>
      String(value).replace(/[&<>"']/g, (character) => {
        switch (character) {
          case '&':
            return '&amp;'
          case '<':
            return '&lt;'
          case '>':
            return '&gt;'
          case '"':
            return '&quot;'
          default:
            return '&#39;'
        }
      })

    /** Base64-encode a binary screenshot for embedding in the report HTML. */
    const arrayBufferToBase64 = (buffer) => {
      const bytes = new Uint8Array(buffer)
      let binary = ''
      const chunk = 0x8000
      for (let index = 0; index < bytes.length; index += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
      }
      return btoa(binary)
    }

    function geodesicLength(Cesium, points) {
      let total = 0
      for (let index = 1; index < points.length; index += 1) {
        const left = Cesium.Cartographic.fromCartesian(points[index - 1])
        const right = Cesium.Cartographic.fromCartesian(points[index])
        total += new Cesium.EllipsoidGeodesic(left, right).surfaceDistance
      }
      return total
    }

    function planarArea(Cesium, points) {
      if (points.length < 3) return 0
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(points[0])
      const inverse = Cesium.Matrix4.inverseTransformation(enu, new Cesium.Matrix4())
      const local = points.map((point) => Cesium.Matrix4.multiplyByPoint(inverse, point, new Cesium.Cartesian3()))
      let sum = 0
      for (let index = 0; index < local.length; index += 1) {
        const current = local[index]
        const next = local[(index + 1) % local.length]
        sum += current.x * next.y - next.x * current.y
      }
      return Math.abs(sum) / 2
    }

    const clone = (value) => JSON.parse(JSON.stringify(value))
    //#endregion helpers

export { message, redactUrl, b64url, formatValue, formatBytes, formatCount, formatDistance, formatArea, formatHeight, escapeHtml, arrayBufferToBase64, geodesicLength, planarArea, clone }
