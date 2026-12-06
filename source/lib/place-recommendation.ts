export function isPlaceRecommendation(text: string) {
  return /추천/.test(text) &&
    /갈\s*만한\s*곳|가볼\s*만한\s*곳|맛집|식당|카페|관광|여행|산책|놀러/.test(text) &&
    !/카카오맵|지도에서|(?:내|현재\s*위치)\s*(?:주변|근처)|(?:지금\s*)?(?:여기|이\s*근처)\s*(?:주변|근처)/.test(text);
}

export function recommendationPlaces(answer: string, citations: readonly { at?: number }[]) {
  const headings = [...answer.matchAll(/^장소:[ \t]*([^\r\n]{2,100})$/gm)];
  if (headings.length < 1 || headings.length > 3 || answer.trimStart() !== answer.slice(headings[0].index)) return [];
  const places: string[] = [];
  for (const [index, heading] of headings.entries()) {
    const from = heading.index + heading[0].length;
    const until = headings[index + 1]?.index ?? answer.length;
    const name = heading[1].trim();
    if (!name || /https?:\/\/|[<>[\]]/.test(name) || !answer.slice(from, until).trim() ||
        !citations.some(citation => citation.at !== undefined && citation.at > from && citation.at <= until)) return [];
    places.push(name);
  }
  return places;
}

export function kakaoSearchLink(query: string) {
  return 'https://map.kakao.com/link/search/' + encodeURIComponent(query.trim());
}
