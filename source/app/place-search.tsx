'use client';

import Script from 'next/script';
import { useState, type FormEvent } from 'react';
import { weatherLocation as requestLocation } from '../lib/quick-answers';
import { kakaoSearchLink } from '../lib/place-recommendation';

const key = process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY;
type Place = {
  id: string;
  place_name: string;
  road_address_name?: string;
  address_name?: string;
  distance?: string;
};
type Maps = {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => object;
  services: {
    Places: new () => {
      keywordSearch(
        query: string,
        callback: (places: Place[], status: string) => void,
        options: { size: number; location?: object; radius?: number; sort?: string },
      ): void;
    };
    Status: { OK: string; ZERO_RESULT: string };
    SortBy: { DISTANCE: string };
  };
};

function searchPlaces(maps: Maps, query: string, coords?: GeolocationCoordinates) {
  return new Promise<Place[]>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('검색이 지연되고 있어요. 카카오맵에서 직접 확인해 보세요.')), 8000);
    try {
      new maps.services.Places().keywordSearch(query, (places, status) => {
        window.clearTimeout(timer);
        if (status === maps.services.Status.OK) resolve(places);
        else if (status === maps.services.Status.ZERO_RESULT) resolve([]);
        else reject(new Error('검색 결과를 가져오지 못했어요. 아래 링크로 카카오맵에서 직접 검색해 보세요.'));
      }, {
        size: 5,
        ...(coords ? {
          location: new maps.LatLng(Number(coords.latitude.toFixed(3)), Number(coords.longitude.toFixed(3))),
          radius: 3000, sort: maps.services.SortBy.DISTANCE,
        } : {}),
      });
    } catch {
      window.clearTimeout(timer);
      reject(new Error('카카오맵을 사용할 수 없어요. 아래 링크에서 검색해 보세요.'));
    }
  });
}

export default function PlaceSearch({ initialQuery, nearby }: { initialQuery: string; nearby: boolean }) {
  const [query, setQuery] = useState(initialQuery);
  const [maps, setMaps] = useState<Maps>();
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [error, setError] = useState('');

  async function search(nearby: boolean) {
    const term = query.trim();
    if (!maps || !term || busy) return;
    setError('');
    setResults([]);
    setSearched('');
    setBusy(true);
    try {
      let coords: GeolocationCoordinates | undefined;
      if (nearby) {
        try {
          coords = await requestLocation();
        } catch {
          setError('위치를 사용할 수 없어요. 동네나 역 이름을 입력하고 검색해 보세요.');
          return;
        }
      }
      setSearched(term);
      setResults(await searchPlaces(maps, term, coords));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '잠시 후 다시 검색해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(false);
  }

  const mapLink = kakaoSearchLink(query);
  return (
    <section className="chat-tool-controls" aria-label="카카오맵 장소 검색">
      {key && <Script id="kakao-maps" strategy="afterInteractive"
        src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&libraries=services&autoload=false`}
        onReady={() => {
          const sdk = (window as Window & { kakao?: { maps?: Maps } }).kakao?.maps;
          if (!sdk) {
            setError('카카오맵을 불러오지 못했어요. 아래 링크에서 검색해 보세요.');
            return;
          }
          sdk.load(() => {
            if (sdk.services?.Places) setMaps(sdk);
          });
        }}
        onError={() => setError('카카오맵 연결이 끊겼어요. 아래 링크에서 검색해 보세요.')} />}
      <form onSubmit={submit}>
        <label htmlFor="place-query">찾을 장소</label>
        <div className="row">
          <input id="place-query" value={query} maxLength={100} disabled={busy}
            placeholder="예: 성수역 약국" onChange={event => {
              setQuery(event.target.value);
              setSearched('');
              setResults([]);
            }} />
          {key && <button className={nearby ? 'secondary' : undefined} disabled={!maps || !query.trim() || busy}>검색</button>}
        </div>
      </form>
      {key && <>
        <p className="hint">내 주변 검색을 누르면 현재 위치를 카카오맵으로 보내요.</p>
        <button className="secondary" disabled={!maps || !query.trim() || busy} onClick={() => void search(true)}>내 주변 검색</button>
      </>}
      {busy && <p role="status">장소를 찾고 있어요.</p>}
      {error && <p role="alert">{error}</p>}
      {!busy && !error && searched && !results.length && <p>찾은 장소가 없어요. 검색어를 바꿔 보세요.</p>}
      {!!results.length && <ul className="history">
        {results.map(place => <li key={place.id}>
          <div><strong>{place.place_name}</strong><small>{place.road_address_name || place.address_name}</small></div>
          <div className="row">
            {place.distance && <span>{place.distance} m</span>}
            {/^[0-9]+$/.test(place.id) && <a className="underline" href={`https://place.map.kakao.com/${place.id}`}
              target="_blank" rel="noreferrer">카카오맵 상세</a>}
          </div>
        </li>)}
      </ul>}
      {query.trim() && <p className="mt-2"><a className="underline" href={mapLink}
        target="_blank" rel="noreferrer">카카오맵에서 직접 검색</a></p>}
    </section>
  );
}
