import { useAppearance } from '@jabiz/ui'
import type { Map as StreetsMap, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { postalText } from '../../qb/postal'
import { SPONSOR } from '../../messages'
import { ringsOf, type Area } from './areas'
import { PostalMap } from './PostalMap'

/**
 * The streets and the neighbourhoods' names under the areas: OpenStreetMap's data, served by OpenFreeMap (no account,
 * no key, free for commercial use, no promise of availability: `tools/quizbuks/postal-areas/README.md`). Only the
 * Sponsor's browser asks it, for the tiles of the place looked at; the host is in the Sponsor pages' connect-src. In
 * the dark appearance the same map is turned over (its own dark styles hardly show the neighbourhoods' names), so what
 * is drawn on it takes dark colours there too.
 */
const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const LABEL_FONT = ['Noto Sans Bold']

const degrees = ([x, y]: readonly [number, number]) => [x / 1e4, -y / 1e4] as [number, number]

function boundsOf(areas: readonly Area[], keys: readonly string[]): LngLatBoundsLike {
  const boxes = areas.filter((area) => keys.includes(area.key)).map((area) => area.box)
  return [degrees([Math.min(...boxes.map((b) => b.left)), Math.max(...boxes.map((b) => b.bottom))]),
    degrees([Math.max(...boxes.map((b) => b.right)), Math.min(...boxes.map((b) => b.top))])]
}

type Shapes = Extract<Parameters<GeoJSONSource['setData']>[0], { type: 'FeatureCollection' }>

const collection = (features: Shapes['features']): Shapes => ({ type: 'FeatureCollection', features })

/** Each ring is a polygon of its own: nearly every area is one outline, and a hole is another area's, drawn over it. */
const shapes = (areas: readonly Area[]) => collection(areas.map((area) => ({ type: 'Feature', properties: { key: area.key },
  geometry: { type: 'MultiPolygon', coordinates: ringsOf(area.path).map((ring) => [ring.map(degrees)]) } })))

const names = (areas: readonly Area[]) => collection(areas.map((area) => ({ type: 'Feature',
  properties: { key: area.key, name: postalText(area.key) }, geometry: { type: 'Point', coordinates: degrees([area.x, area.y]) } })))

const among = (keys: readonly string[]) => ['in', ['get', 'key'], ['literal', [...keys]]] as never

/**
 * The map beside the picker of 「邮编」, over the streets: drag it, zoom in and out; the chosen codes' areas are lit.
 * It only shows (the codes are ticked in the list). Until the streets are there, and wherever they cannot be had, the
 * plain outlines (`PostalMap`) stand in their place.
 */
export function StreetMap({ areas, listed, chosen }: { areas: readonly Area[]; listed: readonly string[]
  chosen: readonly string[] }) {
  const { t } = useTranslation(SPONSOR)
  const { resolved } = useAppearance()
  const holder = useRef<HTMLDivElement>(null)
  const first = useRef({ areas, listed })
  const [map, setMap] = useState<StreetsMap | null>(null)
  const [drawn, setDrawn] = useState(false)
  const framed = listed.join()

  useEffect(() => {
    first.current = { areas, listed }
  }, [areas, listed])

  useEffect(() => {
    if (typeof WebGL2RenderingContext === 'undefined') return
    let made: StreetsMap | undefined
    let gone = false
    void Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
      import('maplibre-gl/dist/maplibre-gl.css')]).then(([gl, worker]) => {
      if (gone || !holder.current) return
      gl.setWorkerUrl(worker.default)
      const streets = new gl.Map({ container: holder.current, style: STYLE, maxZoom: 17, dragRotate: false,
        pitchWithRotate: false, touchPitch: false, bounds: boundsOf(first.current.areas, first.current.listed),
        fitBoundsOptions: { padding: 14 }, attributionControl: { compact: true },
        locale: { 'Map.Title': t('publishing.audience.postal.map'), 'NavigationControl.ZoomIn': t('publishing.audience.postal.zoomIn'),
          'NavigationControl.ZoomOut': t('publishing.audience.postal.zoomOut'),
          'AttributionControl.ToggleAttribution': t('publishing.audience.postal.source') } })
      made = streets
      streets.touchZoomRotate.disableRotation()
      streets.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right')
      streets.once('style.load', () => {
        const dark = resolved === 'dark'
        const colour = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
        const strong = colour(dark ? '--primary-foreground' : '--primary')
        // Under the names of the streets and the neighbourhoods, so that they stay readable on a lit area.
        const under = streets.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
        streets.addSource('postal', { type: 'geojson', data: shapes([]) })
        streets.addSource('postal-names', { type: 'geojson', data: names([]) })
        streets.addLayer({ id: 'postal-lit', type: 'fill', source: 'postal', filter: among([]),
          paint: { 'fill-color': colour('--qb-leaf'), 'fill-opacity': 0.4 } }, under)
        streets.addLayer({ id: 'postal-outline', type: 'line', source: 'postal',
          paint: { 'line-color': colour(dark ? '--muted' : '--muted-foreground'), 'line-width': 1, 'line-opacity': 0.6 } }, under)
        streets.addLayer({ id: 'postal-lit-outline', type: 'line', source: 'postal', filter: among([]),
          paint: { 'line-color': strong, 'line-width': 2.5 } }, under)
        streets.addLayer({ id: 'postal-names', type: 'symbol', source: 'postal-names',
          layout: { 'text-field': ['get', 'name'], 'text-font': LABEL_FONT, 'text-size': 14 },
          paint: { 'text-color': strong, 'text-halo-color': colour(dark ? '--foreground' : '--card'), 'text-halo-width': 2 } })
        setMap(streets)
        streets.once('idle', () => setDrawn(true))
      })
    }).catch(() => undefined)
    return () => {
      gone = true
      setMap(null)
      setDrawn(false)
      made?.remove()
    }
  }, [resolved, t])

  useEffect(() => {
    map?.getSource<GeoJSONSource>('postal')?.setData(shapes(areas))
    map?.getSource<GeoJSONSource>('postal-names')?.setData(names(areas))
  }, [map, areas])

  useEffect(() => {
    map?.setFilter('postal-lit', among(chosen))
    map?.setFilter('postal-lit-outline', among(chosen))
  }, [map, chosen])

  // Another place typed: the map goes there. Ticking moves nothing, so that a place looked at stays in view.
  useEffect(() => {
    map?.fitBounds(boundsOf(first.current.areas, first.current.listed), { padding: 14, animate: false })
  }, [map, framed])

  return (
    <div className="relative aspect-6/5 w-full overflow-hidden rounded-lg" data-testid="audience-postal-map"
      data-streets={drawn}>
      <div ref={holder} className="size-full dark:hue-rotate-180 dark:invert" inert={!drawn} />
      {!drawn && <div className="bg-muted absolute inset-0 flex items-center"><PostalMap areas={areas} listed={listed} chosen={chosen} /></div>}
    </div>
  )
}
