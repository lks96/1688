import { authorized, privateHeaders } from '@/lib/runtime';
import { getBacktestAlerts } from '@/lib/long-history-data';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    if (!await authorized(request)) {
      return Response.json({ error: '请先输入访问密码' }, { status: 401, headers: privateHeaders });
    }
    const force = new URL(request.url).searchParams.get('refresh') === '1';
    return Response.json(await getBacktestAlerts(force), { headers: privateHeaders });
  } catch (error) {
    console.error('[backtest-alerts] load failed', error instanceof Error ? error.message : 'unknown error');
    return Response.json({ error: '暂时无法更新回测连败提示' }, { status: 503, headers: privateHeaders });
  }
}
