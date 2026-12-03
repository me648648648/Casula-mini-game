// 文字格斗游戏 · Worker 版
// 用法：Cloudflare 后台 → 你的 Worker → 右上角「编辑代码」→ 全选删掉 → 粘贴本文件 → 部署
// 前提：设置里已经绑定 KV 命名空间，变量名 SCORES；静态资源绑定名默认是 ASSETS

const KEY_PREFIX = 'p:';
const TOP_N = 5;
const MAX_NAME = 16;
const MAX_WINS = 9999;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/leaderboard') {
      return handleLeaderboard(request, env);
    }

    if (!env.ASSETS) {
      return new Response('缺少 ASSETS 绑定，请检查静态资源设置', { status: 500 });
    }
    return env.ASSETS.fetch(request);
  }
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

async function topBoard(env) {
  const list = await env.SCORES.list({ limit: 1000 });
  const rows = list.keys.map(function (k) {
    const meta = k.metadata || {};
    return {
      name: meta.name || decodeURIComponent(k.name.slice(KEY_PREFIX.length)),
      wins: typeof meta.wins === 'number' ? meta.wins : 0
    };
  });
  rows.sort(function (a, b) {
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.name.localeCompare(b.name);
  });
  return rows.slice(0, TOP_N);
}

async function handleLeaderboard(request, env) {
  if (!env.SCORES) {
    return json({ ok: false, error: 'missing_kv_binding' }, 500);
  }

  if (request.method === 'GET') {
    const board = await topBoard(env);
    return json({ ok: true, board: board });
  }

  if (request.method === 'POST') {
    let data;
    try {
      data = await request.json();
    } catch (e) {
      return json({ ok: false, error: 'bad_json' }, 400);
    }

    const name = String((data && data.name) || '').trim();
    const wins = Number(data && data.wins);

    if (!name || name.length > MAX_NAME) {
      return json({ ok: false, error: 'bad_name' }, 400);
    }
    if (!Number.isFinite(wins) || wins < 0 || wins > MAX_WINS || Math.floor(wins) !== wins) {
      return json({ ok: false, error: 'bad_wins' }, 400);
    }

    const key = KEY_PREFIX + encodeURIComponent(name);
    const prev = await env.SCORES.get(key, 'json');

    if (!prev || wins > prev.wins) {
      await env.SCORES.put(
        key,
        JSON.stringify({ name: name, wins: wins, at: Date.now() }),
        { metadata: { name: name, wins: wins } }
      );
    }

    const board = await topBoard(env);
    let rank = 0;
    for (let i = 0; i < board.length; i++) {
      if (board[i].name === name) { rank = i + 1; break; }
    }

    return json({ ok: true, board: board, rank: rank });
  }

  return json({ ok: false, error: 'method_not_allowed' }, 405);
}
