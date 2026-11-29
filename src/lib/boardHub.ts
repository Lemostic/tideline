/**
 * 看板管理聚合层（V0.19.0）。
 *
 * 「全部看板」页面从「一排卡片」升级成真正的管理面板，需要回答四个问题：
 * 1. 每个看板现在怎么样？—— 任务构成、完成率、逾期、积压、投入工时。
 * 2. 哪些看板该关注？—— 停滞（久未更新）、堆积（逾期多）、空板、零进展。
 * 3. 看板之间怎么比？—— 统一口径的排行与构成占比。
 * 4. 我要看哪一部分？—— 搜索、筛选、排序、分组。
 *
 * 全部是纯函数：只读快照，不发请求、不写库、不依赖 React，
 * 这样口径可以单测锁死，页面只负责渲染。
 *
 * 口径约定（与仪表盘、看板集页保持一致）：
 * - 任务数只统计主任务（parentCardId === null），子任务不重复计数；
 * - 完成率 = 已完成主任务 / 主任务总数；
 * - 逾期 = 未完成且截止日期早于今天；
 * - 积压 = 未完成且已挂了超过阈值天数（陈旧任务）。
 */

import { toDateKey, type WeekStart } from '@/lib/date';
import type { Board, BoardSet, Card, List } from '@/lib/types';

/** 陈旧任务阈值：未完成且超过多少天算积压。 */
export const BOARD_STALE_DAYS = 30;

/** 停滞看板阈值：多少天没有动静算「停滞」。 */
export const BOARD_IDLE_DAYS = 14;

/** 看板管理的筛选维度。 */
export type BoardFilterKey =
  | 'all'
  | 'starred'
  | 'active'
  | 'idle'
  | 'overdue'
  | 'empty'
  | 'done';

/** 看板管理的排序维度。 */
export type BoardSortKey =
  | 'updated-desc'
  | 'updated-asc'
  | 'title-asc'
  | 'tasks-desc'
  | 'overdue-desc'
  | 'progress-desc'
  | 'progress-asc';

export interface BoardFilterMeta {
  key: BoardFilterKey;
  label: string;
  /** 该筛选下的看板数量 */
  count: number;
}

export interface BoardSortOption {
  key: BoardSortKey;
  label: string;
}

/** 单个看板的完整画像。 */
export interface BoardInsight {
  board: Board;
  /** 看板列数 */
  listCount: number;
  /** 主任务总数 */
  total: number;
  /** 已完成主任务数 */
  completed: number;
  /** 未完成主任务数 */
  open: number;
  /** 已逾期未完成 */
  overdue: number;
  /** 本周内到期（未完成） */
  dueThisWeek: number;
  /** 陈旧未完成（积压） */
  stale: number;
  /** 完成率 0–1 */
  completionRate: number;
  /** 子任务数量 */
  subtaskCount: number;
  /** 全部标签（去重，按出现次数倒序） */
  labels: string[];
  /** 估算工时合计（分钟），只算主任务 */
  estimatedMinutes: number;
  /** 实际工时合计（分钟），只算主任务 */
  actualMinutes: number;
  /** 看板最近一次有动静的时间（任务或看板自身的 updatedAt 取大者） */
  lastActivityAt: string;
  /** 距离最近一次动静的天数 */
  idleDays: number;
  /** 所属看板集 id 列表 */
  boardSetIds: string[];
  /** 该看板是否在任何一个看板集里 */
  inBoardSet: boolean;
}

/** 看板整体汇总，用于页面顶部读数。 */
export interface BoardOverview {
  boardCount: number;
  taskCount: number;
  completed: number;
  overdue: number;
  stale: number;
  /** 整体完成率 0–1 */
  completionRate: number;
  /** 本周有任务的看板数 */
  activeBoards: number;
  /** 停滞看板数 */
  idleBoards: number;
  /** 空看板数 */
  emptyBoards: number;
  /** 近 30 天新建任务数 */
  createdLast30Days: number;
  /** 近 30 天完成任务数 */
  completedLast30Days: number;
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, Math.floor((to - from) / 86_400_000));
}

/**
 * 算出每个看板的完整画像。
 *
 * @param boards 全部看板
 * @param lists 全部列
 * @param cards 全部任务（含子任务）
 * @param boardSets 全部看板集，用于标注看板归属
 * @param now 计算基准时刻
 * @param weekStartsOn 每周起始日，影响「本周到期」判定
 */
export function buildBoardInsights(
  boards: Board[],
  lists: List[],
  cards: Card[],
  boardSets: BoardSet[],
  now: Date = new Date(),
  weekStartsOn: WeekStart = 1,
): BoardInsight[] {
  const nowIso = now.toISOString();
  const todayKey = toDateKey(now);
  const weekEnd = weekEndKey(now, weekStartsOn);

  const cardsByBoard = new Map<string, Card[]>();
  for (const card of cards) {
    const list = cardsByBoard.get(card.boardId);
    if (list) list.push(card);
    else cardsByBoard.set(card.boardId, [card]);
  }
  const listsByBoard = new Map<string, List[]>();
  for (const list of lists) {
    const bucket = listsByBoard.get(list.boardId);
    if (bucket) bucket.push(list);
    else listsByBoard.set(list.boardId, [list]);
  }
  const setsByBoard = new Map<string, string[]>();
  for (const set of boardSets) {
    for (const boardId of set.boardIds) {
      const bucket = setsByBoard.get(boardId);
      if (bucket) bucket.push(set.id);
      else setsByBoard.set(boardId, [set.id]);
    }
  }

  return boards.map((board) => {
    const boardCards = cardsByBoard.get(board.id) ?? [];
    const roots = boardCards.filter((card) => card.parentCardId === null);
    const subtaskCount = boardCards.length - roots.length;

    let completed = 0;
    let overdue = 0;
    let dueThisWeek = 0;
    let stale = 0;
    let estimatedMinutes = 0;
    let actualMinutes = 0;
    const labelCounts = new Map<string, number>();
    let lastActivityAt = board.updatedAt;

    for (const card of boardCards) {
      if (card.updatedAt > lastActivityAt) lastActivityAt = card.updatedAt;
    }

    for (const card of roots) {
      if (card.completed) {
        completed += 1;
      } else {
        if (card.dueDate !== null) {
          if (card.dueDate < todayKey) overdue += 1;
          else if (card.dueDate <= weekEnd) dueThisWeek += 1;
        }
        // 积压：未完成且已经挂了足够久（无截止日期的任务按创建时间算）
        if (daysBetween(card.createdAt, nowIso) >= BOARD_STALE_DAYS) {
          stale += 1;
        }
      }
      if (card.estimatedMinutes) estimatedMinutes += card.estimatedMinutes;
      if (card.actualMinutes) actualMinutes += card.actualMinutes;
      for (const label of card.labels) {
        labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
      }
    }

    const total = roots.length;
    const boardSetIds = setsByBoard.get(board.id) ?? [];

    return {
      board,
      listCount: (listsByBoard.get(board.id) ?? []).length,
      total,
      completed,
      open: total - completed,
      overdue,
      dueThisWeek,
      stale,
      completionRate: total === 0 ? 0 : completed / total,
      subtaskCount,
      labels: [...labelCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([label]) => label),
      estimatedMinutes,
      actualMinutes,
      lastActivityAt,
      idleDays: daysBetween(lastActivityAt, nowIso),
      boardSetIds,
      inBoardSet: boardSetIds.length > 0,
    };
  });
}

/** 计算本周最后一天（YYYY-MM-DD），用于「本周到期」判定。 */
function weekEndKey(now: Date, weekStartsOn: WeekStart): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = date.getDay();
  const offset = weekStartsOn === 0 ? 6 : 7 - day;
  date.setDate(date.getDate() + offset);
  return toDateKey(date);
}

/** 看板整体汇总。 */
export function buildBoardOverview(
  insights: BoardInsight[],
  cards: Card[],
  now: Date = new Date(),
): BoardOverview {
  const nowIso = now.toISOString();
  const roots = cards.filter((card) => card.parentCardId === null);
  const recent = roots.filter(
    (card) => daysBetween(card.createdAt, nowIso) <= 30,
  );
  const recentlyCompleted = roots.filter(
    (card) => card.completed && daysBetween(card.updatedAt, nowIso) <= 30,
  );
  const taskCount = insights.reduce((sum, item) => sum + item.total, 0);
  const completed = insights.reduce((sum, item) => sum + item.completed, 0);
  return {
    boardCount: insights.length,
    taskCount,
    completed,
    overdue: insights.reduce((sum, item) => sum + item.overdue, 0),
    stale: insights.reduce((sum, item) => sum + item.stale, 0),
    completionRate: taskCount === 0 ? 0 : completed / taskCount,
    activeBoards: insights.filter((item) => item.open > 0).length,
    idleBoards: insights.filter((item) => item.idleDays >= BOARD_IDLE_DAYS).length,
    emptyBoards: insights.filter((item) => item.total === 0).length,
    createdLast30Days: recent.length,
    completedLast30Days: recentlyCompleted.length,
  };
}

/** 判断看板是否命中某个筛选。 */
export function matchesBoardFilter(
  insight: BoardInsight,
  filter: BoardFilterKey,
): boolean {
  switch (filter) {
    case 'starred':
      return insight.board.starred;
    case 'active':
      return insight.open > 0;
    case 'idle':
      return insight.idleDays >= BOARD_IDLE_DAYS;
    case 'overdue':
      return insight.overdue > 0;
    case 'empty':
      return insight.total === 0;
    case 'done':
      return insight.total > 0 && insight.open === 0;
    case 'all':
    default:
      return true;
  }
}

/** 看板是否命中搜索关键词（标题 / 描述 / 标签）。 */
export function matchesBoardKeyword(insight: BoardInsight, keyword: string): boolean {
  const text = keyword.trim().toLowerCase();
  if (!text) return true;
  return (
    insight.board.title.toLowerCase().includes(text) ||
    insight.board.description.toLowerCase().includes(text) ||
    insight.labels.some((label) => label.toLowerCase().includes(text))
  );
}

/** 按排序维度排序看板画像（返回新数组，不改原数组）。 */
export function sortBoardInsights(
  insights: BoardInsight[],
  sort: BoardSortKey,
): BoardInsight[] {
  const sorted = [...insights];
  switch (sort) {
    case 'updated-asc':
      sorted.sort((a, b) => a.lastActivityAt.localeCompare(b.lastActivityAt));
      break;
    case 'title-asc':
      sorted.sort((a, b) => a.board.title.localeCompare(b.board.title, 'zh-Hans-CN'));
      break;
    case 'tasks-desc':
      sorted.sort((a, b) => b.total - a.total || a.board.title.localeCompare(b.board.title));
      break;
    case 'overdue-desc':
      sorted.sort(
        (a, b) =>
          b.overdue - a.overdue ||
          b.total - a.total ||
          a.board.title.localeCompare(b.board.title),
      );
      break;
    case 'progress-desc':
      sorted.sort(
        (a, b) =>
          b.completionRate - a.completionRate ||
          b.total - a.total ||
          a.board.title.localeCompare(b.board.title),
      );
      break;
    case 'progress-asc':
      sorted.sort(
        (a, b) =>
          a.completionRate - b.completionRate ||
          b.total - a.total ||
          a.board.title.localeCompare(b.board.title),
      );
      break;
    case 'updated-desc':
    default:
      sorted.sort(
        (a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt) || a.board.title.localeCompare(b.board.title),
      );
      break;
  }
  return sorted;
}

/** 组合筛选 + 搜索 + 排序，得到最终展示的看板列表。 */
export function selectBoardInsights(
  insights: BoardInsight[],
  options: { keyword?: string; filter?: BoardFilterKey; sort?: BoardSortKey },
): BoardInsight[] {
  const keyword = options.keyword ?? '';
  const filter = options.filter ?? 'all';
  const sort = options.sort ?? 'updated-desc';
  const matched = insights.filter(
    (item) => matchesBoardFilter(item, filter) && matchesBoardKeyword(item, keyword),
  );
  return sortBoardInsights(matched, sort);
}

/** 各筛选项下的看板数量，用于工具条上的计数角标。 */
export function boardFilterCounts(insights: BoardInsight[]): BoardFilterMeta[] {
  const defs: Array<{ key: BoardFilterKey; label: string }> = [
    { key: 'all', label: '全部' },
    { key: 'starred', label: '星标' },
    { key: 'active', label: '有在办' },
    { key: 'overdue', label: '有逾期' },
    { key: 'idle', label: '停滞' },
    { key: 'done', label: '已清空' },
    { key: 'empty', label: '空看板' },
  ];
  return defs.map((item) => ({
    ...item,
    count: insights.filter((insight) => matchesBoardFilter(insight, item.key)).length,
  }));
}

/** 排序选项清单，供工具条下拉使用。 */
export const BOARD_SORT_OPTIONS: BoardSortOption[] = [
  { key: 'updated-desc', label: '最近更新' },
  { key: 'updated-asc', label: '最久未动' },
  { key: 'title-asc', label: '名称' },
  { key: 'tasks-desc', label: '任务最多' },
  { key: 'overdue-desc', label: '逾期最多' },
  { key: 'progress-desc', label: '完成率最高' },
  { key: 'progress-asc', label: '完成率最低' },
];

/** 分组维度：看板集归属。 */
export type BoardGroupKey = 'none' | 'set';

export interface BoardGroup {
  key: string;
  label: string;
  insights: BoardInsight[];
}

/**
 * 按看板集分组。未加入任何看板集的看板归入「未归档到看板集」。
 * 同一看板出现在多个看板集时会重复出现——这是看板集本身的语义（看板集可交叉）。
 */
export function groupBoardsBySet(
  insights: BoardInsight[],
  boardSets: BoardSet[],
): BoardGroup[] {
  const setById = new Map(boardSets.map((set) => [set.id, set]));
  const groups = new Map<string, BoardGroup>();
  const loose: BoardInsight[] = [];

  for (const insight of insights) {
    if (insight.boardSetIds.length === 0) {
      loose.push(insight);
      continue;
    }
    for (const setId of insight.boardSetIds) {
      const set = setById.get(setId);
      if (!set) continue;
      const key = `set:${set.id}`;
      const group = groups.get(key);
      if (group) group.insights.push(insight);
      else
        groups.set(key, {
          key,
          label: set.title,
          insights: [insight],
        });
    }
  }

  const result: BoardGroup[] = [...groups.values()].sort((a, b) =>
    a.label.localeCompare(b.label, 'zh-Hans-CN'),
  );
  if (loose.length > 0) {
    result.push({ key: 'none', label: '未加入看板集', insights: loose });
  }
  return result;
}

/** 看板内部的列构成（每个列的任务数与完成情况）。 */
export interface BoardListInsight {
  list: List;
  total: number;
  completed: number;
  /** 超出 WIP 上限的条数 */
  overWip: number;
}

/** 统计看板各列的负载，用于卡片里的列构成条。 */
export function buildListInsights(
  lists: List[],
  cards: Card[],
  boardId: string,
): BoardListInsight[] {
  const boardLists = lists.filter((list) => list.boardId === boardId);
  const roots = cards.filter(
    (card) => card.boardId === boardId && card.parentCardId === null,
  );
  return boardLists.map((list) => {
    const listCards = roots.filter((card) => card.listId === list.id);
    const completed = listCards.filter((card) => card.completed).length;
    const overWip = list.wipLimit !== null && listCards.length > list.wipLimit
      ? listCards.length - list.wipLimit
      : 0;
    return { list, total: listCards.length, completed, overWip };
  });
}

/** 标签在全部看板上的分布（用于标签筛选与展示）。 */
export function boardLabelDistribution(
  insights: BoardInsight[],
): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const insight of insights) {
    for (const label of insight.labels) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
