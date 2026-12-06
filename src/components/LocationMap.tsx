import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LocationMapProps {
  latitude: number;
  longitude: number;
  onChange: (lat: number, lng: number) => void;
}

const MAP_STYLE: google.maps.MapTypeStyle[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.highway', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.neighborhood', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', stylers: [{ color: '#a8c8e8' }] },
  { featureType: 'landscape.man_made', stylers: [{ color: '#f0f2f5' }] },
  { featureType: 'landscape.natural', stylers: [{ color: '#e8eef0' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5a6470' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#d8dde2' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#c8cfd6' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#b0b8c0' }] },
  { featureType: 'poi.park', stylers: [{ visibility: 'on' }, { color: '#c8dcc0' }] },
];

const leafletIcon = L.divIcon({
  className: 'pips-marker',
  html: `
    <div class="pips-marker-wrapper">
      <div class="pips-marker-pulse"></div>
      <div class="pips-marker-pin">
        <div class="pips-marker-dot"></div>
      </div>
    </div>
  `,
  iconSize: [32, 40],
  iconAnchor: [16, 40],
});

export function LocationMap({ latitude, longitude, onChange }: LocationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | L.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [mapStatus, setMapStatus] = useState<'loading' | 'google' | 'fallback'>('loading');

  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setMapStatus('fallback');
      return;
    }
    const loader = new Loader({ apiKey, libraries: ['places'] });
    loader.load().then(() => setMapStatus('google')).catch(() => setMapStatus('fallback'));
  }, []);

  useEffect(() => {
    if (mapStatus === 'loading' || !containerRef.current || mapInstanceRef.current) return;
    const el = containerRef.current;

    if (mapStatus === 'google') {
      const map = new google.maps.Map(el, {
        center: { lat: latitude, lng: longitude },
        zoom: 14,
        disableDefaultUI: true,
        zoomControl: true,
        gestureHandling: 'greedy',
        styles: MAP_STYLE,
        clickableIcons: false,
      });
      mapInstanceRef.current = map;

      const marker = new google.maps.Marker({
        position: { lat: latitude, lng: longitude },
        map,
        draggable: true,
        animation: google.maps.Animation.DROP,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#1a73e8',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        } as google.maps.Symbol,
      });
      markerRef.current = marker;

      marker.addListener('dragend', () => {
        const pos = marker.getPosition();
        if (pos) onChangeRef.current(pos.lat(), pos.lng());
      });

      map.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (e.latLng) {
          marker.setPosition(e.latLng);
          onChangeRef.current(e.latLng.lat(), e.latLng.lng());
        }
      });

      return () => {
        google.maps.event.clearInstanceListeners(marker);
        google.maps.event.clearInstanceListeners(map);
        marker.setMap(null);
        mapInstanceRef.current = null;
        markerRef.current = null;
      };
    } else {
      const map = L.map(el, {
        center: [latitude, longitude],
        zoom: 14,
        zoomControl: false,
        attributionControl: false,
        zoomSnap: 0.5,
        wheelZoom: true,
      });
      mapInstanceRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      setTimeout(() => map.invalidateSize(), 100);

      const marker = L.marker([latitude, longitude], {
        icon: leafletIcon,
        draggable: true,
      }).addTo(map);
      markerRef.current = marker;

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChangeRef.current(pos.lat, pos.lng);
      });

      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onChangeRef.current(e.latlng.lat, e.latlng.lng);
      });

      return () => {
        map.remove();
        mapInstanceRef.current = null;
        markerRef.current = null;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapStatus]);

  useEffect(() => {
    if (!mapInstanceRef.current || !markerRef.current || mapStatus === 'loading') return;
    if (mapStatus === 'google') {
      const pos = { lat: latitude, lng: longitude };
      (markerRef.current as google.maps.Marker).setPosition(pos);
      (mapInstanceRef.current as google.maps.Map).panTo(pos);
    } else {
      (markerRef.current as L.Marker).setLatLng([latitude, longitude]);
      (mapInstanceRef.current as L.Map).panTo([latitude, longitude]);
    }
  }, [latitude, longitude, mapStatus]);

  return (
    <div className="relative w-full h-52 rounded-2xl overflow-hidden border border-surface-200">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ background: '#e8ecf0' }}
      />
      {mapStatus === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-surface-100">
          <div className="animate-pulse text-sm text-surface-400">Chargement de la carte...</div>
        </div>
      )}
      {mapStatus === 'fallback' && (
        <div className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-b from-brand-600/5 via-transparent to-brand-600/10" />
      )}
    </div>
  );
}
