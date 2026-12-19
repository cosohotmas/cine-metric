/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Star,
  Ticket,
} from "lucide-react";
import {
  buildTheaterBookingLinks,
  inferBookingLinkForTheater,
} from "../utils/commerceAndTheaterLinks";

interface LatLng {
  lat: number;
  lng: number;
}

interface TheaterHubPreset {
  id: string;
  label: string;
  center: LatLng;
}

interface DiscoveredTheater {
  id: string;
  name: string;
  address: string;
  location: LatLng;
  rating: number | null;
  ratingCount: number | null;
  googleMapsUri: string | null;
  distanceMeters: number;
}

interface NearbyTheaterLocatorProps {
  movieTitle: string;
  compact?: boolean;
}

// Viewport starting points only (never synthetic theater data)
const HUB_PRESETS: TheaterHubPreset[] = [
  { id: "gangnam", label: "강남역", center: { lat: 37.4979, lng: 127.0276 } },
  { id: "hongdae", label: "홍대입구", center: { lat: 37.5572, lng: 126.9247 } },
  { id: "myeongdong", label: "명동·종로", center: { lat: 37.5636, lng: 126.985 } },
  { id: "jamsil", label: "잠실", center: { lat: 37.5133, lng: 127.1001 } },
  { id: "busan", label: "부산 서면", center: { lat: 35.1578, lng: 129.06 } },
  { id: "daegu", label: "대구 동성로", center: { lat: 35.8691, lng: 128.5956 } },
];

const MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
)?.trim() ?? "";

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

interface TheaterMarkerProps {
  theater: DiscoveredTheater;
  isSelected: boolean;
  zIndex: number;
  onSelect: (
    theater: DiscoveredTheater,
    marker: google.maps.marker.AdvancedMarkerElement
  ) => void;
}

const TheaterMarkerWithRef: React.FC<TheaterMarkerProps> = ({
  theater,
  isSelected,
  zIndex,
  onSelect,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <AdvancedMarker
      ref={markerRef}
      position={theater.location}
      title={theater.name}
      zIndex={zIndex}
      onClick={() => {
        if (marker) {
          onSelect(theater, marker);
        }
      }}
    >
      <Pin
        background={isSelected ? "#E0647B" : "#0EA5E9"}
        borderColor={isSelected ? "#FFF1F2" : "#E0F2FE"}
        glyphColor="#FFFFFF"
        scale={isSelected ? 1.18 : 1}
      />
    </AdvancedMarker>
  );
};

interface TheaterMapCanvasProps {
  center: LatLng;
  movieTitle: string;
  searchNonce: number;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onTheatersLoaded: (theaters: DiscoveredTheater[]) => void;
  onLoadingChange: (loading: boolean) => void;
  onErrorChange: (error: string | null) => void;
}

const TheaterMapCanvas: React.FC<TheaterMapCanvasProps> = ({
  center,
  movieTitle,
  searchNonce,
  selectedId,
  onSelectId,
  onTheatersLoaded,
  onLoadingChange,
  onErrorChange,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary("places");
  const apiStatus = useApiLoadingStatus();

  const [theaters, setTheaters] = useState<DiscoveredTheater[]>([]);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<DiscoveredTheater[]>;
  } | null>(null);

  const onTheatersLoadedRef = useRef(onTheatersLoaded);
  onTheatersLoadedRef.current = onTheatersLoaded;
  const onLoadingRef = useRef(onLoadingChange);
  onLoadingRef.current = onLoadingChange;
  const onErrorRef = useRef(onErrorChange);
  onErrorRef.current = onErrorChange;
  const onSelectIdRef = useRef(onSelectId);
  onSelectIdRef.current = onSelectId;

  const centerLat = Number(center.lat.toFixed(4));
  const centerLng = Number(center.lng.toFixed(4));
  const requestKey = `${centerLat},${centerLng}:${searchNonce}`;

  useEffect(() => {
    if (
      apiStatus === APILoadingStatus.AUTH_FAILURE ||
      apiStatus === APILoadingStatus.FAILED
    ) {
      window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
      onErrorRef.current(
        "Google 지도를 불러오지 못했습니다. 아래 예매 바로가기 또는 Google 지도 외부 검색을 이용해 주세요."
      );
      onLoadingRef.current(false);
    }
  }, [apiStatus]);

  useEffect(() => {
    if (!placesLib) return;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    onLoadingRef.current(true);
    onErrorRef.current(null);

    const runSearch = async (): Promise<DiscoveredTheater[]> => {
      const { Place, SearchNearbyRankPreference } = placesLib;
      const response = await Place.searchNearby({
        fields: [
          "id",
          "displayName",
          "location",
          "formattedAddress",
          "rating",
          "userRatingCount",
          "googleMapsURI",
          "businessStatus",
        ],
        locationRestriction: {
          center: { lat: centerLat, lng: centerLng },
          radius: 5000,
        },
        includedPrimaryTypes: ["movie_theater"],
        maxResultCount: 10,
        rankPreference: SearchNearbyRankPreference.DISTANCE,
        language: "ko",
        region: "kr",
      });

      const found: DiscoveredTheater[] = [];
      for (const place of response.places ?? []) {
        if (!place.location || !place.displayName) continue;
        const loc = {
          lat:
            typeof place.location.lat === "function"
              ? place.location.lat()
              : Number(place.location.lat),
          lng:
            typeof place.location.lng === "function"
              ? place.location.lng()
              : Number(place.location.lng),
        };
        if (!Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) continue;
        found.push({
          id: place.id || `${place.displayName}-${loc.lat}-${loc.lng}`,
          name: place.displayName,
          address: place.formattedAddress || "",
          location: loc,
          rating: typeof place.rating === "number" ? place.rating : null,
          ratingCount:
            typeof place.userRatingCount === "number"
              ? place.userRatingCount
              : null,
          googleMapsUri: place.googleMapsURI || null,
          distanceMeters: haversineMeters({ lat: centerLat, lng: centerLng }, loc),
        });
      }
      found.sort((a, b) => a.distanceMeters - b.distanceMeters);
      return found;
    };

    if (!inFlightRef.current || inFlightRef.current.key !== requestKey) {
      inFlightRef.current = {
        key: requestKey,
        promise: runSearch(),
      };
    }

    inFlightRef.current.promise
      .then((list) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        setTheaters(list);
        setSelectedMarker(null);
        onSelectIdRef.current(list[0]?.id ?? null);
        onTheatersLoadedRef.current(list);
        onLoadingRef.current(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("OVER_QUERY_LIMIT") ||
          msg.includes("QuotaExceeded")
        ) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
        onErrorRef.current(
          "주변 영화관 정보를 불러오지 못했습니다. 아래 극장 예매 또는 Google 지도 외부 검색을 이용해 주세요."
        );
        onLoadingRef.current(false);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, requestKey, centerLat, centerLng]);

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat: centerLat, lng: centerLng });
  }, [map, centerLat, centerLng]);

  const activeTheater = useMemo(
    () => theaters.find((t) => t.id === selectedId) ?? null,
    [theaters, selectedId]
  );

  useEffect(() => {
    if (map && activeTheater) {
      map.panTo(activeTheater.location);
    }
  }, [map, activeTheater]);

  const handleMarkerSelect = useCallback(
    (
      theater: DiscoveredTheater,
      marker: google.maps.marker.AdvancedMarkerElement
    ) => {
      setSelectedMarker(marker);
      onSelectIdRef.current(theater.id);
    },
    []
  );

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={{ lat: centerLat, lng: centerLng }}
      defaultZoom={13}
      gestureHandling="cooperative"
      mapTypeControl={false}
      streetViewControl={false}
      internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
      style={{ width: "100%", height: "100%" }}
    >
      {/* Current Search Center Marker */}
      <AdvancedMarker
        position={{ lat: centerLat, lng: centerLng }}
        title="검색 기준 위치"
        zIndex={10}
      >
        <div className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#34D399] shadow-[0_0_14px_rgba(52,211,153,0.75)]" />
      </AdvancedMarker>

      {/* Discovered Nearby Movie Theaters */}
      {theaters.map((theater, idx) => (
        <TheaterMarkerWithRef
          key={theater.id}
          theater={theater}
          isSelected={theater.id === selectedId}
          zIndex={theater.id === selectedId ? 1000 : 100 + idx}
          onSelect={handleMarkerSelect}
        />
      ))}

      {activeTheater && selectedMarker && (
        <InfoWindow
          anchor={selectedMarker}
          onCloseClick={() => {
            setSelectedMarker(null);
            onSelectId(null);
          }}
        >
          <div className="max-w-[230px] space-y-1 text-[#0F172A] text-xs p-0.5">
            <div className="font-bold text-sm leading-snug">{activeTheater.name}</div>
            {activeTheater.address && (
              <div className="text-[11px] text-[#475569] leading-snug">
                {activeTheater.address}
              </div>
            )}
            <div className="flex items-center gap-2 text-[11px] font-medium text-[#334155]">
              <span>거리 {formatDistance(activeTheater.distanceMeters)}</span>
              {activeTheater.rating !== null && (
                <span>· ★ {activeTheater.rating.toFixed(1)}</span>
              )}
            </div>
            <div className="pt-1 flex flex-wrap gap-2">
              {activeTheater.googleMapsUri && (
                <a
                  href={activeTheater.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0284C7] hover:underline"
                >
                  Google 지도 길찾기 ↗
                </a>
              )}
              <a
                href={inferBookingLinkForTheater(activeTheater.name, movieTitle).href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#E11D48] hover:underline"
              >
                {inferBookingLinkForTheater(activeTheater.name, movieTitle).label} ↗
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
};

export const NearbyTheaterLocator: React.FC<NearbyTheaterLocatorProps> = ({
  movieTitle,
  compact = false,
}) => {
  const [mapActive, setMapActive] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>("gangnam");
  const [center, setCenter] = useState<LatLng>(HUB_PRESETS[0].center);
  const [searchNonce, setSearchNonce] = useState(1);
  const [theaters, setTheaters] = useState<DiscoveredTheater[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isLoadingTheaters, setIsLoadingTheaters] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const bookingLinks = useMemo(
    () => buildTheaterBookingLinks(movieTitle),
    [movieTitle]
  );

  const handleRequestMyLocation = () => {
    setLocationNotice(null);
    setMapError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationNotice("브라우저에서 위치 정보 기능을 지원하지 않아 주요 상권으로 검색합니다.");
      setMapActive(true);
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setActivePresetId("gps");
        setCenter({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setSearchNonce((n) => n + 1);
        setMapActive(true);
      },
      () => {
        setIsLocating(false);
        setLocationNotice(
          "위치 권한이 허용되지 않았습니다. 아래 지역 버튼을 선택해 주변 영화관을 찾아보세요."
        );
        setMapActive(true);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
    );
  };

  const handleSelectHub = (preset: TheaterHubPreset) => {
    setLocationNotice(null);
    setMapError(null);
    setActivePresetId(preset.id);
    setCenter(preset.center);
    setSearchNonce((n) => n + 1);
    setMapActive(true);
  };

  const googleExternalSearchUrl = useMemo(() => {
    if (activePresetId === "gps") {
      return `https://www.google.com/maps/search/${encodeURIComponent("영화관")}/@${center.lat},${center.lng},14z`;
    }
    const preset = HUB_PRESETS.find((p) => p.id === activePresetId);
    const areaName = preset ? `${preset.label} 영화관` : "주변 영화관";
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(areaName)}`;
  }, [activePresetId, center.lat, center.lng]);

  return (
    <div className="rounded-2xl border border-[#38BDF8]/25 bg-[#0E1320]/90 p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>주변 영화관 찾기 · 실시간 극장 예매</span>
          </div>
          <p className="text-[11px] text-[#9AA6BD]">
            내 위치 또는 주요 상권 반경 5km 내 영화관 위치와 예매 바로가기를 한눈에 확인하세요.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRequestMyLocation}
            disabled={isLocating}
            className="cinema-cta-shimmer min-h-[44px] inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#34D399] to-[#38BDF8] px-4 py-2 text-xs font-bold text-[#051316] shadow-[0_6px_18px_rgba(56,189,248,0.28)] hover:brightness-110 active:scale-95 transition-all whitespace-nowrap disabled:opacity-60"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <span className="relative inline-flex h-3.5 w-3.5 items-center justify-center">
                <span
                  aria-hidden="true"
                  className="cinema-beacon-ring absolute inset-0 rounded-full bg-[#051316]/35"
                />
                <Navigation className="relative h-3.5 w-3.5" />
              </span>
            )}
            내 현재 위치로 찾기
          </button>

          {!mapActive && MAPS_API_KEY && (
            <button
              type="button"
              onClick={() => setMapActive(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3.5 py-1.5 text-xs font-semibold text-[#7DD3FC] hover:bg-[#38BDF8]/20 transition-colors whitespace-nowrap"
            >
              <Compass className="h-3.5 w-3.5" />
              지도 펼치기
            </button>
          )}
        </div>
      </div>

      {/* Quick District Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {HUB_PRESETS.map((preset) => {
          const active = mapActive && activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectHub(preset)}
              className={`min-h-[34px] shrink-0 rounded-lg border px-3 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? "border-[#38BDF8]/70 bg-[#38BDF8]/18 text-white font-semibold"
                  : "border-white/12 bg-white/[0.03] text-[#CBD5E1] hover:border-white/30 hover:text-white"
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <a
          href={googleExternalSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[34px] shrink-0 inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-1 text-[11px] font-medium text-[#7DD3FC] hover:border-[#38BDF8]/50 whitespace-nowrap"
        >
          <ExternalLink className="h-3 w-3" />
          Google 지도에서 열기
        </a>
      </div>

      {locationNotice && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
          {locationNotice}
        </div>
      )}

      {/* Interactive Google Maps Nearby Theater View */}
      {mapActive && MAPS_API_KEY && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            <div
              className={`${
                compact ? "h-[240px]" : "lg:col-span-7 h-[280px] sm:h-[320px]"
              } relative w-full overflow-hidden rounded-2xl border border-[#38BDF8]/30 bg-[#080B12]`}
            >
              <APIProvider apiKey={MAPS_API_KEY} language="ko" region="KR">
                <TheaterMapCanvas
                  center={center}
                  movieTitle={movieTitle}
                  searchNonce={searchNonce}
                  selectedId={selectedId}
                  onSelectId={setSelectedId}
                  onTheatersLoaded={setTheaters}
                  onLoadingChange={setIsLoadingTheaters}
                  onErrorChange={setMapError}
                />
              </APIProvider>

              {isLoadingTheaters && (
                <div className="pointer-events-none absolute inset-x-3 top-3 z-10 inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#38BDF8]/35 bg-[#0B0D15]/90 px-3 py-1.5 text-[11px] text-[#7DD3FC]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  반경 5km 내 영화관 검색 중…
                </div>
              )}
            </div>

            {/* Discovered Real Theaters List */}
            <div
              className={`${
                compact ? "max-h-[240px]" : "lg:col-span-5 max-h-[320px]"
              } flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden`}
            >
              <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5 text-[11px]">
                <span className="font-semibold text-white">
                  탐색된 주변 영화관 ({theaters.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMapError(null);
                    setSearchNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1 text-[#7DD3FC] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  재검색
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/10">
                {mapError ? (
                  <div className="p-4 text-xs text-[#F5A88C] space-y-2">
                    <p>{mapError}</p>
                    <a
                      href={googleExternalSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#7DD3FC] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Google 지도에서 직접 찾기
                    </a>
                  </div>
                ) : isLoadingTheaters && theaters.length === 0 ? (
                  <div className="p-4 space-y-2.5">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-12 rounded-lg bg-white/[0.05] animate-pulse"
                      />
                    ))}
                  </div>
                ) : theaters.length === 0 ? (
                  <div className="p-4 text-xs text-[#9AA6BD] space-y-2">
                    <p>선택한 반경 5km 내에 등록된 영화관 결과가 없습니다.</p>
                    <p className="text-[11px]">
                      다른 상권을 선택하거나 아래 예매 사이트에서 상영관을 확인해 보세요.
                    </p>
                  </div>
                ) : (
                  theaters.map((theater) => {
                    const active = theater.id === selectedId;
                    const booking = inferBookingLinkForTheater(
                      theater.name,
                      movieTitle
                    );
                    return (
                      <div
                        key={theater.id}
                        className={`p-3 transition-colors ${
                          active ? "bg-[#38BDF8]/12" : "hover:bg-white/[0.04]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(theater.id)}
                          className="w-full text-left space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-white leading-snug">
                              {theater.name}
                            </span>
                            <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-[#34D399]">
                              {formatDistance(theater.distanceMeters)}
                            </span>
                          </div>
                          {theater.address && (
                            <p className="text-[11px] text-[#9AA6BD] line-clamp-1">
                              {theater.address}
                            </p>
                          )}
                        </button>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono-tabular text-[#F5C068] flex items-center gap-1">
                            {theater.rating !== null ? (
                              <>
                                <Star className="h-3 w-3 fill-[#F5C068] text-[#F5C068]" />
                                {theater.rating.toFixed(1)}
                                {theater.ratingCount !== null && (
                                  <span className="text-[#9AA6BD]">
                                    ({theater.ratingCount.toLocaleString()})
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-[#9AA6BD]">영화관</span>
                            )}
                          </span>

                          <div className="flex items-center gap-2.5">
                            {theater.googleMapsUri && (
                              <a
                                href={theater.googleMapsUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#7DD3FC] hover:underline"
                              >
                                길찾기
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            <a
                              href={booking.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#F5A88C] hover:underline"
                            >
                              {booking.label}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#9AA6BD]">
            <span>
              위치 정보는 주변 영화관 검색 목적으로만 일시 사용되며 서버에 저장되지 않습니다.
            </span>
            <a
              href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#7DD3FC] hover:underline"
            >
              Google 지도 약관
            </a>
          </div>
        </div>
      )}

      {mapActive && !MAPS_API_KEY && (
        <div className="rounded-xl border border-white/12 bg-white/[0.03] p-3.5 text-xs text-[#CBD5E1] flex flex-wrap items-center justify-between gap-2">
          <span>
            실시간 인앱 지도를 사용하려면 `VITE_GOOGLE_MAPS_API_KEY` 설정이 필요합니다. 아래 예매 및 Google 지도 바로가기는 즉시 이용할 수 있습니다.
          </span>
          <a
            href={googleExternalSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#7DD3FC] hover:underline"
          >
            Google 지도에서 주변 영화관 보기
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Official Korean Cinema Booking Deep Links Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10">
        {bookingLinks.map((brand, idx) => (
          <a
            key={brand.id}
            href={brand.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ "--stagger-idx": idx } as React.CSSProperties}
            className="cinema-stagger-item group min-h-[54px] flex items-center justify-between gap-2 rounded-xl border border-white/14 bg-gradient-to-br from-white/[0.05] to-white/[0.02] px-3 py-2.5 text-left hover:border-[#38BDF8]/65 hover:bg-white/[0.08] active:scale-[0.98] transition-all"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Ticket
                  className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:scale-110"
                  style={{ color: brand.accentColor }}
                />
                <span className="truncate">{brand.name}</span>
              </div>
              <div className="text-[10px] text-[#9AA6BD] truncate mt-0.5">
                {brand.tagline}
              </div>
            </div>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#9AA6BD] group-hover:text-[#7DD3FC] transition-transform group-hover:translate-x-0.5" />
          </a>
        ))}
      </div>
    </div>
  );
};
