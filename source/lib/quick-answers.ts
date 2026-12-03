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
      reject(new Error('위치 기능을 사용할 수 없어요. 날씨 앱에서 지역을 직접 찾아보세요.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => resolve(position.coords),
      error => reject(new Error(error.code === 1
        ? '위치 사용이 허용되지 않았어요. 브라우저 설정에서 허용하거나 날씨 앱에서 지역을 찾아보세요.'
        : '현재 위치를 찾지 못했어요. 기기의 위치 설정을 확인한 뒤 다시 시도해 주세요.')),
      { maximumAge: 0, timeout: 8000 },
    );
  });
}

export async function weatherAnswer(coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude'>) {
  const query = new URLSearchParams({
    latitude: coords.latitude.toFixed(2), longitude: coords.longitude.toFixed(2),
    daily: 'temperature_2m_min,temperature_2m_max,precipitation_probability_max',
    timezone: 'Asia/Seoul', forecast_days: '1',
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
  return `오늘 주변 날씨는 최저 ${Math.round(low)}°C, 최고 ${Math.round(high)}°C예요. 강수 확률은 최고 ${rain}%예요.`;
}
