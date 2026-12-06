import { isPlaceRecommendation } from './place-recommendation';
import { appearances } from './appearance';

const namedAppearanceRequest = new RegExp(
  `(?:${Object.values(appearances).map(({ label }) => label).join('|')}|팬더|거북)로\\s*(?:바꿔|변경|변신)`,
);

export type ChatTool =
  | { kind: 'calendar'; action: 'view' | 'add' | 'edit' | 'delete'; period: 'week' | 'month' }
  | { kind: 'place'; query: string; nearby: boolean }
  | { kind: 'memory'; text?: string }
  | { kind: 'document'; action: 'create' | 'edit'; instruction: string }
  | { kind: 'backup'; action: 'export' | 'restore' }
  | { kind: 'growth'; action: 'name' | 'teach' | 'history' | 'appearance' };

export function chatTool(message: string): ChatTool | undefined {
  const text = message.trim();
  if (/^(?:내\s*기억|장기\s*기억|기억한\s*(?:내용|것)|저장한\s*취향)(?:\s*(?:보여\s*줘|관리해\s*줘|알려\s*줘))?[?!.\s]*$/.test(text)) {
    return { kind: 'memory' };
  }
  const memory = text.match(/^(?:달북이야[\s,]*)?(?:기억해\s*줘|기억해|내\s*취향\s*저장)(?:\s*[:：]\s*|\s+)?([\s\S]*)$/);
  if (memory) return { kind: 'memory', text: memory[1].trim().slice(0, 280) };
  if (/(?:백업|저장한 기록).*(?:복원|가져오|불러오)|기록.*복원/.test(text)) return { kind: 'backup', action: 'restore' };
  if (/^(?:암호화\s*)?백업(?:[?!.\s]*$|.*(?:해|만들|저장|내보내|다운로드))|기록.*백업/.test(text)) {
    return { kind: 'backup', action: 'export' };
  }
  if (/이름.*(?:바꾸|변경|바꿔)/.test(text)) return { kind: 'growth', action: 'name' };
  if (/(?:외형|캐릭터|모습).*(?:바꾸|변경|바꿔|선택|고르|꾸미)/.test(text) || namedAppearanceRequest.test(text)) {
    return { kind: 'growth', action: 'appearance' };
  }
  if (/(?:말투|답변 방식).*(?:가르치|설정|바꾸|변경|바꿔)|함께한 활동.*기록/.test(text)) return { kind: 'growth', action: 'teach' };
  if (/성장\s*(?:기록|이력|상태)|(?:너|달북이)(?:의|가)?\s*(?:취미|직업)/.test(text)) {
    return { kind: 'growth', action: 'history' };
  }
  if (/(?:구글\s*(?:독스|문서)|google\s*docs|문서)/i.test(text)) {
    if (/(?:수정|고쳐|다듬|편집)/.test(text)) return { kind: 'document', action: 'edit', instruction: text };
    if (/(?:만들|작성|초안|생성|써\s*줘)/.test(text)) return { kind: 'document', action: 'create', instruction: text };
  }
  if (/일정.*(?:삭제|지워|취소해)/.test(text)) return { kind: 'calendar', action: 'delete', period: 'week' };
  if (/일정.*(?:수정|변경|바꿔|옮겨)/.test(text)) return { kind: 'calendar', action: 'edit', period: 'week' };
  if (/(?:캘린더|일정).*(?:추가|등록|넣어)/.test(text)) return { kind: 'calendar', action: 'add', period: 'week' };
  if (/^(?:구글\s*)?캘린더[?!.\s]*$|(?:이번\s*주|이번\s*달|주간|월간|캘린더|일정).*?(?:일정|보여|알려|확인|조회)/.test(text)) {
    return { kind: 'calendar', action: 'view', period: /이번\s*달|월간/.test(text) ? 'month' : 'week' };
  }
  if (!isPlaceRecommendation(text) && /(?:찾아|검색|어디|추천|있어)/.test(text) && /(?:근처|주변|맛집|식당|카페|약국|병원|주차장|카카오맵)/.test(text)) {
    const nearby = /근처|주변/.test(text) && !/[^\s]+(?:역|동|구)\s*(?:근처|주변)/.test(text.replace(/(?:내|우리)\s*동네/g, ''));
    const query = text.replace(/^(?:현재\s*)?(?:내\s*)?(?:주변|근처)(?:에|의)?\s*/, '')
      .replace(/\s*(?:좀\s*)?(?:찾아(?:\s*줘)?|검색(?:해\s*줘)?|추천(?:해\s*줘)?|어디(?:야|예요)?|있어(?:요)?)[?.!\s]*$/, '').trim();
    return { kind: 'place', query: query.slice(0, 100), nearby };
  }
}

export function toolIntro(tool: ChatTool) {
  switch (tool.kind) {
    case 'calendar':
      if (tool.action === 'add') return '기존 캘린더에 넣을까요, 새 캘린더를 만들까요?';
      if (tool.action === 'edit') return '캘린더에서 바꿀 일정을 골라 주세요.';
      if (tool.action === 'delete') return '캘린더에서 지울 일정을 골라 주세요.';
      return 'Google 캘린더에서 일정을 확인해요.';
    case 'place': return tool.nearby ? '가까운 곳을 찾으려면 아래에서 위치 사용을 허용해 주세요.' : '카카오맵에서 찾아볼게요. 검색어를 확인하고 검색을 눌러 주세요.';
    case 'document': return tool.action === 'edit'
      ? '수정할 Google 문서와 문단을 골라 주세요. 반영 전에 수정안을 보여드릴게요.'
      : '어떤 문서를 만들까요? 초안을 확인한 뒤 저장 위치를 정할 수 있어요.';
    case 'backup': return tool.action === 'restore' ? '백업 파일과 암호를 선택해 주세요. 현재 기록을 교체하기 전에 한 번 더 확인해요.' : '백업에 사용할 암호를 정하면 지금 기록을 내려받을 수 있어요.';
    case 'growth':
      if (tool.action === 'appearance') return '어떤 모습으로 바꿀까요? 이름과 함께한 기억은 그대로예요.';
      return tool.action === 'name' ? '새 이름을 적어 주세요.' : tool.action === 'teach' ? '원하는 답변 방식이나 함께한 활동을 골라 주세요.' : '지금까지 함께한 기록이에요.';
    case 'memory': return '기억할 내용을 확인해 주세요.';
  }
}
