'use client';

import { useEffect, useRef, useState } from 'react';
import { gcj02ToWgs84, wgs84ToGcj02 } from '@/lib/geo';

interface MapPickerProps {
  lat: number | null;
  lng: number | null;
  radiusM: number;
  onChange: (lat: number | null, lng: number | null) => void;
  onRadiusChange?: (radiusM: number) => void;
  readonly?: boolean;
  height?: number;
}

type TileSource = 'amap' | 'osm';

export function MapPicker({
  lat,
  lng,
  radiusM,
  onChange,
  onRadiusChange,
  readonly = false,
  height = 260,
}: MapPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const markerRef = useRef<import('leaflet').Marker | null>(null);
  const circleRef = useRef<import('leaflet').Circle | null>(null);
  const tileLayerRef = useRef<import('leaflet').TileLayer | null>(null);
  const [tileSource, setTileSource] = useState<TileSource>('amap');
  const [mapReady, setMapReady] = useState(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let disposed = false;
    let mapInstance: import('leaflet').Map | null = null;

    async function init() {
      const L = (await import('leaflet')).default;
      if (disposed || !containerRef.current) return;

      // Ensure leaflet CSS is present once
      if (!document.getElementById('leaflet-css-cdn')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css-cdn';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      const initLat = lat ?? 39.9042;
      const initLng = lng ?? 116.4074;
      const displayCoord = tileSource === 'amap' ? wgs84ToGcj02(initLat, initLng) : { lat: initLat, lng: initLng };

      mapInstance = L.map(containerRef.current, {
        center: [displayCoord.lat, displayCoord.lng],
        zoom: lat !== null && lng !== null ? 15 : 11,
      });

      const url =
        tileSource === 'amap'
          ? 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}'
          : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

      const layer = L.tileLayer(url, {
        subdomains: tileSource === 'amap' ? ['1', '2', '3', '4'] : ['a', 'b', 'c'],
        maxZoom: 19,
        attribution: tileSource === 'amap' ? '高德底图' : 'OpenStreetMap',
      }).addTo(mapInstance);
      tileLayerRef.current = layer;

      const pinIcon = L.divIcon({
        className: 'vms-map-pin',
        html: '<div style="width:16px;height:16px;border-radius:50%;background:#1b6c80;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      if (lat !== null && lng !== null) {
        markerRef.current = L.marker([displayCoord.lat, displayCoord.lng], {
          icon: pinIcon,
          draggable: !readonly,
        }).addTo(mapInstance);

        if (!readonly) {
          markerRef.current.on('dragend', () => {
            const pos = markerRef.current?.getLatLng();
            if (!pos) return;
            const wgs = tileSource === 'amap' ? gcj02ToWgs84(pos.lat, pos.lng) : { lat: pos.lat, lng: pos.lng };
            onChangeRef.current(Number(wgs.lat.toFixed(6)), Number(wgs.lng.toFixed(6)));
          });
        }

        circleRef.current = L.circle([displayCoord.lat, displayCoord.lng], {
          radius: radiusM,
          color: '#1b6c80',
          fillColor: '#1b6c80',
          fillOpacity: 0.15,
          weight: 2,
        }).addTo(mapInstance);
      }

      if (!readonly) {
        mapInstance.on('click', (ev: import('leaflet').LeafletMouseEvent) => {
          const wgs =
            tileSource === 'amap'
              ? gcj02ToWgs84(ev.latlng.lat, ev.latlng.lng)
              : { lat: ev.latlng.lat, lng: ev.latlng.lng };
          onChangeRef.current(Number(wgs.lat.toFixed(6)), Number(wgs.lng.toFixed(6)));
        });
      }

      mapRef.current = mapInstance;
      setMapReady(true);
    }

    init();
    return () => {
      disposed = true;
      setMapReady(false);
      if (mapInstance) {
        mapInstance.remove();
        mapRef.current = null;
        markerRef.current = null;
        circleRef.current = null;
      }
    };
    // Re-init map only when tileSource or readonly changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileSource, readonly]);

  // Sync marker & circle when lat/lng/radiusM changes
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    let active = true;
    import('leaflet').then(({ default: L }) => {
      if (!active || !mapRef.current) return;
      if (lat === null || lng === null) {
        markerRef.current?.remove();
        circleRef.current?.remove();
        markerRef.current = null;
        circleRef.current = null;
        return;
      }
      const displayCoord = tileSource === 'amap' ? wgs84ToGcj02(lat, lng) : { lat, lng };
      const latlng: [number, number] = [displayCoord.lat, displayCoord.lng];

      if (!markerRef.current) {
        const pinIcon = L.divIcon({
          className: 'vms-map-pin',
          html: '<div style="width:16px;height:16px;border-radius:50%;background:#1b6c80;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });
        markerRef.current = L.marker(latlng, { icon: pinIcon, draggable: !readonly }).addTo(mapRef.current);
        if (!readonly) {
          markerRef.current.on('dragend', () => {
            const pos = markerRef.current?.getLatLng();
            if (!pos) return;
            const wgs = tileSource === 'amap' ? gcj02ToWgs84(pos.lat, pos.lng) : { lat: pos.lat, lng: pos.lng };
            onChangeRef.current(Number(wgs.lat.toFixed(6)), Number(wgs.lng.toFixed(6)));
          });
        }
      } else {
        markerRef.current.setLatLng(latlng);
      }

      if (!circleRef.current) {
        circleRef.current = L.circle(latlng, {
          radius: radiusM,
          color: '#1b6c80',
          fillColor: '#1b6c80',
          fillOpacity: 0.15,
          weight: 2,
        }).addTo(mapRef.current);
      } else {
        circleRef.current.setLatLng(latlng);
        circleRef.current.setRadius(radiusM);
      }

      mapRef.current.panTo(latlng, { animate: true });
    });
    return () => {
      active = false;
    };
  }, [lat, lng, radiusM, tileSource, mapReady, readonly]);

  function locateMe() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)));
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
          <span style={{ color: 'var(--muted)' }}>地图源：</span>
          <button
            type="button"
            className={`btn btn-sm ${tileSource === 'amap' ? 'primary' : ''}`}
            onClick={() => setTileSource('amap')}
          >
            国内底图(自动纠偏)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tileSource === 'osm' ? 'primary' : ''}`}
            onClick={() => setTileSource('osm')}
          >
            OSM(WGS-84)
          </button>
        </div>
        {!readonly ? (
          <button type="button" className="btn btn-sm" onClick={locateMe}>
            定位当前位置
          </button>
        ) : null}
      </div>

      <div
        ref={containerRef}
        style={{
          width: '100%',
          height,
          borderRadius: 8,
          border: '1px solid var(--border)',
          overflow: 'hidden',
          background: 'var(--raised)',
        }}
      />

      {!readonly ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          <div className="field">
            <label htmlFor="m-lat">纬度 (WGS-84)</label>
            <input
              id="m-lat"
              className="input"
              type="number"
              step="0.000001"
              placeholder="如 39.904200"
              value={lat ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                onChange(v === '' ? null : Number(v), lng);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="m-lng">经度 (WGS-84)</label>
            <input
              id="m-lng"
              className="input"
              type="number"
              step="0.000001"
              placeholder="如 116.407400"
              value={lng ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                onChange(lat, v === '' ? null : Number(v));
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="m-radius">有效半径 (米)</label>
            <input
              id="m-radius"
              className="input"
              type="number"
              min={20}
              max={50000}
              value={radiusM}
              onChange={(e) => onRadiusChange?.(Math.max(20, Math.min(50000, Number(e.target.value) || 200)))}
            />
          </div>
        </div>
      ) : null}
      <div className="count-note">
        {readonly
          ? `签到中心：${lat ?? '—'}, ${lng ?? '—'} · 有效半径 ${radiusM} 米`
          : '支持在地图上点击/拖拽标记签到中心，也可直接手动输入精确 WGS-84 经纬度坐标。'}
      </div>
    </div>
  );
}
