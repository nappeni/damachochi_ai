const seoulDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'full', timeZone: 'Asia/Seoul' });
const numbers = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 });

export function todayAnswer(now = new Date()) {
  return `한국 시간으로 오늘은 ${seoulDate.format(now)}이에요.`;
}

export function calculate(expression: string) {
  const input = expression.replaceAll(/\s/g, '').replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-');
  if (input.length > 120 || !/^[\d.+*/()\-]+$/.test(input)) throw new Error('예를 들어 (12 + 8) × 3처럼 식을 적어 주세요.');
  let index = 0;
  function value(): number {
    const token = input[index];
    if (token === '-' || token === '+') {
      index++;
      return (token === '-' ? -1 : 1) * value();
    }
    if (token === '(') {
      index++;
      const result = sum();
      if (input[index++] !== ')') throw new Error('괄호가 맞는지 확인해 주세요.');
      return result;
    }
    const match = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(input.slice(index));
    if (!match) throw new Error('숫자와 연산 기호를 확인해 주세요.');
    index += match[0].length;
    return Number(match[0]);
  }
  function product() {
    let result = value();
    while (input[index] === '*' || input[index] === '/') {
      const operator = input[index++];
      const right = value();
      if (operator === '/' && right === 0) throw new Error('0으로 나눌 수 없어요. 나누는 수를 바꿔 주세요.');
      result = operator === '*' ? result * right : result / right;
    }
    return result;
  }
  function sum() {
    let result = product();
    while (input[index] === '+' || input[index] === '-') {
      const operator = input[index++];
      const right = product();
      result = operator === '+' ? result + right : result - right;
    }
    return result;
  }
  const result = sum();
  if (index !== input.length || !Number.isFinite(result)) throw new Error('식을 확인하고 다시 적어 주세요.');
  return Object.is(result, -0) ? 0 : result;
}

const currencies: Record<string, string> = {
  달러: 'USD', 원: 'KRW', 엔: 'JPY', 엔화: 'JPY', 유로: 'EUR', 위안: 'CNY', 위안화: 'CNY', 파운드: 'GBP',
};
const currencyPattern = '(달러|엔화|위안화|유로|파운드|위안|원|엔|[A-Za-z]{3})';

export function parseConversion(text: string) {
  const match = new RegExp('^\\s*([0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?)\\s*' + currencyPattern +
    '\\s*(?:를|을|에서|→|->|to)?\\s*' + currencyPattern +
    '\\s*(?:으로|로)?\\s*(?:환산|환전|변환|얼마|계산)?\\s*(?:해\\s*줘|인가요?|야)?[?!.\\s]*$', 'i').exec(text);
  if (!match) return undefined;
  const amount = Number(match[1].replaceAll(',', ''));
  const from = currencies[match[2]] ?? match[2].toUpperCase();
  const to = currencies[match[3]] ?? match[3].toUpperCase();
  return Number.isFinite(amount) ? { amount, from, to } : undefined;
}

export async function exchangeAnswer({ amount, from, to }: NonNullable<ReturnType<typeof parseConversion>>) {
  const money = (value: number, code: string) => new Intl.NumberFormat('ko-KR', {
    style: 'currency', currency: code, currencyDisplay: 'code',
  }).format(value);
  if (from === to) return `${money(amount, from)}이에요.`;
  const response = await fetch(`https://api.frankfurter.dev/v2/rate/${from}/${to}`, {
    signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('환율을 가져오지 못했어요. 통화 이름을 확인하거나 잠시 후 다시 요청해 주세요.');
  const data = await response.json();
  if (data.base !== from || data.quote !== to || !Number.isFinite(data.rate) || data.rate <= 0 ||
      !Number.isFinite(amount * data.rate) || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
    throw new Error('환율을 확인하지 못했어요. 잠시 후 다시 요청해 주세요.');
  }
  return `${money(amount, from)}는 약 ${money(amount * data.rate, to)}예요.\n${data.date} 기준 · Frankfurter`;
}

export function calculationAnswer(text: string) {
  const expression = text.replace(/\s*(?:=\s*\?|=|계산(?:해\s*줘)?\??|얼마(?:야)?\??|\?)\s*$/, '').trim();
  if (!/^[\d\s.+*/()×÷−-]+$/.test(expression) || !/[+*/×÷-]|−/.test(expression)) return undefined;
  return `답은 ${numbers.format(calculate(expression))}이에요.`;
}

export function weatherLocation() {
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('위치 기능을 사용할 수 없어요. “부산 날씨”처럼 지역을 알려 주세요.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords),
      error => reject(new Error(error.code === 1
        ? '위치 사용이 허용되지 않았어요. “부산 날씨”처럼 지역을 알려 주세요.'
        : '현재 위치를 찾지 못했어요. 기기의 위치 설정을 확인한 뒤 다시 시도해 주세요.')),
      { maximumAge: 0, timeout: 8000 },
    );
  });
}

type WeatherRequest = { kind: 'nearby' | 'clarify' } | { kind: 'place'; name: string };

export function weatherRequest(message: string): WeatherRequest | undefined {
  const text = message.replace(/^달북이야[\s,]*/, '').trim();
  if (!text.includes('날씨') || /내일|모레|어제|다음\s*주|주간/.test(text)) return;
  const [before, after] = text.split('날씨', 2);
  if (!/^(?:\s*(?:는|가|를|좀|오늘|어때(?:요)?|알려\s*줘(?:요)?|알려\s*줄래(?:요)?|검색해\s*줘|확인해\s*줘|보여\s*줘(?:요)?|어떤가요|어떻게\s*돼(?:요)?))*[?.!\s]*$/.test(after)) {
    return { kind: 'clarify' };
  }
  const region = before.replace(/오늘(?:의|은)?\s*/g, '').trim();
  if (!region || /^(?:(?:내|우리|현재)\s*)?(?:위치(?:\s*주변)?|주변|근처|동네|여기)$/.test(region) ||
      /^(?:지금|오늘|현재)$/.test(region)) return { kind: 'nearby' };
  const name = region.replace(/(?:에서|의)$/, '').trim();
  return /^[가-힣A-Za-z]{2,20}(?:[ ,]+[가-힣A-Za-z]{2,20}){0,2}$/.test(name)
    ? { kind: 'place', name } : { kind: 'clarify' };
}

const cityNames: Readonly<Record<string, string>> = {
  서울: '서울특별시', 부산: '부산광역시', 인천: '인천광역시', 대구: '대구광역시',
  대전: '대전광역시', 광주: '광주광역시', 울산: '울산광역시', 세종: '세종특별자치시',
  busan: '부산광역시', seoul: '서울특별시',
};
type WeatherPlace = { name: string; admin1?: string; country?: string; latitude: number; longitude: number };

export async function placeWeather(name: string) {
  const key = name.toLowerCase();
  const qualifiedName = Object.hasOwn(cityNames, key) ? cityNames[key] : name;
  const query = new URLSearchParams({ name: qualifiedName, language: 'ko', count: '10' });
  if (/(?:특별시|광역시|특별자치시)$/.test(qualifiedName)) query.set('countryCode', 'KR');
  const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + query, {
    signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('지역을 찾는 데 문제가 생겼어요. 잠시 후 다시 시도해 주세요.');
  const { results = [] } = await response.json() as { results?: WeatherPlace[] };
  const locations = results.filter(result => typeof result.name === 'string' &&
    Number.isFinite(result.latitude) && Number.isFinite(result.longitude));
  const exact = locations.filter(result => result.name.toLowerCase() === qualifiedName.split(',')[0].trim().toLowerCase());
  const matches = exact.length ? exact : locations;
  if (!matches.length) throw new Error('그 지역을 찾지 못했어요. “부산광역시 날씨”처럼 도시 이름을 적어 주세요.');
  if (matches.length > 1) {
    const examples = [...new Set(matches.map(place => place.admin1 || place.country).filter(Boolean))].slice(0, 3);
    throw new Error(examples.length
      ? `비슷한 이름의 지역이 있어요. ${examples.join('·')} 중 어디인지 “${name}, ${examples[0]} 날씨”처럼 알려 주세요.`
      : '비슷한 이름의 지역이 있어요. 도시와 도·국가 이름을 같이 적어 주세요.');
  }
  const [place] = matches;
  return weatherAnswer(place, place.name, 'auto');
}

export async function weatherAnswer(
  coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude'>,
  place?: string,
  timeZone = 'Asia/Seoul',
) {
  const query = new URLSearchParams({
    latitude: coords.latitude.toFixed(2), longitude: coords.longitude.toFixed(2),
    daily: 'temperature_2m_min,temperature_2m_max,precipitation_probability_max',
    timezone: timeZone, forecast_days: '1',
  });
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + query, {
    signal: AbortSignal.timeout(8000), cache: 'no-store',
  });
  if (!response.ok) throw new Error('날씨를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  const { daily } = await response.json();
  const low = daily?.temperature_2m_min?.[0];
  const high = daily?.temperature_2m_max?.[0];
  const rain = daily?.precipitation_probability_max?.[0];
  if (!Number.isFinite(low) || !Number.isFinite(high) || !Number.isFinite(rain)) {
    throw new Error('오늘 날씨를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const date = typeof daily.time?.[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(daily.time[0]) ? ` (${daily.time[0]})` : '';
  return `오늘 ${place ?? '주변'} 날씨${date}는 최저 ${Math.round(low)}°C, 최고 ${Math.round(high)}°C예요. 강수 확률은 최고 ${rain}%예요.`;
}
